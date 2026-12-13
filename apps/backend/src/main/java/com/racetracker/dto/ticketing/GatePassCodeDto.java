package com.racetracker.dto.ticketing;

import java.util.UUID;

public record GatePassCodeDto(
    UUID passId,
    String code,
    String imagePngBase64
) {
}
