package com.racetracker.repository;

import com.racetracker.model.EventGate;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface EventGateRepository extends JpaRepository<EventGate, UUID> {

    List<EventGate> findByEventIdOrderByNameAsc(UUID eventId);

    Optional<EventGate> findByIdAndEventId(UUID id, UUID eventId);

    boolean existsByEventIdAndNameIgnoreCase(UUID eventId, String name);

    @Query("select count(g) > 0 from EventGate g join g.zones z where z.id = :zoneId")
    boolean isZoneUsed(@Param("zoneId") UUID zoneId);
}
