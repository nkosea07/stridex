package com.racetracker.repository;

import com.racetracker.model.EventGatePass;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface EventGatePassRepository extends JpaRepository<EventGatePass, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from EventGatePass p where p.id = :id")
    Optional<EventGatePass> findByIdForUpdate(@Param("id") UUID id);

    Optional<EventGatePass> findByIdAndEventId(UUID id, UUID eventId);

    @Query("select count(p) > 0 from EventGatePass p join p.zones z where z.id = :zoneId")
    boolean isZoneUsed(@Param("zoneId") UUID zoneId);

    Page<EventGatePass> findByEventIdOrderByCreatedAtDesc(UUID eventId, Pageable pageable);

    long countByEventIdAndKindAndStatus(UUID eventId, EventGatePass.Kind kind, EventGatePass.Status status);

    @Query("""
        select p.kind, count(p) from EventGatePass p
        where p.event.id = :eventId and p.status = com.racetracker.model.EventGatePass.Status.ACTIVE
        group by p.kind
    """)
    List<Object[]> countActiveByKind(@Param("eventId") UUID eventId);
}
