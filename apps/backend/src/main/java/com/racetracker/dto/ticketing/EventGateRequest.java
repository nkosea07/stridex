package com.racetracker.dto.ticketing;

import jakarta.validation.constraints.*;
import java.util.List;
import java.util.UUID;

public record EventGateRequest(
    @NotBlank @Size(max = 80) String name,
    Boolean active,
    List<UUID> zoneIds
) {
}
