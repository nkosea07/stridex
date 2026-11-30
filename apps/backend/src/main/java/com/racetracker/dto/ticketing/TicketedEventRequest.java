package com.racetracker.dto.ticketing;

import jakarta.validation.constraints.*;
import java.time.OffsetDateTime;
import java.util.UUID;

public record TicketedEventRequest(
    @NotNull UUID categoryId,
    UUID raceId,
    @NotBlank @Size(max = 200) String name,
    @Size(max = 10000) String description,
    @Size(max = 200) String venueName,
    @Size(max = 300) String venueAddress,
    @Size(max = 120) String city,
    @Size(max = 120) String country,
    @Size(max = 64) String timezone,
    @NotNull OffsetDateTime startsAt,
    @NotNull OffsetDateTime endsAt,
    @Pattern(regexp = "PUBLIC|UNLISTED") String visibility,
    @Pattern(regexp = "[A-Z]{3}") String currency,
    @Min(0) @Max(10080) Integer salesCloseMinutesBeforeStart,
    @Min(0) Integer complimentaryPassQuota
) {
}
