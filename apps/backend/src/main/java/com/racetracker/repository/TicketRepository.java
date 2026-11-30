package com.racetracker.repository;

import com.racetracker.model.Ticket;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TicketRepository extends JpaRepository<Ticket, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from Ticket t where t.id = :id")
    Optional<Ticket> findByIdForUpdate(@Param("id") UUID id);

    @Query("""
        select t from Ticket t join fetch t.event join fetch t.ticketType
        where t.holder.id = :holderId and t.status <> com.racetracker.model.Ticket.Status.VOID
        order by t.event.startsAt asc, t.createdAt asc
    """)
    List<Ticket> findActiveForHolder(@Param("holderId") UUID holderId);

    List<Ticket> findByOrderIdOrderByCreatedAtAsc(UUID orderId);

    @Query("""
        select count(t) from Ticket t
        where t.holder.id = :holderId and t.ticketType.id = :ticketTypeId
          and t.status <> com.racetracker.model.Ticket.Status.VOID
    """)
    long countActiveForHolderAndType(@Param("holderId") UUID holderId, @Param("ticketTypeId") UUID ticketTypeId);

    long countByEventIdAndStatus(UUID eventId, Ticket.Status status);
}
