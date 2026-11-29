package com.racetracker.dto.staff;

import com.racetracker.model.User;

import java.util.UUID;

public record StaffCandidateDto(
    UUID userId,
    String firstName,
    String lastName,
    String email,
    User.UserRole role,
    boolean assignedToRace
) {
}
