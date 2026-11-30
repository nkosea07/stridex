package com.racetracker.dto.ticketing;

import jakarta.validation.constraints.*;

public record TicketedEventStatusRequest(
    @NotBlank @Pattern(regexp = "ON_SALE|SALES_CLOSED|COMPLETED|CANCELLED") String status
) {
}
