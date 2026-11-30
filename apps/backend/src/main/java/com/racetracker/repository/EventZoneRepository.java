package com.racetracker.repository;

import com.racetracker.model.EventZone;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface EventZoneRepository extends JpaRepository<EventZone, UUID> {

    List<EventZone> findByEventIdOrderByNameAsc(UUID eventId);

    List<EventZone> findByEventIdAndIdIn(UUID eventId, Collection<UUID> ids);

    Optional<EventZone> findByIdAndEventId(UUID id, UUID eventId);

    boolean existsByEventIdAndNameIgnoreCase(UUID eventId, String name);
}
