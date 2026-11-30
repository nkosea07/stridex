package com.racetracker.repository;

import com.racetracker.model.EventCategory;
import com.racetracker.model.EventGate;
import com.racetracker.model.EventGatePass;
import com.racetracker.model.EventZone;
import com.racetracker.model.Ticket;
import com.racetracker.model.TicketOrder;
import com.racetracker.model.TicketOrderLine;
import com.racetracker.model.TicketScan;
import com.racetracker.model.TicketType;
import com.racetracker.model.TicketedEvent;
import com.racetracker.model.User;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@EnabledIfEnvironmentVariable(named = "FLYWAY_TEST_URL", matches = ".+")
class TicketingPersistencePostgresTest {
    @DynamicPropertySource
    static void postgres(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> System.getenv("FLYWAY_TEST_URL"));
        registry.add("spring.datasource.username", () -> System.getenv().getOrDefault("FLYWAY_TEST_USERNAME", ""));
        registry.add("spring.datasource.password", () -> System.getenv().getOrDefault("FLYWAY_TEST_PASSWORD", ""));
    }

    @Autowired EntityManager entityManager;
    @Autowired UserRepository users;
    @Autowired EventCategoryRepository categories;
    @Autowired TicketedEventRepository events;
    @Autowired EventZoneRepository zones;
    @Autowired EventGateRepository gates;
    @Autowired TicketTypeRepository ticketTypes;
    @Autowired TicketOrderRepository orders;
    @Autowired TicketRepository tickets;
    @Autowired EventGatePassRepository passes;
    @Autowired TicketScanRepository scans;

    @Test
    void stockHoldsNeverPassCapacityAndConvertOnPayment() {
        Fixture fixture = fixture(3);
        UUID typeId = fixture.type().getId();

        assertThat(ticketTypes.hold(typeId, 2)).isEqualTo(1);
        assertThat(ticketTypes.hold(typeId, 2)).isZero();
        assertThat(ticketTypes.convertHeldToSold(typeId, 2)).isEqualTo(1);
        assertThat(ticketTypes.release(typeId, 1)).isZero();
        assertThat(ticketTypes.sellWithoutHold(typeId, 1)).isEqualTo(1);
        assertThat(ticketTypes.sellWithoutHold(typeId, 1)).isZero();
        assertThat(ticketTypes.unsell(typeId, 1)).isEqualTo(1);

        entityManager.clear();
        TicketType reloaded = ticketTypes.findById(typeId).orElseThrow();
        assertThat(reloaded.getSoldCount()).isEqualTo(2);
        assertThat(reloaded.getHeldCount()).isZero();
    }

    @Test
    void theDatabaseRejectsStockAboveCapacity() {
        Fixture fixture = fixture(1);
        fixture.type().setSoldCount(2);

        assertThatThrownBy(() -> ticketTypes.saveAndFlush(fixture.type())).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void ordersTicketsPassesAndScansRoundTripAndQueriesRun() {
        Fixture fixture = fixture(null);
        TicketOrder order = TicketOrder.builder().event(fixture.event()).buyer(fixture.owner())
            .status(TicketOrder.Status.PENDING_PAYMENT).currency("USD").totalAmount(new BigDecimal("30.00"))
            .idempotencyKey("key-" + UUID.randomUUID()).expiresAt(OffsetDateTime.now().minusMinutes(1)).build();
        order.getLines().add(TicketOrderLine.builder().order(order).ticketType(fixture.type()).quantity(2)
            .unitPrice(new BigDecimal("15.00")).attendeeNames(List.of("Grace Guest", "")).build());
        orders.saveAndFlush(order);
        tickets.saveAndFlush(Ticket.builder().order(order).event(fixture.event()).ticketType(fixture.type())
            .holder(fixture.owner()).holderName("Grace Guest").pricePaid(new BigDecimal("15.00")).build());
        EventGatePass pass = passes.saveAndFlush(EventGatePass.builder().event(fixture.event()).kind(EventGatePass.Kind.GUEST)
            .holderName("VIP Guest").issuedBy(fixture.owner()).validFrom(OffsetDateTime.now())
            .validUntil(OffsetDateTime.now().plusDays(1)).zones(new java.util.HashSet<>(Set.of(fixture.zone()))).build());
        scans.saveAndFlush(TicketScan.builder().event(fixture.event()).gate(fixture.gate())
            .credentialKind(TicketScan.CredentialKind.PASS).credentialId(pass.getId())
            .result(TicketScan.Result.ADMITTED).scannedBy(fixture.owner()).build());
        entityManager.clear();

        TicketOrder reloaded = orders.findById(order.getId()).orElseThrow();
        assertThat(reloaded.getLines()).singleElement()
            .satisfies(line -> assertThat(line.getAttendeeNames()).containsExactly("Grace Guest", ""));
        assertThat(orders.findExpiredPendingIds(OffsetDateTime.now(), PageRequest.of(0, 10))).contains(order.getId());
        assertThat(orders.pendingQuantityForBuyer(fixture.owner().getId(), fixture.type().getId())).isEqualTo(2);
        assertThat(tickets.findActiveForHolder(fixture.owner().getId())).hasSize(1);
        assertThat(tickets.countActiveForHolderAndType(fixture.owner().getId(), fixture.type().getId())).isEqualTo(1);
        assertThat(passes.countActiveByKind(fixture.event().getId())).hasSize(1);
        assertThat(passes.isZoneUsed(fixture.zone().getId())).isTrue();
        assertThat(scans.findRecent(fixture.event().getId(), null, PageRequest.of(0, 5))).hasSize(1);
        assertThat(events.findManagedBy(fixture.owner().getId(), PageRequest.of(0, 5)).getContent())
            .extracting(TicketedEvent::getId).contains(fixture.event().getId());
        assertThat(events.searchPublic(EnumSet.of(TicketedEvent.Status.ON_SALE), OffsetDateTime.now(), null,
            PageRequest.of(0, 50)).getContent()).extracting(TicketedEvent::getId).contains(fixture.event().getId());
        assertThat(ticketTypes.minPublicPrices(List.of(fixture.event().getId()))).hasSize(1);
        assertThat(orders.paidRevenue(fixture.event().getId())).isEqualByComparingTo("0");
    }

    private Fixture fixture(Integer capacity) {
        User owner = users.saveAndFlush(User.builder().email("owner-" + UUID.randomUUID() + "@example.test")
            .passwordHash("not-a-real-hash").firstName("Event").lastName("Owner").role(User.UserRole.RACE_ADMIN).build());
        EventCategory category = categories.findAllByActiveTrueOrderBySortOrderAscNameAsc().get(0);
        TicketedEvent event = events.saveAndFlush(TicketedEvent.builder().category(category).name("Fan Zone")
            .timezone("Africa/Johannesburg").currency("USD").status(TicketedEvent.Status.ON_SALE).createdBy(owner)
            .startsAt(OffsetDateTime.now().plusDays(7)).endsAt(OffsetDateTime.now().plusDays(7).plusHours(6)).build());
        EventZone zone = zones.saveAndFlush(EventZone.builder().event(event).name("VIP").build());
        EventGate gate = gates.saveAndFlush(EventGate.builder().event(event).name("North").zones(new java.util.HashSet<>(Set.of(zone))).build());
        TicketType type = ticketTypes.saveAndFlush(TicketType.builder().event(event).name("General")
            .price(new BigDecimal("15.00")).capacity(capacity).zones(new java.util.HashSet<>(Set.of(zone))).build());
        return new Fixture(owner, event, zone, gate, type);
    }

    private record Fixture(User owner, TicketedEvent event, EventZone zone, EventGate gate, TicketType type) {
    }
}
