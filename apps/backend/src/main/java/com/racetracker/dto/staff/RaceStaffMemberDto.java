package com.racetracker.dto.staff;

import com.racetracker.model.User;

import java.time.OffsetDateTime;
import java.util.UUID;

public record RaceStaffMemberDto(
    UUID userId,
    String firstName,
    String lastName,
    String email,
    User.UserRole role,
    OffsetDateTime assignedAt
) {
}
