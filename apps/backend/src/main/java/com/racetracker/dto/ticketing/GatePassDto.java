package com.racetracker.dto.ticketing;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public record GatePassDto(
    UUID id,
    String kind,
    String holderName,
    String organisation,
    String holderEmail,
    String vehicleRegistration,
    OffsetDateTime validFrom,
    OffsetDateTime validUntil,
    String status,
    List<EventZoneDto> zones,
    OffsetDateTime createdAt,
    OffsetDateTime revokedAt,
    String revocationReason
) {
}
