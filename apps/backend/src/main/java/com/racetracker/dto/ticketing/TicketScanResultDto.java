package com.racetracker.dto.ticketing;

import java.time.OffsetDateTime;

public record TicketScanResultDto(
    String result,
    boolean admitted,
    String credentialKind,
    String holderName,
    String credentialLabel,
    String organisation,
    OffsetDateTime previousAdmissionAt,
    String previousGateName,
    OffsetDateTime scannedAt
) {
}
