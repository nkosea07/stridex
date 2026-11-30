package com.racetracker.dto.ticketing;

import java.time.OffsetDateTime;
import java.util.UUID;

public record TicketedEventDto(
    UUID id,
    EventCategoryDto category,
    UUID raceId,
    String raceName,
    String name,
    String description,
    String venueName,
    String venueAddress,
    String city,
    String country,
    String timezone,
    OffsetDateTime startsAt,
    OffsetDateTime endsAt,
    String status,
    String visibility,
    String currency,
    int salesCloseMinutesBeforeStart,
    Integer complimentaryPassQuota,
    boolean canManage,
    OffsetDateTime createdAt
) {
}
