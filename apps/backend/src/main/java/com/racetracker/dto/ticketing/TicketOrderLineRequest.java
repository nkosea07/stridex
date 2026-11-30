package com.racetracker.dto.ticketing;

import jakarta.validation.constraints.*;
import java.util.List;
import java.util.UUID;

public record TicketOrderLineRequest(
    @NotNull UUID ticketTypeId,
    @NotNull @Min(1) @Max(50) Integer quantity,
    @Size(max = 50) List<@Size(max = 200) String> attendeeNames
) {
}
