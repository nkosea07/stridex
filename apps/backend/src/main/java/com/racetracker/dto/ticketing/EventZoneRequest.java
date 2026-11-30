package com.racetracker.dto.ticketing;

import jakarta.validation.constraints.*;

public record EventZoneRequest(
    @NotBlank @Size(max = 80) String name
) {
}
