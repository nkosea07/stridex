package com.racetracker.dto.ticketing;

import jakarta.validation.constraints.*;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public record GatePassRequest(
    @NotBlank @Pattern(regexp = "STAFF|VENDOR|MEDIA|CONTRACTOR|VEHICLE|GUEST") String kind,
    @NotBlank @Size(max = 200) String holderName,
    @Size(max = 200) String organisation,
    @Email @Size(max = 255) String holderEmail,
    @Size(max = 30) String vehicleRegistration,
    OffsetDateTime validFrom,
    OffsetDateTime validUntil,
    List<UUID> zoneIds
) {
}
