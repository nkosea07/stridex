package com.racetracker.repository;

import com.racetracker.model.TicketType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TicketTypeRepository extends JpaRepository<TicketType, UUID> {

    List<TicketType> findByEventIdOrderBySortOrderAscNameAsc(UUID eventId);

    Optional<TicketType> findByIdAndEventId(UUID id, UUID eventId);

    boolean existsByEventIdAndNameIgnoreCase(UUID eventId, String name);

    boolean existsByEventIdAndActiveTrue(UUID eventId);

    @Query("""
        select t.event.id, min(t.price) from TicketType t
        where t.event.id in :eventIds and t.active = true and t.hidden = false
        group by t.event.id
    """)
    List<Object[]> minPublicPrices(@Param("eventIds") Collection<UUID> eventIds);

    @Query("select count(t) > 0 from TicketType t join t.zones z where z.id = :zoneId")
    boolean isZoneUsed(@Param("zoneId") UUID zoneId);

    @Modifying(flushAutomatically = true)
    @Query("""
        update TicketType t set t.heldCount = t.heldCount + :quantity
        where t.id = :id and (t.capacity is null or t.soldCount + t.heldCount + :quantity <= t.capacity)
    """)
    int hold(@Param("id") UUID id, @Param("quantity") int quantity);

    @Modifying(flushAutomatically = true)
    @Query("update TicketType t set t.heldCount = t.heldCount - :quantity where t.id = :id and t.heldCount >= :quantity")
    int release(@Param("id") UUID id, @Param("quantity") int quantity);

    @Modifying(flushAutomatically = true)
    @Query("""
        update TicketType t set t.heldCount = t.heldCount - :quantity, t.soldCount = t.soldCount + :quantity
        where t.id = :id and t.heldCount >= :quantity
    """)
    int convertHeldToSold(@Param("id") UUID id, @Param("quantity") int quantity);

    @Modifying(flushAutomatically = true)
    @Query("update TicketType t set t.soldCount = t.soldCount - :quantity where t.id = :id and t.soldCount >= :quantity")
    int unsell(@Param("id") UUID id, @Param("quantity") int quantity);

    @Modifying(flushAutomatically = true)
    @Query("""
        update TicketType t set t.soldCount = t.soldCount + :quantity
        where t.id = :id and (t.capacity is null or t.soldCount + t.heldCount + :quantity <= t.capacity)
    """)
    int sellWithoutHold(@Param("id") UUID id, @Param("quantity") int quantity);
}
