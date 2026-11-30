package com.racetracker.repository;

import com.racetracker.model.EventStaff;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface EventStaffRepository extends JpaRepository<EventStaff, UUID> {

    List<EventStaff> findByEventIdOrderByAssignedAtAsc(UUID eventId);

    Optional<EventStaff> findByEventIdAndUserId(UUID eventId, UUID userId);

    boolean existsByEventIdAndUserIdAndRole(UUID eventId, UUID userId, EventStaff.Role role);

    boolean existsByEventIdAndUserId(UUID eventId, UUID userId);
}
