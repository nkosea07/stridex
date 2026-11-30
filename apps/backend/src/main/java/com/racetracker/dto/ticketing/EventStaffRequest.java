package com.racetracker.dto.ticketing;

import jakarta.validation.constraints.*;

public record EventStaffRequest(
    @NotBlank @Email String email,
    @NotBlank @Pattern(regexp = "MANAGER|SCANNER") String role
) {
}
