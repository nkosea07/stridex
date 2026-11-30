package com.racetracker.dto.ticketing;

import java.math.BigDecimal;
import java.util.UUID;

public record TicketOrderLineDto(
    UUID ticketTypeId,
    String ticketTypeName,
    int quantity,
    BigDecimal unitPrice
) {
}
