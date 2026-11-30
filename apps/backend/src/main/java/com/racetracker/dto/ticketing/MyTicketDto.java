package com.racetracker.dto.ticketing;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public record MyTicketDto(
    UUID id,
    UUID eventId,
    String eventName,
    OffsetDateTime eventStartsAt,
    OffsetDateTime eventEndsAt,
    String venueName,
    String city,
    String timezone,
    String ticketTypeName,
    List<String> zones,
    String holderName,
    String status,
    BigDecimal pricePaid,
    String currency,
    OffsetDateTime checkedInAt,
    String code
) {
}
