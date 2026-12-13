package com.racetracker.service.ticketing;

import com.racetracker.config.RaceTrackerProperties;
import com.racetracker.dto.ticketing.MyTicketDto;
import com.racetracker.dto.ticketing.TicketCodeDto;
import com.racetracker.dto.ticketing.TicketOrderDto;
import com.racetracker.dto.ticketing.TicketOrderLineDto;
import com.racetracker.dto.ticketing.TicketOrderLineRequest;
import com.racetracker.dto.ticketing.TicketOrderRequest;
import com.racetracker.exception.ApiException;
import com.racetracker.exception.ConflictException;
import com.racetracker.exception.ResourceNotFoundException;
import com.racetracker.model.Ticket;
import com.racetracker.model.TicketOrder;
import com.racetracker.model.TicketOrderLine;
import com.racetracker.model.TicketScan;
import com.racetracker.model.TicketType;
import com.racetracker.model.TicketedEvent;
import com.racetracker.model.User;
import com.racetracker.repository.TicketOrderRepository;
import com.racetracker.repository.TicketRepository;
import com.racetracker.repository.TicketTypeRepository;
import com.racetracker.repository.TicketedEventRepository;
import com.racetracker.security.TicketingAccessGuard;
import com.racetracker.service.AuditEventService;
import com.racetracker.service.TicketCredentials;
import com.racetracker.service.TicketPaymentCallbackHandler;
import com.racetracker.service.impl.PesepayClient;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Slf4j
@Service
public class TicketOrderService implements TicketPaymentCallbackHandler {

    static final String PROVIDER_PESEPAY = "PESEPAY";
    static final String PROVIDER_FREE = "FREE";

    private final TicketedEventRepository eventRepository;
    private final TicketTypeRepository ticketTypeRepository;
    private final TicketOrderRepository orderRepository;
    private final TicketRepository ticketRepository;
    private final TicketingAccessGuard accessGuard;
    private final TicketCredentials credentials;
    private final PesepayClient pesepayClient;
    private final AuditEventService auditEventService;
    private final RaceTrackerProperties properties;
    private final TransactionTemplate transactionTemplate;

    public TicketOrderService(TicketedEventRepository eventRepository, TicketTypeRepository ticketTypeRepository,
                              TicketOrderRepository orderRepository, TicketRepository ticketRepository,
                              TicketingAccessGuard accessGuard, TicketCredentials credentials, PesepayClient pesepayClient,
                              AuditEventService auditEventService, RaceTrackerProperties properties,
                              TransactionTemplate transactionTemplate) {
        this.eventRepository = eventRepository;
        this.ticketTypeRepository = ticketTypeRepository;
        this.orderRepository = orderRepository;
        this.ticketRepository = ticketRepository;
        this.accessGuard = accessGuard;
        this.credentials = credentials;
        this.pesepayClient = pesepayClient;
        this.auditEventService = auditEventService;
        this.properties = properties;
        this.transactionTemplate = transactionTemplate;
    }

    public TicketOrderDto createOrder(UUID eventId, TicketOrderRequest request, String actorEmail) {
        Staged staged = transactionTemplate.execute(status -> stageOrder(eventId, request, actorEmail));
        if (staged.payable() == null) {
            return staged.order();
        }
        PesepayClient.InitiateResult result;
        try {
            result = pesepayClient.initiate(staged.payable().doubleValue(), staged.currency(),
                "Tickets - " + staged.eventName(), properties.getPayments().getResultUrl(),
                returnUrl(staged.orderId()), staged.merchantReference());
        } catch (RuntimeException ex) {
            transactionTemplate.executeWithoutResult(status -> failBeforePayment(staged.orderId()));
            throw ex;
        }
        return transactionTemplate.execute(status -> recordCheckoutStarted(staged.orderId(), result));
    }

    @Transactional
    public TicketOrderDto getOrder(UUID orderId, String actorEmail, boolean refreshFromProvider) {
        User actor = accessGuard.requireActor(actorEmail);
        TicketOrder order = orderRepository.findByIdAndBuyerId(orderId, actor.getId())
            .orElseThrow(() -> new ResourceNotFoundException("Order not found"));
        if (refreshFromProvider && order.getStatus() == TicketOrder.Status.PENDING_PAYMENT && order.getProviderRef() != null) {
            applyProviderStatus(order.getId(), pesepayClient.checkStatus(order.getProviderRef()));
            order = orderRepository.findById(orderId).orElseThrow();
        }
        return toDto(order);
    }

    @Transactional(readOnly = true)
    public List<MyTicketDto> myTickets(String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        return ticketRepository.findActiveForHolder(actor.getId()).stream()
            .map(ticket -> TicketingDtos.ticket(ticket, codeFor(ticket)))
            .toList();
    }

    @Transactional(readOnly = true)
    public TicketCodeDto myTicketCode(UUID ticketId, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        Ticket ticket = ticketRepository.findById(ticketId)
            .filter(found -> found.getHolder() != null && found.getHolder().getId().equals(actor.getId()))
            .filter(found -> found.getStatus() != Ticket.Status.VOID)
            .orElseThrow(() -> new ResourceNotFoundException("Ticket not found"));
        String code = codeFor(ticket);
        return new TicketCodeDto(ticket.getId(), code, com.racetracker.service.QrCodes.pngBase64(code, 360));
    }

    @Override
    public boolean handleProviderReference(String provider, String providerReference) {
        TicketOrder order = orderRepository.findByProviderAndProviderRef(provider, providerReference).orElse(null);
        if (order == null) {
            return false;
        }
        String status = pesepayClient.checkStatus(providerReference);
        transactionTemplate.executeWithoutResult(tx -> applyProviderStatus(order.getId(), status));
        return true;
    }

    public void expireStaleOrders() {
        OffsetDateTime now = OffsetDateTime.now();
        List<UUID> ids = orderRepository.findExpiredPendingIds(now, PageRequest.of(0, 200));
        for (UUID id : ids) {
            try {
                String providerStatus = null;
                TicketOrder snapshot = orderRepository.findById(id).orElse(null);
                if (snapshot != null && snapshot.getProviderRef() != null) {
                    providerStatus = pesepayClient.checkStatus(snapshot.getProviderRef());
                }
                String finalStatus = providerStatus;
                transactionTemplate.executeWithoutResult(tx -> expireOrSettle(id, finalStatus, now));
            } catch (RuntimeException ex) {
                log.warn("Ticket order expiry check failed; orderId={}", id, ex);
            }
        }
    }

    private Staged stageOrder(UUID eventId, TicketOrderRequest request, String actorEmail) {
        User buyer = accessGuard.requireActor(actorEmail);
        if (!Boolean.TRUE.equals(buyer.getEmailVerified()) || !Boolean.TRUE.equals(buyer.getIsActive())) {
            throw new ConflictException("Verify your email before buying tickets", "TICKET_BUYER_NOT_VERIFIED");
        }
        TicketOrder existing = orderRepository.findByBuyerIdAndIdempotencyKey(buyer.getId(), request.idempotencyKey()).orElse(null);
        if (existing != null) {
            if (!existing.getEvent().getId().equals(eventId)) {
                throw new ConflictException("This order reference was already used for another event", "TICKET_ORDER_KEY_REUSED");
            }
            return new Staged(toDto(existing), true, existing.getId(), null, null, null, null);
        }

        TicketedEvent event = eventRepository.findById(eventId)
            .orElseThrow(() -> new ResourceNotFoundException("Event not found"));
        OffsetDateTime now = OffsetDateTime.now();
        if (!TicketingEventService.salesOpen(event, now)) {
            throw new ConflictException("Ticket sales for this event are closed", "TICKET_SALES_CLOSED");
        }
        RaceTrackerProperties.Ticketing settings = properties.getTicketing();
        if (orderRepository.countByBuyerIdAndStatus(buyer.getId(), TicketOrder.Status.PENDING_PAYMENT)
            >= settings.getMaxPendingOrdersPerBuyer()) {
            throw new ConflictException("Finish or cancel your open checkouts before starting another",
                "TICKET_TOO_MANY_PENDING_ORDERS");
        }

        int totalTickets = request.lines().stream().mapToInt(TicketOrderLineRequest::quantity).sum();
        if (totalTickets > settings.getMaxTicketsPerOrder()) {
            throw new ApiException("An order can hold at most " + settings.getMaxTicketsPerOrder() + " tickets",
                "TICKET_ORDER_TOO_LARGE");
        }
        Set<UUID> seenTypes = new HashSet<>();
        TicketOrder order = TicketOrder.builder()
            .event(event)
            .buyer(buyer)
            .status(TicketOrder.Status.PENDING_PAYMENT)
            .currency(event.getCurrency())
            .idempotencyKey(request.idempotencyKey())
            .expiresAt(now.plusMinutes(settings.getHoldMinutes()))
            .totalAmount(BigDecimal.ZERO)
            .build();
        BigDecimal total = BigDecimal.ZERO;
        for (TicketOrderLineRequest lineRequest : request.lines()) {
            if (!seenTypes.add(lineRequest.ticketTypeId())) {
                throw new ApiException("List each ticket type once per order", "TICKET_ORDER_DUPLICATE_TYPE");
            }
            TicketType type = ticketTypeRepository.findByIdAndEventId(lineRequest.ticketTypeId(), eventId)
                .filter(found -> !Boolean.TRUE.equals(found.getHidden()))
                .orElseThrow(() -> new ResourceNotFoundException("Ticket type not found"));
            validateLine(type, lineRequest, buyer, now);
            if (ticketTypeRepository.hold(type.getId(), lineRequest.quantity()) != 1) {
                throw new ConflictException("Not enough " + type.getName() + " tickets are left", "TICKET_TYPE_SOLD_OUT");
            }
            List<String> names = lineRequest.attendeeNames() == null ? List.of() : lineRequest.attendeeNames().stream()
                .map(name -> name == null ? "" : name.trim())
                .toList();
            if (names.size() > lineRequest.quantity()) {
                throw new ApiException("There are more attendee names than tickets", "TICKET_ORDER_NAMES");
            }
            order.getLines().add(TicketOrderLine.builder()
                .order(order)
                .ticketType(type)
                .quantity(lineRequest.quantity())
                .unitPrice(type.getPrice())
                .attendeeNames(new ArrayList<>(names))
                .build());
            total = total.add(type.getPrice().multiply(BigDecimal.valueOf(lineRequest.quantity())));
        }
        order.setTotalAmount(total);
        order = orderRepository.save(order);

        if (total.signum() == 0) {
            order.setProvider(PROVIDER_FREE);
            fulfil(order, false);
            auditEventService.recordInCurrentTransaction("TICKET_ORDER_FULFILLED", buyer.getId(), "TICKET_ORDER",
                order.getId().toString(), "SUCCESS", Map.of("eventId", eventId.toString(), "tickets", totalTickets, "free", true));
            return new Staged(toDto(order), true, order.getId(), null, null, null, null);
        }
        RaceTrackerProperties.Payments payments = properties.getPayments();
        if (isBlank(payments.getResultUrl())) {
            throw new ApiException("Online payments are not set up yet", "TICKET_PAYMENTS_UNAVAILABLE");
        }
        order.setProvider(PROVIDER_PESEPAY);
        order.setMerchantReference("TKT-" + order.getId());
        auditEventService.recordInCurrentTransaction("TICKET_ORDER_CREATED", buyer.getId(), "TICKET_ORDER",
            order.getId().toString(), "SUCCESS", Map.of("eventId", eventId.toString(), "tickets", totalTickets,
                "total", total.toPlainString()));
        return new Staged(toDto(order), false, order.getId(), total, event.getCurrency(), event.getName(),
            order.getMerchantReference());
    }

    private void validateLine(TicketType type, TicketOrderLineRequest line, User buyer, OffsetDateTime now) {
        if (!TicketingDtos.typeOnSale(type, now)) {
            throw new ConflictException(type.getName() + " tickets are not on sale", "TICKET_TYPE_NOT_ON_SALE");
        }
        int quantity = line.quantity();
        if (quantity < type.getMinPerOrder() || quantity > type.getMaxPerOrder()) {
            throw new ApiException("Choose between " + type.getMinPerOrder() + " and " + type.getMaxPerOrder()
                + " " + type.getName() + " tickets", "TICKET_TYPE_ORDER_LIMIT");
        }
        if (type.getMaxPerAccount() != null) {
            long owned = ticketRepository.countActiveForHolderAndType(buyer.getId(), type.getId())
                + orderRepository.pendingQuantityForBuyer(buyer.getId(), type.getId());
            if (owned + quantity > type.getMaxPerAccount()) {
                throw new ConflictException("You can hold at most " + type.getMaxPerAccount() + " " + type.getName()
                    + " tickets", "TICKET_TYPE_ACCOUNT_LIMIT");
            }
        }
    }

    private TicketOrderDto recordCheckoutStarted(UUID orderId, PesepayClient.InitiateResult result) {
        TicketOrder order = orderRepository.findByIdForUpdate(orderId).orElseThrow();
        order.setProviderRef(result.referenceNumber());
        order.setCheckoutUrl(result.redirectUrl());
        return toDto(order);
    }

    private void failBeforePayment(UUID orderId) {
        TicketOrder order = orderRepository.findByIdForUpdate(orderId).orElse(null);
        if (order == null || order.getStatus() != TicketOrder.Status.PENDING_PAYMENT || order.getProviderRef() != null) {
            return;
        }
        releaseHolds(order);
        order.setStatus(TicketOrder.Status.FAILED);
    }

    void applyProviderStatus(UUID orderId, String providerStatus) {
        TicketOrder order = orderRepository.findByIdForUpdate(orderId).orElse(null);
        if (order == null) {
            return;
        }
        String normalized = providerStatus == null ? "" : providerStatus.trim().toUpperCase(Locale.ROOT);
        switch (normalized) {
            case "SUCCESS" -> settlePaid(order);
            case "FAILED", "CANCELLED", "DECLINED", "TIME_OUT", "TIMEOUT" -> {
                if (order.getStatus() == TicketOrder.Status.PENDING_PAYMENT) {
                    releaseHolds(order);
                    order.setStatus(TicketOrder.Status.FAILED);
                    auditEventService.recordInCurrentTransaction("TICKET_ORDER_FAILED", order.getBuyer().getId(),
                        "TICKET_ORDER", order.getId().toString(), "FAILURE", Map.of("providerStatus", normalized));
                }
            }
            default -> {
            }
        }
    }

    private void expireOrSettle(UUID orderId, String providerStatus, OffsetDateTime now) {
        TicketOrder order = orderRepository.findByIdForUpdate(orderId).orElse(null);
        if (order == null || order.getStatus() != TicketOrder.Status.PENDING_PAYMENT || order.getExpiresAt().isAfter(now)) {
            return;
        }
        String normalized = providerStatus == null ? "" : providerStatus.trim().toUpperCase(Locale.ROOT);
        if ("SUCCESS".equals(normalized)) {
            settlePaid(order);
            return;
        }
        boolean stillPayable = order.getProviderRef() != null
            && !List.of("FAILED", "CANCELLED", "DECLINED", "TIME_OUT", "TIMEOUT").contains(normalized)
            && order.getCreatedAt().plusMinutes(properties.getTicketing().getPaymentGraceMinutes()).isAfter(now);
        if (stillPayable) {
            order.setExpiresAt(now.plusMinutes(2));
            return;
        }
        releaseHolds(order);
        order.setStatus(TicketOrder.Status.EXPIRED);
        auditEventService.recordInCurrentTransaction("TICKET_ORDER_EXPIRED", order.getBuyer().getId(), "TICKET_ORDER",
            order.getId().toString(), "SUCCESS", Map.of("providerStatus", normalized));
    }

    private void settlePaid(TicketOrder order) {
        switch (order.getStatus()) {
            case PAID, PAID_UNFULFILLED -> {
                return;
            }
            case PENDING_PAYMENT -> fulfil(order, false);
            case EXPIRED, FAILED -> {
                if (!fulfil(order, true)) {
                    order.setStatus(TicketOrder.Status.PAID_UNFULFILLED);
                    order.setPaidAt(OffsetDateTime.now());
                    log.warn("Ticket order paid after its hold lapsed and stock ran out; refund needed; orderId={}", order.getId());
                    auditEventService.recordInCurrentTransaction("TICKET_ORDER_PAID_UNFULFILLED", order.getBuyer().getId(),
                        "TICKET_ORDER", order.getId().toString(), "FAILURE", Map.of("total", order.getTotalAmount().toPlainString()));
                    return;
                }
            }
        }
        auditEventService.recordInCurrentTransaction("TICKET_ORDER_FULFILLED", order.getBuyer().getId(), "TICKET_ORDER",
            order.getId().toString(), "SUCCESS", Map.of("total", order.getTotalAmount().toPlainString()));
    }

    private boolean fulfil(TicketOrder order, boolean holdsReleased) {
        List<TicketOrderLine> sold = new ArrayList<>();
        for (TicketOrderLine line : order.getLines()) {
            int updated = holdsReleased
                ? ticketTypeRepository.sellWithoutHold(line.getTicketType().getId(), line.getQuantity())
                : ticketTypeRepository.convertHeldToSold(line.getTicketType().getId(), line.getQuantity());
            if (updated != 1) {
                if (!holdsReleased) {
                    throw new IllegalStateException("Held ticket stock is missing for order " + order.getId());
                }
                for (TicketOrderLine done : sold) {
                    ticketTypeRepository.unsell(done.getTicketType().getId(), done.getQuantity());
                }
                return false;
            }
            sold.add(line);
        }
        String buyerName = fullName(order.getBuyer());
        for (TicketOrderLine line : order.getLines()) {
            for (int index = 0; index < line.getQuantity(); index++) {
                String attendee = index < line.getAttendeeNames().size() ? line.getAttendeeNames().get(index) : "";
                ticketRepository.save(Ticket.builder()
                    .order(order)
                    .event(order.getEvent())
                    .ticketType(line.getTicketType())
                    .holder(order.getBuyer())
                    .holderName(attendee == null || attendee.isBlank() ? buyerName : attendee)
                    .pricePaid(line.getUnitPrice())
                    .build());
            }
        }
        order.setStatus(TicketOrder.Status.PAID);
        order.setPaidAt(OffsetDateTime.now());
        return true;
    }

    private void releaseHolds(TicketOrder order) {
        for (TicketOrderLine line : order.getLines()) {
            if (ticketTypeRepository.release(line.getTicketType().getId(), line.getQuantity()) != 1) {
                log.warn("Held stock was lower than expected when releasing; orderId={} ticketTypeId={}",
                    order.getId(), line.getTicketType().getId());
            }
        }
    }

    private String codeFor(Ticket ticket) {
        return ticket.getStatus() == Ticket.Status.VOID ? null
            : credentials.issue(TicketScan.CredentialKind.TICKET, ticket.getId(), ticket.getEvent().getId(),
                ticket.getCredentialVersion());
    }

    private TicketOrderDto toDto(TicketOrder order) {
        List<MyTicketDto> tickets = order.getStatus() == TicketOrder.Status.PAID
            ? ticketRepository.findByOrderIdOrderByCreatedAtAsc(order.getId()).stream()
                .map(ticket -> TicketingDtos.ticket(ticket, codeFor(ticket))).toList()
            : List.of();
        return new TicketOrderDto(order.getId(), order.getEvent().getId(), order.getEvent().getName(),
            order.getStatus().name(), order.getTotalAmount(), order.getCurrency(), order.getExpiresAt(),
            order.getStatus() == TicketOrder.Status.PENDING_PAYMENT ? order.getCheckoutUrl() : null, order.getPaidAt(),
            order.getLines().stream().map(line -> new TicketOrderLineDto(line.getTicketType().getId(),
                line.getTicketType().getName(), line.getQuantity(), line.getUnitPrice())).toList(),
            tickets);
    }

    private String returnUrl(UUID orderId) {
        String base = properties.getEmail().getFrontendBaseUrl();
        String trimmed = base == null || base.isBlank() ? "http://localhost:5173"
            : base.endsWith("/") ? base.substring(0, base.length() - 1) : base;
        return trimmed + "/tickets/orders/" + orderId;
    }

    private static String fullName(User user) {
        String name = ((user.getFirstName() == null ? "" : user.getFirstName()) + " "
            + (user.getLastName() == null ? "" : user.getLastName())).trim();
        return name.isEmpty() ? user.getEmail() : name;
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    private record Staged(TicketOrderDto order, boolean existing, UUID orderId, BigDecimal payable, String currency,
                          String eventName, String merchantReference) {
    }
}
