package com.racetracker.service;

import com.racetracker.config.RaceTrackerProperties;
import com.racetracker.dto.ticketing.MyTicketDto;
import com.racetracker.dto.ticketing.TicketCodeDto;
import com.racetracker.dto.ticketing.TicketOrderDto;
import com.racetracker.dto.ticketing.TicketOrderLineRequest;
import com.racetracker.dto.ticketing.TicketOrderRequest;
import com.racetracker.exception.ApiException;
import com.racetracker.exception.ResourceNotFoundException;
import com.racetracker.model.EventCategory;
import com.racetracker.model.Ticket;
import com.racetracker.model.TicketOrder;
import com.racetracker.model.TicketType;
import com.racetracker.model.TicketedEvent;
import com.racetracker.model.User;
import com.racetracker.repository.TicketOrderRepository;
import com.racetracker.repository.TicketRepository;
import com.racetracker.repository.TicketTypeRepository;
import com.racetracker.repository.TicketedEventRepository;
import com.racetracker.security.TicketingAccessGuard;
import com.racetracker.service.impl.PesepayClient;
import com.racetracker.service.ticketing.TicketOrderService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TicketOrderServiceTest {

    private static final String BUYER_EMAIL = "fan@example.com";

    @Mock TicketedEventRepository eventRepository;
    @Mock TicketTypeRepository ticketTypeRepository;
    @Mock TicketOrderRepository orderRepository;
    @Mock TicketRepository ticketRepository;
    @Mock TicketingAccessGuard accessGuard;
    @Mock PesepayClient pesepayClient;
    @Mock AuditEventService auditEventService;
    @Mock PlatformTransactionManager transactionManager;

    private final Map<UUID, TicketOrder> orders = new HashMap<>();
    private final List<Ticket> issued = new ArrayList<>();
    private TicketCredentials credentials;
    private TicketOrderService service;
    private User buyer;
    private TicketedEvent event;
    private TicketType general;

    @BeforeEach
    void setUp() {
        RaceTrackerProperties properties = new RaceTrackerProperties();
        properties.getPayments().setResultUrl("https://api.example.com/api/v1/payments/callback/pesepay");
        credentials = new TicketCredentials(properties, "a-test-jwt-secret-that-is-long-enough-for-hmac");
        when(transactionManager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        service = new TicketOrderService(eventRepository, ticketTypeRepository, orderRepository, ticketRepository,
            accessGuard, credentials, pesepayClient, auditEventService, properties, new TransactionTemplate(transactionManager));

        buyer = User.builder().id(UUID.randomUUID()).email(BUYER_EMAIL).firstName("Ada").lastName("Fan")
            .isActive(true).emailVerified(true).build();
        event = TicketedEvent.builder().id(UUID.randomUUID()).name("City Expo").currency("USD")
            .category(EventCategory.builder().id(UUID.randomUUID()).code("EXPO").name("Expo").build())
            .status(TicketedEvent.Status.ON_SALE).salesCloseMinutesBeforeStart(60)
            .startsAt(OffsetDateTime.now().plusDays(10)).endsAt(OffsetDateTime.now().plusDays(10).plusHours(6)).build();
        general = TicketType.builder().id(UUID.randomUUID()).event(event).name("General").price(new BigDecimal("15.00"))
            .capacity(100).minPerOrder(1).maxPerOrder(6).build();

        when(accessGuard.requireActor(BUYER_EMAIL)).thenReturn(buyer);
        when(eventRepository.findById(event.getId())).thenReturn(Optional.of(event));
        when(ticketTypeRepository.findByIdAndEventId(general.getId(), event.getId())).thenReturn(Optional.of(general));
        when(ticketTypeRepository.hold(any(), anyInt())).thenReturn(1);
        when(ticketTypeRepository.convertHeldToSold(any(), anyInt())).thenReturn(1);
        when(ticketTypeRepository.release(any(), anyInt())).thenReturn(1);
        when(orderRepository.findByBuyerIdAndIdempotencyKey(any(), anyString())).thenReturn(Optional.empty());
        when(orderRepository.save(any(TicketOrder.class))).thenAnswer(invocation -> {
            TicketOrder order = invocation.getArgument(0);
            if (order.getId() == null) {
                order.setId(UUID.randomUUID());
                order.setCreatedAt(OffsetDateTime.now());
            }
            orders.put(order.getId(), order);
            return order;
        });
        when(orderRepository.findByIdForUpdate(any())).thenAnswer(invocation -> Optional.ofNullable(orders.get(invocation.getArgument(0, UUID.class))));
        when(orderRepository.findById(any())).thenAnswer(invocation -> Optional.ofNullable(orders.get(invocation.getArgument(0, UUID.class))));
        when(ticketRepository.save(any(Ticket.class))).thenAnswer(invocation -> {
            Ticket ticket = invocation.getArgument(0);
            ticket.setId(UUID.randomUUID());
            issued.add(ticket);
            return ticket;
        });
        when(ticketRepository.findByOrderIdOrderByCreatedAtAsc(any())).thenAnswer(invocation -> issued.stream()
            .filter(ticket -> ticket.getOrder().getId().equals(invocation.getArgument(0, UUID.class))).toList());
        when(pesepayClient.initiate(anyDouble(), anyString(), anyString(), anyString(), anyString(), anyString()))
            .thenReturn(new PesepayClient.InitiateResult("PSP-REF-1", "https://pay.example.com/checkout/1", null));
    }

    @Test
    void freeTicketsAreIssuedStraightAwayWithAttendeeNames() {
        general.setPrice(BigDecimal.ZERO);

        TicketOrderDto order = service.createOrder(event.getId(), request(2, List.of("Grace Guest")), BUYER_EMAIL);

        assertThat(order.status()).isEqualTo("PAID");
        assertThat(issued).extracting(Ticket::getHolderName).containsExactly("Grace Guest", "Ada Fan");
        assertThat(order.tickets()).hasSize(2).allSatisfy(ticket -> assertThat(credentials.verify(ticket.code())).isPresent());
        verify(ticketTypeRepository).convertHeldToSold(general.getId(), 2);
        verify(pesepayClient, never()).initiate(anyDouble(), anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void paidOrdersHoldStockChargeTheServerPriceAndIssueNothingYet() {
        TicketOrderDto order = service.createOrder(event.getId(), request(3, null), BUYER_EMAIL);

        assertThat(order.status()).isEqualTo("PENDING_PAYMENT");
        assertThat(order.totalAmount()).isEqualByComparingTo("45.00");
        assertThat(order.checkoutUrl()).isEqualTo("https://pay.example.com/checkout/1");
        assertThat(order.tickets()).isEmpty();
        verify(ticketTypeRepository).hold(general.getId(), 3);
        verify(pesepayClient).initiate(eq(45.0), eq("USD"), anyString(), anyString(),
            eq("http://localhost:5173/tickets/orders/" + order.id()), eq("TKT-" + order.id()));
        assertThat(issued).isEmpty();
    }

    @Test
    void soldOutClosedHiddenAndOverLimitPurchasesAreRefused() {
        when(ticketTypeRepository.hold(general.getId(), 2)).thenReturn(0);
        assertCode(() -> service.createOrder(event.getId(), request(2, null), BUYER_EMAIL), "TICKET_TYPE_SOLD_OUT");

        when(ticketTypeRepository.hold(general.getId(), 2)).thenReturn(1);
        general.setMaxPerAccount(2);
        when(ticketRepository.countActiveForHolderAndType(buyer.getId(), general.getId())).thenReturn(1L);
        assertCode(() -> service.createOrder(event.getId(), request(2, null), BUYER_EMAIL), "TICKET_TYPE_ACCOUNT_LIMIT");

        general.setMaxPerAccount(null);
        assertCode(() -> service.createOrder(event.getId(), request(7, null), BUYER_EMAIL), "TICKET_TYPE_ORDER_LIMIT");

        general.setHidden(true);
        assertThatThrownBy(() -> service.createOrder(event.getId(), request(1, null), BUYER_EMAIL))
            .isInstanceOf(ResourceNotFoundException.class);

        general.setHidden(false);
        event.setStartsAt(OffsetDateTime.now().plusMinutes(30));
        assertCode(() -> service.createOrder(event.getId(), request(1, null), BUYER_EMAIL), "TICKET_SALES_CLOSED");
    }

    @Test
    void unverifiedBuyersAndBuyersWithManyOpenCheckoutsAreRefused() {
        when(orderRepository.countByBuyerIdAndStatus(buyer.getId(), TicketOrder.Status.PENDING_PAYMENT)).thenReturn(3L);
        assertCode(() -> service.createOrder(event.getId(), request(1, null), BUYER_EMAIL), "TICKET_TOO_MANY_PENDING_ORDERS");

        buyer.setEmailVerified(false);
        assertCode(() -> service.createOrder(event.getId(), request(1, null), BUYER_EMAIL), "TICKET_BUYER_NOT_VERIFIED");
    }

    @Test
    void retryingWithTheSameKeyReturnsTheOriginalOrder() {
        TicketOrderDto first = service.createOrder(event.getId(), request(1, null), BUYER_EMAIL);
        when(orderRepository.findByBuyerIdAndIdempotencyKey(buyer.getId(), "checkout-key-1"))
            .thenReturn(Optional.of(orders.get(first.id())));

        TicketOrderDto again = service.createOrder(event.getId(), request(1, null), BUYER_EMAIL);

        assertThat(again.id()).isEqualTo(first.id());
        verify(ticketTypeRepository).hold(general.getId(), 1);
    }

    @Test
    void confirmedPaymentIssuesTicketsExactlyOnce() {
        TicketOrderDto order = service.createOrder(event.getId(), request(2, null), BUYER_EMAIL);
        when(orderRepository.findByProviderAndProviderRef("PESEPAY", "PSP-REF-1")).thenReturn(Optional.of(orders.get(order.id())));
        when(pesepayClient.checkStatus("PSP-REF-1")).thenReturn("SUCCESS");

        assertThat(service.handleProviderReference("PESEPAY", "PSP-REF-1")).isTrue();
        assertThat(service.handleProviderReference("PESEPAY", "PSP-REF-1")).isTrue();

        assertThat(orders.get(order.id()).getStatus()).isEqualTo(TicketOrder.Status.PAID);
        assertThat(issued).hasSize(2);
        verify(ticketTypeRepository).convertHeldToSold(general.getId(), 2);
    }

    @Test
    void paymentAfterTheHoldLapsedIsFlaggedForRefundWhenStockIsGone() {
        TicketOrderDto order = service.createOrder(event.getId(), request(2, null), BUYER_EMAIL);
        TicketOrder stored = orders.get(order.id());
        stored.setStatus(TicketOrder.Status.EXPIRED);
        when(orderRepository.findByProviderAndProviderRef("PESEPAY", "PSP-REF-1")).thenReturn(Optional.of(stored));
        when(pesepayClient.checkStatus("PSP-REF-1")).thenReturn("SUCCESS");
        when(ticketTypeRepository.sellWithoutHold(general.getId(), 2)).thenReturn(0);

        service.handleProviderReference("PESEPAY", "PSP-REF-1");

        assertThat(stored.getStatus()).isEqualTo(TicketOrder.Status.PAID_UNFULFILLED);
        assertThat(issued).isEmpty();
    }

    @Test
    void failedPaymentsReleaseTheHeldStock() {
        TicketOrderDto order = service.createOrder(event.getId(), request(2, null), BUYER_EMAIL);
        when(orderRepository.findByProviderAndProviderRef("PESEPAY", "PSP-REF-1")).thenReturn(Optional.of(orders.get(order.id())));
        when(pesepayClient.checkStatus("PSP-REF-1")).thenReturn("FAILED");

        service.handleProviderReference("PESEPAY", "PSP-REF-1");

        assertThat(orders.get(order.id()).getStatus()).isEqualTo(TicketOrder.Status.FAILED);
        verify(ticketTypeRepository).release(general.getId(), 2);
    }

    @Test
    void aProviderOutageWhileStartingCheckoutReleasesTheHold() {
        when(pesepayClient.initiate(anyDouble(), anyString(), anyString(), anyString(), anyString(), anyString()))
            .thenThrow(new ApiException("Payment provider unavailable"));

        assertThatThrownBy(() -> service.createOrder(event.getId(), request(2, null), BUYER_EMAIL))
            .isInstanceOf(ApiException.class);

        assertThat(orders.values()).singleElement().extracting(TicketOrder::getStatus).isEqualTo(TicketOrder.Status.FAILED);
        verify(ticketTypeRepository).release(general.getId(), 2);
    }

    @Test
    void walletCodesVerify() {
        general.setPrice(BigDecimal.ZERO);
        service.createOrder(event.getId(), request(1, null), BUYER_EMAIL);
        when(ticketRepository.findActiveForHolder(buyer.getId())).thenReturn(issued);

        List<MyTicketDto> tickets = service.myTickets(BUYER_EMAIL);

        assertThat(tickets).singleElement().satisfies(ticket -> {
            assertThat(ticket.eventName()).isEqualTo("City Expo");
            assertThat(credentials.verify(ticket.code())).isPresent();
        });
    }

    @Test
    void holdersCanOpenTheirOwnTicketCodeButNobodyElses() {
        general.setPrice(BigDecimal.ZERO);
        service.createOrder(event.getId(), request(1, null), BUYER_EMAIL);
        Ticket ticket = issued.get(0);
        when(ticketRepository.findById(ticket.getId())).thenReturn(Optional.of(ticket));

        TicketCodeDto code = service.myTicketCode(ticket.getId(), BUYER_EMAIL);

        assertThat(code.ticketId()).isEqualTo(ticket.getId());
        assertThat(credentials.verify(code.code())).isPresent();
        assertThat(java.util.Base64.getDecoder().decode(code.imagePngBase64())).startsWith(0x89, 'P', 'N', 'G');

        User stranger = User.builder().id(UUID.randomUUID()).email("other@example.com").isActive(true).build();
        when(accessGuard.requireActor("other@example.com")).thenReturn(stranger);
        assertThatThrownBy(() -> service.myTicketCode(ticket.getId(), "other@example.com"))
            .isInstanceOf(ResourceNotFoundException.class);

        ticket.setStatus(Ticket.Status.VOID);
        assertThatThrownBy(() -> service.myTicketCode(ticket.getId(), BUYER_EMAIL))
            .isInstanceOf(ResourceNotFoundException.class);
    }

    private TicketOrderRequest request(int quantity, List<String> names) {
        return new TicketOrderRequest("checkout-key-1", List.of(new TicketOrderLineRequest(general.getId(), quantity, names)));
    }

    private static void assertCode(org.assertj.core.api.ThrowableAssert.ThrowingCallable call, String code) {
        assertThatThrownBy(call).isInstanceOfAny(ApiException.class, com.racetracker.exception.ConflictException.class)
            .extracting("code").isEqualTo(code);
    }
}
