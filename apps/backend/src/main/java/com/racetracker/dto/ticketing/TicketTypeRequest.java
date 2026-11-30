package com.racetracker.dto.ticketing;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public record TicketTypeRequest(
    @NotBlank @Size(max = 120) String name,
    @Size(max = 2000) String description,
    @NotNull @DecimalMin("0.00") @Digits(integer = 10, fraction = 2) BigDecimal price,
    @Min(1) Integer capacity,
    OffsetDateTime salesStart,
    OffsetDateTime salesEnd,
    @Min(1) @Max(50) Integer minPerOrder,
    @Min(1) @Max(50) Integer maxPerOrder,
    @Min(1) Integer maxPerAccount,
    @Pattern(regexp = "NONE|FACE_VALUE") String transferPolicy,
    Boolean hidden,
    Boolean active,
    Integer sortOrder,
    List<UUID> zoneIds
) {
}
