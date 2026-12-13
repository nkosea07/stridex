package com.racetracker.service.ticketing;

import com.racetracker.dto.ticketing.GatePassCodeDto;
import com.racetracker.dto.ticketing.GatePassDto;
import com.racetracker.dto.ticketing.GatePassRequest;
import com.racetracker.exception.ApiException;
import com.racetracker.exception.ConflictException;
import com.racetracker.exception.ResourceNotFoundException;
import com.racetracker.model.EventGatePass;
import com.racetracker.model.EventZone;
import com.racetracker.model.TicketScan;
import com.racetracker.model.TicketedEvent;
import com.racetracker.model.User;
import com.racetracker.repository.EventGatePassRepository;
import com.racetracker.repository.EventZoneRepository;
import com.racetracker.repository.TicketedEventRepository;
import com.racetracker.security.TicketingAccessGuard;
import com.racetracker.service.AuditEventService;
import com.racetracker.service.TicketCredentials;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class GatePassService {

    private final TicketedEventRepository eventRepository;
    private final EventGatePassRepository passRepository;
    private final EventZoneRepository zoneRepository;
    private final TicketingAccessGuard accessGuard;
    private final TicketCredentials credentials;
    private final AuditEventService auditEventService;

    public GatePassService(TicketedEventRepository eventRepository, EventGatePassRepository passRepository,
                           EventZoneRepository zoneRepository, TicketingAccessGuard accessGuard,
                           TicketCredentials credentials, AuditEventService auditEventService) {
        this.eventRepository = eventRepository;
        this.passRepository = passRepository;
        this.zoneRepository = zoneRepository;
        this.accessGuard = accessGuard;
        this.credentials = credentials;
        this.auditEventService = auditEventService;
    }

    @Transactional(readOnly = true)
    public Page<GatePassDto> list(UUID eventId, String actorEmail, Pageable pageable) {
        TicketedEvent event = requireEvent(eventId);
        accessGuard.assertCanManage(event, accessGuard.requireActor(actorEmail));
        return passRepository.findByEventIdOrderByCreatedAtDesc(eventId, pageable).map(TicketingDtos::pass);
    }

    @Transactional
    public GatePassDto issue(UUID eventId, GatePassRequest request, String actorEmail) {
        return issueAll(eventId, List.of(request), actorEmail).get(0);
    }

    @Transactional
    public List<GatePassDto> issueAll(UUID eventId, List<GatePassRequest> requests, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        TicketedEvent event = eventRepository.findByIdForUpdate(eventId)
            .orElseThrow(() -> new ResourceNotFoundException("Event not found"));
        accessGuard.assertCanManage(event, actor);
        if (event.getStatus() == TicketedEvent.Status.CANCELLED || event.getStatus() == TicketedEvent.Status.COMPLETED) {
            throw new ConflictException("Passes cannot be issued for a completed or cancelled event", "TICKETED_EVENT_CLOSED");
        }
        long newGuests = requests.stream().filter(request -> "GUEST".equals(request.kind())).count();
        if (newGuests > 0 && event.getComplimentaryPassQuota() != null) {
            long activeGuests = passRepository.countByEventIdAndKindAndStatus(eventId, EventGatePass.Kind.GUEST,
                EventGatePass.Status.ACTIVE);
            if (activeGuests + newGuests > event.getComplimentaryPassQuota()) {
                throw new ConflictException("This would exceed the event's limit of " + event.getComplimentaryPassQuota()
                    + " complimentary passes", "GATE_PASS_GUEST_QUOTA");
            }
        }
        List<GatePassDto> issued = requests.stream().map(request -> {
            OffsetDateTime validFrom = request.validFrom() != null ? request.validFrom() : event.getStartsAt().minusDays(1);
            OffsetDateTime validUntil = request.validUntil() != null ? request.validUntil() : event.getEndsAt().plusDays(1);
            if (!validUntil.isAfter(validFrom)) {
                throw new ApiException("A pass must end after it starts", "GATE_PASS_WINDOW");
            }
            EventGatePass pass = passRepository.save(EventGatePass.builder()
                .event(event)
                .kind(EventGatePass.Kind.valueOf(request.kind()))
                .holderName(request.holderName().trim())
                .organisation(blankToNull(request.organisation()))
                .holderEmail(blankToNull(request.holderEmail()))
                .vehicleRegistration(blankToNull(request.vehicleRegistration()))
                .validFrom(validFrom)
                .validUntil(validUntil)
                .issuedBy(actor)
                .zones(resolveZones(eventId, request.zoneIds()))
                .build());
            return TicketingDtos.pass(pass);
        }).toList();
        auditEventService.recordInCurrentTransaction("GATE_PASSES_ISSUED", actor.getId(), "TICKETED_EVENT",
            eventId.toString(), "SUCCESS", Map.of("count", issued.size(), "guests", newGuests));
        return issued;
    }

    @Transactional
    public GatePassDto revoke(UUID eventId, UUID passId, String reason, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        TicketedEvent event = requireEvent(eventId);
        accessGuard.assertCanManage(event, actor);
        EventGatePass pass = passRepository.findByIdForUpdate(passId)
            .filter(found -> found.getEvent().getId().equals(eventId))
            .orElseThrow(() -> new ResourceNotFoundException("Pass not found"));
        if (pass.getStatus() == EventGatePass.Status.REVOKED) {
            return TicketingDtos.pass(pass);
        }
        pass.setStatus(EventGatePass.Status.REVOKED);
        pass.setCredentialVersion(pass.getCredentialVersion() + 1);
        pass.setRevokedAt(OffsetDateTime.now());
        pass.setRevokedBy(actor);
        pass.setRevocationReason(reason.trim());
        auditEventService.recordInCurrentTransaction("GATE_PASS_REVOKED", actor.getId(), "TICKETED_EVENT",
            eventId.toString(), "SUCCESS", Map.of("passId", passId.toString(), "kind", pass.getKind().name()));
        return TicketingDtos.pass(pass);
    }

    @Transactional
    public GatePassCodeDto code(UUID eventId, UUID passId, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        TicketedEvent event = requireEvent(eventId);
        accessGuard.assertCanManage(event, actor);
        EventGatePass pass = passRepository.findByIdAndEventId(passId, eventId)
            .orElseThrow(() -> new ResourceNotFoundException("Pass not found"));
        if (pass.getStatus() != EventGatePass.Status.ACTIVE) {
            throw new ConflictException("Revoked passes have no code", "GATE_PASS_REVOKED");
        }
        auditEventService.recordInCurrentTransaction("GATE_PASS_CODE_VIEWED", actor.getId(), "TICKETED_EVENT",
            eventId.toString(), "SUCCESS", Map.of("passId", passId.toString()));
        String code = credentials.issue(TicketScan.CredentialKind.PASS, pass.getId(), eventId, pass.getCredentialVersion());
        return new GatePassCodeDto(pass.getId(), code, com.racetracker.service.QrCodes.pngBase64(code, 360));
    }

    private TicketedEvent requireEvent(UUID eventId) {
        return eventRepository.findById(eventId).orElseThrow(() -> new ResourceNotFoundException("Event not found"));
    }

    private Set<EventZone> resolveZones(UUID eventId, List<UUID> zoneIds) {
        if (zoneIds == null || zoneIds.isEmpty()) {
            return new HashSet<>();
        }
        Set<UUID> requested = new HashSet<>(zoneIds);
        List<EventZone> zones = zoneRepository.findByEventIdAndIdIn(eventId, requested);
        if (zones.size() != requested.size()) {
            throw new ApiException("Every zone must belong to this event", "EVENT_ZONE_UNKNOWN");
        }
        return new HashSet<>(zones);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
