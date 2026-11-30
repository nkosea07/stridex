package com.racetracker.dto.ticketing;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public record TicketTypeDto(
    UUID id,
    String name,
    String description,
    BigDecimal price,
    String currency,
    Integer capacity,
    int soldCount,
    int heldCount,
    Integer remaining,
    OffsetDateTime salesStart,
    OffsetDateTime salesEnd,
    int minPerOrder,
    int maxPerOrder,
    Integer maxPerAccount,
    String transferPolicy,
    boolean hidden,
    boolean active,
    int sortOrder,
    List<EventZoneDto> zones
) {
}
