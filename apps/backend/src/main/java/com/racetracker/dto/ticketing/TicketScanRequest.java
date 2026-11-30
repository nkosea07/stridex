package com.racetracker.dto.ticketing;

import jakarta.validation.constraints.*;

public record TicketScanRequest(
    @NotBlank @Size(max = 1000) String code,
    @Size(max = 80) String deviceId
) {
}
