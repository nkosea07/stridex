package com.racetracker.dto.ticketing;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;

public record TicketOrderRequest(
    @NotBlank @Size(min = 8, max = 80) @Pattern(regexp = "[A-Za-z0-9_-]+") String idempotencyKey,
    @NotEmpty @Size(max = 20) List<@Valid TicketOrderLineRequest> lines
) {
}
