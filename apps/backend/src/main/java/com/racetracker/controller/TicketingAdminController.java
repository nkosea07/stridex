package com.racetracker.controller;

import com.racetracker.dto.auth.ApiMessageResponse;
import com.racetracker.dto.ticketing.EventCategoryDto;
import com.racetracker.dto.ticketing.EventCategoryRequest;
import com.racetracker.dto.ticketing.EventGateDto;
import com.racetracker.dto.ticketing.EventGateRequest;
import com.racetracker.dto.ticketing.EventSalesSummaryDto;
import com.racetracker.dto.ticketing.EventStaffDto;
import com.racetracker.dto.ticketing.EventStaffRequest;
import com.racetracker.dto.ticketing.EventZoneDto;
import com.racetracker.dto.ticketing.EventZoneRequest;
import com.racetracker.dto.ticketing.GatePassBulkRequest;
import com.racetracker.dto.ticketing.GatePassCodeDto;
import com.racetracker.dto.ticketing.GatePassDto;
import com.racetracker.dto.ticketing.GatePassRequest;
import com.racetracker.dto.ticketing.GatePassRevokeRequest;
import com.racetracker.dto.ticketing.TicketScanDto;
import com.racetracker.dto.ticketing.TicketScanRequest;
import com.racetracker.dto.ticketing.TicketScanResultDto;
import com.racetracker.dto.ticketing.TicketTypeDto;
import com.racetracker.dto.ticketing.TicketTypeRequest;
import com.racetracker.dto.ticketing.TicketedEventDto;
import com.racetracker.dto.ticketing.TicketedEventRequest;
import com.racetracker.dto.ticketing.TicketedEventStatusRequest;
import com.racetracker.service.ticketing.GatePassService;
import com.racetracker.service.ticketing.TicketScanService;
import com.racetracker.service.ticketing.TicketingEventService;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/v${racetracker.api.version}/ticketing")
public class TicketingAdminController {

    private static final String MANAGERS = "hasAnyRole('SUPER_ADMIN', 'RACE_ADMIN', 'OFFICIAL', 'VOLUNTEER')";

    private final TicketingEventService eventService;
    private final GatePassService passService;
    private final TicketScanService scanService;

    public TicketingAdminController(TicketingEventService eventService, GatePassService passService,
                                    TicketScanService scanService) {
        this.eventService = eventService;
        this.passService = passService;
        this.scanService = scanService;
    }

    @GetMapping("/categories")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    public List<EventCategoryDto> categories() {
        return eventService.categories(true);
    }

    @PostMapping("/categories")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    public ResponseEntity<EventCategoryDto> createCategory(@Valid @RequestBody EventCategoryRequest request,
                                                           Authentication authentication) {
        return ResponseEntity.status(HttpStatus.CREATED).body(eventService.createCategory(request, authentication.getName()));
    }

    @PutMapping("/categories/{categoryId}")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    public EventCategoryDto updateCategory(@PathVariable UUID categoryId, @Valid @RequestBody EventCategoryRequest request,
                                           Authentication authentication) {
        return eventService.updateCategory(categoryId, request, authentication.getName());
    }

    @GetMapping("/events")
    @PreAuthorize(MANAGERS)
    public Page<TicketedEventDto> events(@RequestParam(defaultValue = "0") int page,
                                         @RequestParam(defaultValue = "20") int size,
                                         Authentication authentication) {
        return eventService.listManaged(authentication.getName(),
            PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100)));
    }

    @PostMapping("/events")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN', 'RACE_ADMIN')")
    public ResponseEntity<TicketedEventDto> createEvent(@Valid @RequestBody TicketedEventRequest request,
                                                        Authentication authentication) {
        return ResponseEntity.status(HttpStatus.CREATED).body(eventService.createEvent(request, authentication.getName()));
    }

    @GetMapping("/events/{eventId}")
    @PreAuthorize(MANAGERS)
    public TicketedEventDto event(@PathVariable UUID eventId, Authentication authentication) {
        return eventService.getManaged(eventId, authentication.getName());
    }

    @PutMapping("/events/{eventId}")
    @PreAuthorize(MANAGERS)
    public TicketedEventDto updateEvent(@PathVariable UUID eventId, @Valid @RequestBody TicketedEventRequest request,
                                        Authentication authentication) {
        return eventService.updateEvent(eventId, request, authentication.getName());
    }

    @PostMapping("/events/{eventId}/status")
    @PreAuthorize(MANAGERS)
    public TicketedEventDto changeStatus(@PathVariable UUID eventId, @Valid @RequestBody TicketedEventStatusRequest request,
                                         Authentication authentication) {
        return eventService.changeStatus(eventId, request.status(), authentication.getName());
    }

    @GetMapping("/events/{eventId}/summary")
    @PreAuthorize(MANAGERS)
    public EventSalesSummaryDto summary(@PathVariable UUID eventId, Authentication authentication) {
        return eventService.summary(eventId, authentication.getName());
    }

    @GetMapping("/events/{eventId}/zones")
    @PreAuthorize(MANAGERS)
    public List<EventZoneDto> zones(@PathVariable UUID eventId, Authentication authentication) {
        return eventService.zones(eventId, authentication.getName());
    }

    @PostMapping("/events/{eventId}/zones")
    @PreAuthorize(MANAGERS)
    public ResponseEntity<EventZoneDto> addZone(@PathVariable UUID eventId, @Valid @RequestBody EventZoneRequest request,
                                                Authentication authentication) {
        return ResponseEntity.status(HttpStatus.CREATED).body(eventService.addZone(eventId, request, authentication.getName()));
    }

    @DeleteMapping("/events/{eventId}/zones/{zoneId}")
    @PreAuthorize(MANAGERS)
    public ResponseEntity<ApiMessageResponse> deleteZone(@PathVariable UUID eventId, @PathVariable UUID zoneId,
                                                         Authentication authentication) {
        eventService.deleteZone(eventId, zoneId, authentication.getName());
        return ResponseEntity.ok(new ApiMessageResponse("Zone removed"));
    }

    @GetMapping("/events/{eventId}/gates")
    @PreAuthorize(MANAGERS)
    public List<EventGateDto> gates(@PathVariable UUID eventId, Authentication authentication) {
        return eventService.gates(eventId, authentication.getName());
    }

    @PostMapping("/events/{eventId}/gates")
    @PreAuthorize(MANAGERS)
    public ResponseEntity<EventGateDto> addGate(@PathVariable UUID eventId, @Valid @RequestBody EventGateRequest request,
                                                Authentication authentication) {
        return ResponseEntity.status(HttpStatus.CREATED).body(eventService.addGate(eventId, request, authentication.getName()));
    }

    @PutMapping("/events/{eventId}/gates/{gateId}")
    @PreAuthorize(MANAGERS)
    public EventGateDto updateGate(@PathVariable UUID eventId, @PathVariable UUID gateId,
                                   @Valid @RequestBody EventGateRequest request, Authentication authentication) {
        return eventService.updateGate(eventId, gateId, request, authentication.getName());
    }

    @GetMapping("/events/{eventId}/ticket-types")
    @PreAuthorize(MANAGERS)
    public List<TicketTypeDto> ticketTypes(@PathVariable UUID eventId, Authentication authentication) {
        return eventService.ticketTypes(eventId, authentication.getName());
    }

    @PostMapping("/events/{eventId}/ticket-types")
    @PreAuthorize(MANAGERS)
    public ResponseEntity<TicketTypeDto> createTicketType(@PathVariable UUID eventId,
                                                          @Valid @RequestBody TicketTypeRequest request,
                                                          Authentication authentication) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(eventService.createTicketType(eventId, request, authentication.getName()));
    }

    @PutMapping("/events/{eventId}/ticket-types/{ticketTypeId}")
    @PreAuthorize(MANAGERS)
    public TicketTypeDto updateTicketType(@PathVariable UUID eventId, @PathVariable UUID ticketTypeId,
                                          @Valid @RequestBody TicketTypeRequest request, Authentication authentication) {
        return eventService.updateTicketType(eventId, ticketTypeId, request, authentication.getName());
    }

    @GetMapping("/events/{eventId}/staff")
    @PreAuthorize(MANAGERS)
    public List<EventStaffDto> staff(@PathVariable UUID eventId, Authentication authentication) {
        return eventService.staff(eventId, authentication.getName());
    }

    @PostMapping("/events/{eventId}/staff")
    @PreAuthorize(MANAGERS)
    public ResponseEntity<EventStaffDto> assignStaff(@PathVariable UUID eventId, @Valid @RequestBody EventStaffRequest request,
                                                     Authentication authentication) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(eventService.assignStaff(eventId, request, authentication.getName()));
    }

    @DeleteMapping("/events/{eventId}/staff/{userId}")
    @PreAuthorize(MANAGERS)
    public ResponseEntity<ApiMessageResponse> removeStaff(@PathVariable UUID eventId, @PathVariable UUID userId,
                                                          Authentication authentication) {
        eventService.removeStaff(eventId, userId, authentication.getName());
        return ResponseEntity.ok(new ApiMessageResponse("Staff member removed"));
    }

    @GetMapping("/events/{eventId}/passes")
    @PreAuthorize(MANAGERS)
    public Page<GatePassDto> passes(@PathVariable UUID eventId, @RequestParam(defaultValue = "0") int page,
                                    @RequestParam(defaultValue = "50") int size, Authentication authentication) {
        return passService.list(eventId, authentication.getName(),
            PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 200)));
    }

    @PostMapping("/events/{eventId}/passes")
    @PreAuthorize(MANAGERS)
    public ResponseEntity<GatePassDto> issuePass(@PathVariable UUID eventId, @Valid @RequestBody GatePassRequest request,
                                                 Authentication authentication) {
        return ResponseEntity.status(HttpStatus.CREATED).body(passService.issue(eventId, request, authentication.getName()));
    }

    @PostMapping("/events/{eventId}/passes/bulk")
    @PreAuthorize(MANAGERS)
    public ResponseEntity<List<GatePassDto>> issuePasses(@PathVariable UUID eventId,
                                                         @Valid @RequestBody GatePassBulkRequest request,
                                                         Authentication authentication) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(passService.issueAll(eventId, request.passes(), authentication.getName()));
    }

    @PostMapping("/events/{eventId}/passes/{passId}/revoke")
    @PreAuthorize(MANAGERS)
    public GatePassDto revokePass(@PathVariable UUID eventId, @PathVariable UUID passId,
                                  @Valid @RequestBody GatePassRevokeRequest request, Authentication authentication) {
        return passService.revoke(eventId, passId, request.reason(), authentication.getName());
    }

    @GetMapping("/events/{eventId}/passes/{passId}/code")
    @PreAuthorize(MANAGERS)
    public GatePassCodeDto passCode(@PathVariable UUID eventId, @PathVariable UUID passId, Authentication authentication) {
        return passService.code(eventId, passId, authentication.getName());
    }

    @PostMapping("/events/{eventId}/gates/{gateId}/scans")
    @PreAuthorize(MANAGERS)
    public TicketScanResultDto scan(@PathVariable UUID eventId, @PathVariable UUID gateId,
                                    @Valid @RequestBody TicketScanRequest request, Authentication authentication) {
        return scanService.scan(eventId, gateId, request.code(), request.deviceId(), authentication.getName());
    }

    @GetMapping("/events/{eventId}/scans")
    @PreAuthorize(MANAGERS)
    public List<TicketScanDto> scans(@PathVariable UUID eventId, @RequestParam(required = false) UUID gateId,
                                     Authentication authentication) {
        return scanService.recent(eventId, gateId, authentication.getName());
    }
}
