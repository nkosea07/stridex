package com.racetracker.dto.ticketing;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public record PublicTicketTypeDto(
    UUID id,
    String name,
    String description,
    BigDecimal price,
    String currency,
    Integer remaining,
    boolean soldOut,
    boolean onSale,
    OffsetDateTime salesStart,
    OffsetDateTime salesEnd,
    int minPerOrder,
    int maxPerOrder,
    List<String> zones
) {
}
