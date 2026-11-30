package com.racetracker.dto.ticketing;

import java.time.OffsetDateTime;
import java.util.UUID;

public record EventStaffDto(
    UUID userId,
    String firstName,
    String lastName,
    String email,
    String role,
    OffsetDateTime assignedAt
) {
}
