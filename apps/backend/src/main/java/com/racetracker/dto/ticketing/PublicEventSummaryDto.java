package com.racetracker.dto.ticketing;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.UUID;

public record PublicEventSummaryDto(
    UUID id,
    String name,
    EventCategoryDto category,
    UUID raceId,
    String venueName,
    String city,
    String country,
    String timezone,
    OffsetDateTime startsAt,
    OffsetDateTime endsAt,
    String status,
    String currency,
    BigDecimal fromPrice,
    boolean salesOpen
) {
}
