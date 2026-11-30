package com.racetracker.dto.ticketing;

import jakarta.validation.constraints.*;

public record GatePassRevokeRequest(
    @NotBlank @Size(max = 500) String reason
) {
}
