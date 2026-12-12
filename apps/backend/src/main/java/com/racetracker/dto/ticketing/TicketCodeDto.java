package com.racetracker.dto.ticketing;

import java.util.UUID;

public record TicketCodeDto(
    UUID ticketId,
    String code,
    String imagePngBase64
) {
}
