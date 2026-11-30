package com.racetracker.repository;

import com.racetracker.model.*;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.Optional;
import java.util.UUID;

public interface TicketedEventRepository extends JpaRepository<TicketedEvent, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select e from TicketedEvent e where e.id = :id")
    Optional<TicketedEvent> findByIdForUpdate(@Param("id") UUID id);

    @Query("""
        select e from TicketedEvent e
        where e.visibility = com.racetracker.model.TicketedEvent.Visibility.PUBLIC
          and e.status in :statuses
          and e.endsAt >= :now
          and (:categoryId is null or e.category.id = :categoryId)
        order by e.startsAt asc
    """)
    Page<TicketedEvent> searchPublic(@Param("statuses") Collection<TicketedEvent.Status> statuses,
                                     @Param("now") OffsetDateTime now,
                                     @Param("categoryId") UUID categoryId,
                                     Pageable pageable);

    @Query("select e from TicketedEvent e order by e.startsAt desc")
    Page<TicketedEvent> findAllForAdmin(Pageable pageable);

    @Query("""
        select e from TicketedEvent e
        where e.createdBy.id = :userId
           or exists (select 1 from EventStaff s where s.event = e and s.user.id = :userId)
           or (e.race is not null and exists (select 1 from Race r join r.admins a where r = e.race and a.id = :userId))
        order by e.startsAt desc
    """)
    Page<TicketedEvent> findManagedBy(@Param("userId") UUID userId, Pageable pageable);
}
