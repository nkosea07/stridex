package com.racetracker.dto.ticketing;

import java.util.UUID;

public record EventCategoryDto(
    UUID id,
    String code,
    String name,
    boolean active,
    int sortOrder
) {
}
