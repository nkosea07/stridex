package com.racetracker.dto.ticketing;

import java.time.OffsetDateTime;
import java.util.UUID;

public record TicketScanDto(
    UUID id,
    String gateName,
    String credentialKind,
    UUID credentialId,
    String result,
    String scannedByName,
    OffsetDateTime scannedAt
) {
}
