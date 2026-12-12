package com.racetracker.controller;

import com.racetracker.dto.ticketing.EventCategoryDto;
import com.racetracker.dto.ticketing.MyTicketDto;
import com.racetracker.dto.ticketing.PublicEventDto;
import com.racetracker.dto.ticketing.PublicEventSummaryDto;
import com.racetracker.dto.ticketing.TicketCodeDto;
import com.racetracker.dto.ticketing.TicketOrderDto;
import com.racetracker.dto.ticketing.TicketOrderRequest;
import com.racetracker.service.ticketing.TicketOrderService;
import com.racetracker.service.ticketing.TicketingEventService;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/v${racetracker.api.version}")
public class TicketingPublicController {

    private final TicketingEventService eventService;
    private final TicketOrderService orderService;

    public TicketingPublicController(TicketingEventService eventService, TicketOrderService orderService) {
        this.eventService = eventService;
        this.orderService = orderService;
    }

    @GetMapping("/public/event-categories")
    public List<EventCategoryDto> categories() {
        return eventService.categories(false);
    }

    @GetMapping("/public/events")
    public Page<PublicEventSummaryDto> events(@RequestParam(required = false) String category,
                                              @RequestParam(defaultValue = "0") int page,
                                              @RequestParam(defaultValue = "24") int size) {
        return eventService.publicEvents(category, PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 60)));
    }

    @GetMapping("/public/events/{eventId}")
    public PublicEventDto event(@PathVariable UUID eventId) {
        return eventService.publicEvent(eventId);
    }

    @PostMapping("/ticketing/events/{eventId}/orders")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<TicketOrderDto> createOrder(@PathVariable UUID eventId, @Valid @RequestBody TicketOrderRequest request,
                                                      Authentication authentication) {
        return ResponseEntity.status(HttpStatus.CREATED).body(orderService.createOrder(eventId, request, authentication.getName()));
    }

    @GetMapping("/ticketing/orders/{orderId}")
    @PreAuthorize("isAuthenticated()")
    public TicketOrderDto order(@PathVariable UUID orderId, @RequestParam(defaultValue = "false") boolean refresh,
                                Authentication authentication) {
        return orderService.getOrder(orderId, authentication.getName(), refresh);
    }

    @GetMapping("/ticketing/me/tickets")
    @PreAuthorize("isAuthenticated()")
    public List<MyTicketDto> myTickets(Authentication authentication) {
        return orderService.myTickets(authentication.getName());
    }

    @GetMapping("/ticketing/me/tickets/{ticketId}/code")
    @PreAuthorize("isAuthenticated()")
    public TicketCodeDto myTicketCode(@PathVariable UUID ticketId, Authentication authentication) {
        return orderService.myTicketCode(ticketId, authentication.getName());
    }
}
