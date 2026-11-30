package com.racetracker.dto.ticketing;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public record TicketOrderDto(
    UUID id,
    UUID eventId,
    String eventName,
    String status,
    BigDecimal totalAmount,
    String currency,
    OffsetDateTime expiresAt,
    String checkoutUrl,
    OffsetDateTime paidAt,
    List<TicketOrderLineDto> lines,
    List<MyTicketDto> tickets
) {
}
