package com.racetracker.service.ticketing;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class TicketOrderExpiryJob {

    private final TicketOrderService orderService;

    public TicketOrderExpiryJob(TicketOrderService orderService) {
        this.orderService = orderService;
    }

    @Scheduled(
        initialDelayString = "${racetracker.ticketing.expiry-initial-delay-millis:30000}",
        fixedDelayString = "${racetracker.ticketing.expiry-interval-millis:60000}"
    )
    public void expireStaleOrders() {
        orderService.expireStaleOrders();
    }
}
