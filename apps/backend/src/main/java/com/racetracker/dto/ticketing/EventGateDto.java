package com.racetracker.dto.ticketing;

import java.util.List;
import java.util.UUID;

public record EventGateDto(
    UUID id,
    String name,
    boolean active,
    List<EventZoneDto> zones
) {
}
