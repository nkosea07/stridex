package com.racetracker.service;

import com.racetracker.config.RaceTrackerProperties;
import com.racetracker.dto.ticketing.EventStaffRequest;
import com.racetracker.dto.ticketing.GatePassRequest;
import com.racetracker.model.EventGatePass;
import com.racetracker.model.EventStaff;
import com.racetracker.model.Race;
import com.racetracker.model.TicketOrder;
import com.racetracker.model.TicketedEvent;
import com.racetracker.model.User;
import com.racetracker.repository.EventCategoryRepository;
import com.racetracker.repository.EventGatePassRepository;
import com.racetracker.repository.EventGateRepository;
import com.racetracker.repository.EventStaffRepository;
import com.racetracker.repository.EventZoneRepository;
import com.racetracker.repository.RaceRepository;
import com.racetracker.repository.TicketOrderRepository;
import com.racetracker.repository.TicketRepository;
import com.racetracker.repository.TicketTypeRepository;
import com.racetracker.repository.TicketedEventRepository;
import com.racetracker.repository.UserRepository;
import com.racetracker.security.RaceAccessGuard;
import com.racetracker.security.TicketingAccessGuard;
import com.racetracker.service.ticketing.GatePassService;
import com.racetracker.service.ticketing.TicketingEventService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.security.access.AccessDeniedException;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TicketingRulesTest {

    @Mock UserRepository userRepository;
    @Mock EventStaffRepository staffRepository;
    @Mock RaceAccessGuard raceAccessGuard;
    @Mock TicketedEventRepository eventRepository;
    @Mock EventCategoryRepository categoryRepository;
    @Mock EventZoneRepository zoneRepository;
    @Mock EventGateRepository gateRepository;
    @Mock TicketTypeRepository ticketTypeRepository;
    @Mock EventGatePassRepository passRepository;
    @Mock TicketOrderRepository orderRepository;
    @Mock TicketRepository ticketRepository;
    @Mock RaceRepository raceRepository;
    @Mock AuditEventService auditEventService;

    private TicketingAccessGuard guard;
    private TicketingEventService eventService;
    private GatePassService passService;
    private User owner;
    private User otherAdmin;
    private User volunteer;
    private User athlete;
    private TicketedEvent event;

    @BeforeEach
    void setUp() {
        guard = new TicketingAccessGuard(userRepository, staffRepository, raceAccessGuard);
        RaceTrackerProperties properties = new RaceTrackerProperties();
        eventService = new TicketingEventService(eventRepository, categoryRepository, zoneRepository, gateRepository,
            ticketTypeRepository, staffRepository, passRepository, orderRepository, ticketRepository, raceRepository,
            userRepository, guard, auditEventService, properties);
        passService = new GatePassService(eventRepository, passRepository, zoneRepository, guard,
            new TicketCredentials(properties, "a-test-jwt-secret-that-is-long-enough-for-hmac"), auditEventService);

        owner = user(User.UserRole.RACE_ADMIN, "owner@example.com");
        otherAdmin = user(User.UserRole.RACE_ADMIN, "other@example.com");
        volunteer = user(User.UserRole.VOLUNTEER, "volunteer@example.com");
        athlete = user(User.UserRole.ATHLETE, "athlete@example.com");
        event = TicketedEvent.builder().id(UUID.randomUUID()).name("Fan Zone").createdBy(owner)
            .category(com.racetracker.model.EventCategory.builder().id(UUID.randomUUID()).code("SPORT").name("Sport").build())
            .status(TicketedEvent.Status.DRAFT).currency("USD").complimentaryPassQuota(2)
            .startsAt(OffsetDateTime.now().plusDays(5)).endsAt(OffsetDateTime.now().plusDays(5).plusHours(8)).build();
        when(eventRepository.findById(event.getId())).thenReturn(Optional.of(event));
        when(eventRepository.findByIdForUpdate(event.getId())).thenReturn(Optional.of(event));
        when(passRepository.save(any(EventGatePass.class))).thenAnswer(invocation -> {
            EventGatePass pass = invocation.getArgument(0);
            pass.setId(UUID.randomUUID());
            return pass;
        });
    }

    @Test
    void onlyOwnersManagersAndRaceAdminsOfTheLinkedRaceManageAnEvent() {
        assertThat(guard.canManage(event, owner)).isTrue();
        assertThat(guard.canManage(event, otherAdmin)).isFalse();
        assertThat(guard.canManage(event, user(User.UserRole.SUPER_ADMIN, "root@example.com"))).isTrue();

        when(staffRepository.existsByEventIdAndUserIdAndRole(event.getId(), otherAdmin.getId(), EventStaff.Role.MANAGER))
            .thenReturn(true);
        assertThat(guard.canManage(event, otherAdmin)).isTrue();

        Race race = Race.builder().id(UUID.randomUUID()).build();
        event.setRace(race);
        User raceAdmin = user(User.UserRole.RACE_ADMIN, "race@example.com");
        assertThat(guard.canManage(event, raceAdmin)).isTrue();
        doThrow(new AccessDeniedException("no")).when(raceAccessGuard).assertCanManage(race, raceAdmin);
        assertThat(guard.canManage(event, raceAdmin)).isFalse();
    }

    @Test
    void scannersMustBeAssignedAndAthletesNeverScan() {
        assertThatThrownBy(() -> guard.assertCanScan(event, volunteer)).isInstanceOf(AccessDeniedException.class);

        when(staffRepository.existsByEventIdAndUserId(event.getId(), volunteer.getId())).thenReturn(true);
        guard.assertCanScan(event, volunteer);
        assertThat(guard.canManage(event, volunteer)).isFalse();

        when(staffRepository.existsByEventIdAndUserId(event.getId(), athlete.getId())).thenReturn(true);
        assertThatThrownBy(() -> guard.assertCanScan(event, athlete)).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void athletesAndOfficialsCannotCreateEvents() {
        assertThatThrownBy(() -> guard.assertCanCreate(athlete, null)).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> guard.assertCanCreate(user(User.UserRole.OFFICIAL, "o@example.com"), null))
            .isInstanceOf(AccessDeniedException.class);
        guard.assertCanCreate(owner, null);
    }

    @Test
    void salesOpenOnlyWithTicketTypesAndCancellationWaitsForRefunds() {
        when(userRepository.findByEmailIgnoreCase(owner.getEmail())).thenReturn(Optional.of(owner));
        assertCode(() -> eventService.changeStatus(event.getId(), "ON_SALE", owner.getEmail()), "TICKETED_EVENT_NO_TICKET_TYPES");

        when(ticketTypeRepository.existsByEventIdAndActiveTrue(event.getId())).thenReturn(true);
        assertThat(eventService.changeStatus(event.getId(), "ON_SALE", owner.getEmail()).status()).isEqualTo("ON_SALE");
        assertCode(() -> eventService.changeStatus(event.getId(), "DRAFT", owner.getEmail()), null);

        when(orderRepository.existsByEventIdAndStatusIn(eq(event.getId()), any())).thenReturn(true);
        assertCode(() -> eventService.changeStatus(event.getId(), "CANCELLED", owner.getEmail()), "TICKETED_EVENT_HAS_ORDERS");
        assertThat(event.getStatus()).isEqualTo(TicketedEvent.Status.ON_SALE);
    }

    @Test
    void onlyTheOwnerAddsManagersAndOnlyStaffAccountsCanJoin() {
        when(staffRepository.existsByEventIdAndUserIdAndRole(event.getId(), otherAdmin.getId(), EventStaff.Role.MANAGER))
            .thenReturn(true);
        when(userRepository.findByEmailIgnoreCase(otherAdmin.getEmail())).thenReturn(Optional.of(otherAdmin));
        when(userRepository.findByEmailIgnoreCase(volunteer.getEmail())).thenReturn(Optional.of(volunteer));
        when(userRepository.findByEmailIgnoreCase(athlete.getEmail())).thenReturn(Optional.of(athlete));
        when(userRepository.findByEmailIgnoreCase(owner.getEmail())).thenReturn(Optional.of(owner));
        when(staffRepository.save(any(EventStaff.class))).thenAnswer(invocation -> invocation.getArgument(0));

        assertThatThrownBy(() -> eventService.assignStaff(event.getId(),
            new EventStaffRequest(volunteer.getEmail(), "MANAGER"), otherAdmin.getEmail()))
            .isInstanceOf(AccessDeniedException.class);
        assertThat(eventService.assignStaff(event.getId(), new EventStaffRequest(volunteer.getEmail(), "SCANNER"),
            otherAdmin.getEmail()).role()).isEqualTo("SCANNER");
        assertThatThrownBy(() -> eventService.assignStaff(event.getId(), new EventStaffRequest(athlete.getEmail(), "SCANNER"),
            owner.getEmail())).isInstanceOf(com.racetracker.exception.ResourceNotFoundException.class);
    }

    @Test
    void complimentaryPassesStayWithinTheEventQuota() {
        when(userRepository.findByEmailIgnoreCase(owner.getEmail())).thenReturn(Optional.of(owner));
        when(passRepository.countByEventIdAndKindAndStatus(event.getId(), EventGatePass.Kind.GUEST, EventGatePass.Status.ACTIVE))
            .thenReturn(1L);

        assertCode(() -> passService.issueAll(event.getId(), List.of(guest("A"), guest("B")), owner.getEmail()),
            "GATE_PASS_GUEST_QUOTA");
        verify(passRepository, never()).save(any());

        assertThat(passService.issueAll(event.getId(), List.of(guest("A"),
            new GatePassRequest("STAFF", "Crew", null, null, null, null, null, null)), owner.getEmail())).hasSize(2);
    }

    @Test
    void revokingAPassBumpsItsCodeVersionAndHidesItsCode() {
        when(userRepository.findByEmailIgnoreCase(owner.getEmail())).thenReturn(Optional.of(owner));
        EventGatePass pass = EventGatePass.builder().id(UUID.randomUUID()).event(event).kind(EventGatePass.Kind.VENDOR)
            .holderName("Food Truck").status(EventGatePass.Status.ACTIVE).credentialVersion(1)
            .validFrom(OffsetDateTime.now()).validUntil(OffsetDateTime.now().plusDays(1)).build();
        when(passRepository.findByIdForUpdate(pass.getId())).thenReturn(Optional.of(pass));
        when(passRepository.findByIdAndEventId(pass.getId(), event.getId())).thenReturn(Optional.of(pass));

        var active = passService.code(event.getId(), pass.getId(), owner.getEmail());
        assertThat(active.code()).startsWith("RT1.");
        assertThat(java.util.Base64.getDecoder().decode(active.imagePngBase64())).startsWith((byte) 0x89, (byte) 'P', (byte) 'N', (byte) 'G');

        passService.revoke(event.getId(), pass.getId(), "Contract ended", owner.getEmail());

        assertThat(pass.getStatus()).isEqualTo(EventGatePass.Status.REVOKED);
        assertThat(pass.getCredentialVersion()).isEqualTo(2);
        assertThat(pass.getRevokedBy()).isSameAs(owner);
        assertCode(() -> passService.code(event.getId(), pass.getId(), owner.getEmail()), "GATE_PASS_REVOKED");
    }

    private static GatePassRequest guest(String name) {
        return new GatePassRequest("GUEST", name, null, null, null, null, null, null);
    }

    private static User user(User.UserRole role, String email) {
        return User.builder().id(UUID.randomUUID()).email(email).firstName("Test").lastName("User").role(role)
            .isActive(true).emailVerified(true).build();
    }

    private static void assertCode(org.assertj.core.api.ThrowableAssert.ThrowingCallable call, String code) {
        var assertion = assertThatThrownBy(call)
            .isInstanceOfAny(com.racetracker.exception.ApiException.class, com.racetracker.exception.ConflictException.class,
                IllegalArgumentException.class);
        if (code != null) {
            assertion.extracting("code").isEqualTo(code);
        }
    }
}
