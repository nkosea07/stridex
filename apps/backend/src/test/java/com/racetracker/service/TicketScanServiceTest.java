package com.racetracker.service;

import com.racetracker.config.RaceTrackerProperties;
import com.racetracker.dto.ticketing.TicketScanResultDto;
import com.racetracker.model.EventGate;
import com.racetracker.model.EventGatePass;
import com.racetracker.model.EventZone;
import com.racetracker.model.Ticket;
import com.racetracker.model.TicketScan;
import com.racetracker.model.TicketType;
import com.racetracker.model.TicketedEvent;
import com.racetracker.model.User;
import com.racetracker.repository.EventGatePassRepository;
import com.racetracker.repository.EventGateRepository;
import com.racetracker.repository.TicketRepository;
import com.racetracker.repository.TicketScanRepository;
import com.racetracker.repository.TicketedEventRepository;
import com.racetracker.security.TicketingAccessGuard;
import com.racetracker.service.ticketing.TicketScanService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.security.access.AccessDeniedException;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TicketScanServiceTest {

    private static final String SCANNER = "scanner@example.com";

    @Mock TicketedEventRepository eventRepository;
    @Mock EventGateRepository gateRepository;
    @Mock TicketRepository ticketRepository;
    @Mock EventGatePassRepository passRepository;
    @Mock TicketScanRepository scanRepository;
    @Mock TicketingAccessGuard accessGuard;

    private TicketCredentials credentials;
    private TicketScanService service;
    private TicketedEvent event;
    private EventGate gate;
    private EventZone general;
    private EventZone vip;
    private Ticket ticket;

    @BeforeEach
    void setUp() {
        RaceTrackerProperties properties = new RaceTrackerProperties();
        credentials = new TicketCredentials(properties, "a-test-jwt-secret-that-is-long-enough-for-hmac");
        service = new TicketScanService(eventRepository, gateRepository, ticketRepository, passRepository, scanRepository,
            accessGuard, credentials, properties);

        event = TicketedEvent.builder().id(UUID.randomUUID()).name("Expo")
            .status(TicketedEvent.Status.ON_SALE)
            .startsAt(OffsetDateTime.now().minusHours(1)).endsAt(OffsetDateTime.now().plusHours(5)).build();
        general = EventZone.builder().id(UUID.randomUUID()).event(event).name("General").build();
        vip = EventZone.builder().id(UUID.randomUUID()).event(event).name("VIP").build();
        gate = EventGate.builder().id(UUID.randomUUID()).event(event).name("North").active(true)
            .zones(new HashSet<>(Set.of(general))).build();
        TicketType type = TicketType.builder().id(UUID.randomUUID()).event(event).name("General admission")
            .price(BigDecimal.TEN).zones(new HashSet<>(Set.of(general))).build();
        ticket = Ticket.builder().id(UUID.randomUUID()).event(event).ticketType(type).holderName("Ada Runner")
            .status(Ticket.Status.VALID).credentialVersion(1).pricePaid(BigDecimal.TEN).build();

        when(accessGuard.requireActor(SCANNER)).thenReturn(User.builder().id(UUID.randomUUID()).build());
        when(eventRepository.findById(event.getId())).thenReturn(Optional.of(event));
        when(gateRepository.findByIdAndEventId(gate.getId(), event.getId())).thenReturn(Optional.of(gate));
        when(ticketRepository.findByIdForUpdate(ticket.getId())).thenReturn(Optional.of(ticket));
        when(scanRepository.save(any(TicketScan.class))).thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void admitsAValidTicketOnceAndThenReportsWhereItWasUsed() {
        String code = ticketCode(1);

        TicketScanResultDto first = scan(code);
        TicketScanResultDto second = scan(code);

        assertThat(first.result()).isEqualTo("ADMITTED");
        assertThat(first.admitted()).isTrue();
        assertThat(first.holderName()).isEqualTo("Ada Runner");
        assertThat(ticket.getStatus()).isEqualTo(Ticket.Status.CHECKED_IN);
        assertThat(second.result()).isEqualTo("ALREADY_ADMITTED");
        assertThat(second.admitted()).isFalse();
        assertThat(second.previousGateName()).isEqualTo("North");
        assertThat(second.previousAdmissionAt()).isNotNull();
    }

    @Test
    void rejectsReissuedForgedAndForeignCodes() {
        ticket.setCredentialVersion(2);
        assertThat(scan(ticketCode(1)).result()).isEqualTo("OUTDATED_CODE");
        assertThat(scan("RT1.bm90LWEtcmVhbC1jb2Rl.c2lnbmF0dXJl").result()).isEqualTo("INVALID_CODE");
        String otherEvent = credentials.issue(TicketScan.CredentialKind.TICKET, ticket.getId(), UUID.randomUUID(), 2);
        assertThat(scan(otherEvent).result()).isEqualTo("WRONG_EVENT");
        assertThat(ticket.getStatus()).isEqualTo(Ticket.Status.VALID);
    }

    @Test
    void refusesTicketsWithoutTheGatesZoneAndVoidedTickets() {
        ticket.getTicketType().setZones(new HashSet<>(Set.of(vip)));
        assertThat(scan(ticketCode(1)).result()).isEqualTo("WRONG_ZONE");

        ticket.getTicketType().setZones(new HashSet<>(Set.of(general)));
        ticket.setStatus(Ticket.Status.VOID);
        assertThat(scan(ticketCode(1)).result()).isEqualTo("VOID");
    }

    @Test
    void refusesTicketsOutsideTheAdmissionWindow() {
        event.setStartsAt(OffsetDateTime.now().plusDays(3));
        event.setEndsAt(OffsetDateTime.now().plusDays(3).plusHours(4));

        assertThat(scan(ticketCode(1)).result()).isEqualTo("NOT_YET_VALID");
    }

    @Test
    void closedGatesAndClosedEventsAdmitNobody() {
        gate.setActive(false);
        assertThat(scan(ticketCode(1)).result()).isEqualTo("GATE_CLOSED");

        gate.setActive(true);
        event.setStatus(TicketedEvent.Status.CANCELLED);
        assertThat(scan(ticketCode(1)).result()).isEqualTo("GATE_CLOSED");
    }

    @Test
    void revokedPassesAreRefusedAndActivePassesAdmitRepeatedly() {
        EventGatePass pass = EventGatePass.builder().id(UUID.randomUUID()).event(event).kind(EventGatePass.Kind.STAFF)
            .holderName("Gate Crew").organisation("Acme Security").status(EventGatePass.Status.ACTIVE).credentialVersion(1)
            .validFrom(OffsetDateTime.now().minusDays(1)).validUntil(OffsetDateTime.now().plusDays(1))
            .zones(new HashSet<>(Set.of(general))).build();
        when(passRepository.findByIdForUpdate(pass.getId())).thenReturn(Optional.of(pass));
        String code = credentials.issue(TicketScan.CredentialKind.PASS, pass.getId(), event.getId(), 1);

        assertThat(scan(code).result()).isEqualTo("ADMITTED");
        assertThat(scan(code).organisation()).isEqualTo("Acme Security");

        pass.setStatus(EventGatePass.Status.REVOKED);
        pass.setCredentialVersion(2);
        assertThat(scan(code).result()).isEqualTo("REVOKED");
    }

    @Test
    void everyScanIsLoggedWithItsGateAndResult() {
        scan(ticketCode(1));

        ArgumentCaptor<TicketScan> logged = ArgumentCaptor.forClass(TicketScan.class);
        verify(scanRepository).save(logged.capture());
        assertThat(logged.getValue().getGate()).isSameAs(gate);
        assertThat(logged.getValue().getResult()).isEqualTo(TicketScan.Result.ADMITTED);
        assertThat(logged.getValue().getDeviceId()).isEqualTo("gate-phone-1");
    }

    @Test
    void peopleNotAssignedToTheEventCannotScan() {
        doThrow(new AccessDeniedException("no")).when(accessGuard).assertCanScan(any(), any());

        assertThatThrownBy(() -> scan(ticketCode(1))).isInstanceOf(AccessDeniedException.class);
        assertThat(ticket.getStatus()).isEqualTo(Ticket.Status.VALID);
    }

    private String ticketCode(int version) {
        return credentials.issue(TicketScan.CredentialKind.TICKET, ticket.getId(), event.getId(), version);
    }

    private TicketScanResultDto scan(String code) {
        return service.scan(event.getId(), gate.getId(), code, "gate-phone-1", SCANNER);
    }
}
