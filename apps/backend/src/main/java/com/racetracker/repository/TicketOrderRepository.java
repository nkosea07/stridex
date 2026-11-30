package com.racetracker.repository;

import com.racetracker.model.TicketOrder;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TicketOrderRepository extends JpaRepository<TicketOrder, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select o from TicketOrder o where o.id = :id")
    Optional<TicketOrder> findByIdForUpdate(@Param("id") UUID id);

    Optional<TicketOrder> findByIdAndBuyerId(UUID id, UUID buyerId);

    Optional<TicketOrder> findByBuyerIdAndIdempotencyKey(UUID buyerId, String idempotencyKey);

    Optional<TicketOrder> findByProviderAndProviderRef(String provider, String providerRef);

    long countByBuyerIdAndStatus(UUID buyerId, TicketOrder.Status status);

    @Query("""
        select o.id from TicketOrder o
        where o.status = com.racetracker.model.TicketOrder.Status.PENDING_PAYMENT and o.expiresAt < :now
        order by o.expiresAt asc
    """)
    List<UUID> findExpiredPendingIds(@Param("now") OffsetDateTime now, Pageable pageable);

    @Query("""
        select coalesce(sum(l.quantity), 0) from TicketOrderLine l
        where l.ticketType.id = :ticketTypeId and l.order.buyer.id = :buyerId
          and l.order.status = com.racetracker.model.TicketOrder.Status.PENDING_PAYMENT
    """)
    long pendingQuantityForBuyer(@Param("buyerId") UUID buyerId, @Param("ticketTypeId") UUID ticketTypeId);

    @Query("""
        select coalesce(sum(o.totalAmount), 0) from TicketOrder o
        where o.event.id = :eventId and o.status = com.racetracker.model.TicketOrder.Status.PAID
    """)
    java.math.BigDecimal paidRevenue(@Param("eventId") UUID eventId);

    boolean existsByEventIdAndStatusIn(UUID eventId, Collection<TicketOrder.Status> statuses);
}
