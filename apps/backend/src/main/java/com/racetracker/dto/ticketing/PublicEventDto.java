package com.racetracker.dto.ticketing;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public record PublicEventDto(
    UUID id,
    String name,
    String description,
    EventCategoryDto category,
    UUID raceId,
    String venueName,
    String venueAddress,
    String city,
    String country,
    String timezone,
    OffsetDateTime startsAt,
    OffsetDateTime endsAt,
    String status,
    String currency,
    boolean salesOpen,
    List<PublicTicketTypeDto> ticketTypes
) {
}
