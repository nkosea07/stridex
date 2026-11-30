package com.racetracker.dto.ticketing;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

public record EventSalesSummaryDto(
    String currency,
    int ticketsSold,
    int ticketsHeld,
    int ticketsCheckedIn,
    BigDecimal grossRevenue,
    List<TicketTypeDto> ticketTypes,
    Map<String, Long> activePassesByKind
) {
}
