package com.racetracker.service.ticketing;

import com.racetracker.config.RaceTrackerProperties;
import com.racetracker.dto.ticketing.TicketScanDto;
import com.racetracker.dto.ticketing.TicketScanResultDto;
import com.racetracker.exception.ResourceNotFoundException;
import com.racetracker.model.EventGate;
import com.racetracker.model.EventGatePass;
import com.racetracker.model.EventZone;
import com.racetracker.model.Ticket;
import com.racetracker.model.TicketScan;
import com.racetracker.model.TicketedEvent;
import com.racetracker.model.User;
import com.racetracker.repository.EventGatePassRepository;
import com.racetracker.repository.EventGateRepository;
import com.racetracker.repository.TicketRepository;
import com.racetracker.repository.TicketScanRepository;
import com.racetracker.repository.TicketedEventRepository;
import com.racetracker.security.TicketingAccessGuard;
import com.racetracker.service.TicketCredentials;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.EnumSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class TicketScanService {

    private static final Set<TicketedEvent.Status> ADMITTING_STATUSES =
        EnumSet.of(TicketedEvent.Status.ON_SALE, TicketedEvent.Status.SALES_CLOSED);

    private final TicketedEventRepository eventRepository;
    private final EventGateRepository gateRepository;
    private final TicketRepository ticketRepository;
    private final EventGatePassRepository passRepository;
    private final TicketScanRepository scanRepository;
    private final TicketingAccessGuard accessGuard;
    private final TicketCredentials credentials;
    private final RaceTrackerProperties properties;

    public TicketScanService(TicketedEventRepository eventRepository, EventGateRepository gateRepository,
                             TicketRepository ticketRepository, EventGatePassRepository passRepository,
                             TicketScanRepository scanRepository, TicketingAccessGuard accessGuard,
                             TicketCredentials credentials, RaceTrackerProperties properties) {
        this.eventRepository = eventRepository;
        this.gateRepository = gateRepository;
        this.ticketRepository = ticketRepository;
        this.passRepository = passRepository;
        this.scanRepository = scanRepository;
        this.accessGuard = accessGuard;
        this.credentials = credentials;
        this.properties = properties;
    }

    @Transactional
    public TicketScanResultDto scan(UUID eventId, UUID gateId, String code, String deviceId, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        TicketedEvent event = eventRepository.findById(eventId)
            .orElseThrow(() -> new ResourceNotFoundException("Event not found"));
        accessGuard.assertCanScan(event, actor);
        EventGate gate = gateRepository.findByIdAndEventId(gateId, eventId)
            .orElseThrow(() -> new ResourceNotFoundException("Gate not found"));
        OffsetDateTime now = OffsetDateTime.now();
        ScanContext context = new ScanContext(event, gate, actor, deviceId, now);

        if (!Boolean.TRUE.equals(gate.getActive()) || !ADMITTING_STATUSES.contains(event.getStatus())) {
            return record(context, null, null, TicketScan.Result.GATE_CLOSED, null, null, null);
        }
        Optional<TicketCredentials.Credential> parsed = credentials.verify(code);
        if (parsed.isEmpty()) {
            return record(context, null, null, TicketScan.Result.INVALID_CODE, null, null, null);
        }
        TicketCredentials.Credential credential = parsed.get();
        if (!credential.eventId().equals(eventId)) {
            return record(context, credential.kind(), credential.id(), TicketScan.Result.WRONG_EVENT, null, null, null);
        }
        return credential.kind() == TicketScan.CredentialKind.TICKET
            ? scanTicket(context, credential)
            : scanPass(context, credential);
    }

    @Transactional(readOnly = true)
    public List<TicketScanDto> recent(UUID eventId, UUID gateId, String actorEmail) {
        TicketedEvent event = eventRepository.findById(eventId)
            .orElseThrow(() -> new ResourceNotFoundException("Event not found"));
        accessGuard.assertCanScan(event, accessGuard.requireActor(actorEmail));
        return scanRepository.findRecent(eventId, gateId, PageRequest.of(0, 100)).stream()
            .map(scan -> new TicketScanDto(scan.getId(), scan.getGate() == null ? null : scan.getGate().getName(),
                scan.getCredentialKind() == null ? null : scan.getCredentialKind().name(), scan.getCredentialId(),
                scan.getResult().name(), scan.getScannedBy() == null ? null
                    : (scan.getScannedBy().getFirstName() + " " + scan.getScannedBy().getLastName()).trim(),
                scan.getScannedAt()))
            .toList();
    }

    private TicketScanResultDto scanTicket(ScanContext context, TicketCredentials.Credential credential) {
        Ticket ticket = ticketRepository.findByIdForUpdate(credential.id())
            .filter(found -> found.getEvent().getId().equals(context.event().getId()))
            .orElse(null);
        if (ticket == null) {
            return record(context, credential.kind(), credential.id(), TicketScan.Result.INVALID_CODE, null, null, null);
        }
        String label = ticket.getTicketType().getName();
        if (ticket.getCredentialVersion() != credential.version()) {
            return record(context, credential.kind(), ticket.getId(), TicketScan.Result.OUTDATED_CODE, ticket.getHolderName(), label, null);
        }
        if (ticket.getStatus() == Ticket.Status.VOID) {
            return record(context, credential.kind(), ticket.getId(), TicketScan.Result.VOID, ticket.getHolderName(), label, null);
        }
        RaceTrackerProperties.Ticketing settings = properties.getTicketing();
        OffsetDateTime opens = context.event().getStartsAt().minusHours(settings.getAdmissionOpensHoursBeforeStart());
        OffsetDateTime closes = context.event().getEndsAt().plusHours(settings.getAdmissionClosesHoursAfterEnd());
        TicketScan.Result windowResult = window(context.now(), opens, closes);
        if (windowResult != null) {
            return record(context, credential.kind(), ticket.getId(), windowResult, ticket.getHolderName(), label, null);
        }
        if (!zoneAllowed(context.gate(), ticket.getTicketType().getZones())) {
            return record(context, credential.kind(), ticket.getId(), TicketScan.Result.WRONG_ZONE, ticket.getHolderName(), label, null);
        }
        if (ticket.getStatus() == Ticket.Status.CHECKED_IN) {
            TicketScanResultDto result = record(context, credential.kind(), ticket.getId(), TicketScan.Result.ALREADY_ADMITTED,
                ticket.getHolderName(), label, null);
            return new TicketScanResultDto(result.result(), false, result.credentialKind(), result.holderName(),
                result.credentialLabel(), null, ticket.getCheckedInAt(),
                ticket.getCheckedInGate() == null ? null : ticket.getCheckedInGate().getName(), result.scannedAt());
        }
        ticket.setStatus(Ticket.Status.CHECKED_IN);
        ticket.setCheckedInAt(context.now());
        ticket.setCheckedInGate(context.gate());
        return record(context, credential.kind(), ticket.getId(), TicketScan.Result.ADMITTED, ticket.getHolderName(), label, null);
    }

    private TicketScanResultDto scanPass(ScanContext context, TicketCredentials.Credential credential) {
        EventGatePass pass = passRepository.findByIdForUpdate(credential.id())
            .filter(found -> found.getEvent().getId().equals(context.event().getId()))
            .orElse(null);
        if (pass == null) {
            return record(context, credential.kind(), credential.id(), TicketScan.Result.INVALID_CODE, null, null, null);
        }
        String label = pass.getKind().name();
        if (pass.getStatus() == EventGatePass.Status.REVOKED) {
            return record(context, credential.kind(), pass.getId(), TicketScan.Result.REVOKED, pass.getHolderName(), label,
                pass.getOrganisation());
        }
        if (pass.getCredentialVersion() != credential.version()) {
            return record(context, credential.kind(), pass.getId(), TicketScan.Result.OUTDATED_CODE, pass.getHolderName(),
                label, pass.getOrganisation());
        }
        TicketScan.Result windowResult = window(context.now(), pass.getValidFrom(), pass.getValidUntil());
        if (windowResult != null) {
            return record(context, credential.kind(), pass.getId(), windowResult, pass.getHolderName(), label, pass.getOrganisation());
        }
        if (!zoneAllowed(context.gate(), pass.getZones())) {
            return record(context, credential.kind(), pass.getId(), TicketScan.Result.WRONG_ZONE, pass.getHolderName(), label,
                pass.getOrganisation());
        }
        return record(context, credential.kind(), pass.getId(), TicketScan.Result.ADMITTED, pass.getHolderName(), label,
            pass.getOrganisation());
    }

    static TicketScan.Result window(OffsetDateTime now, OffsetDateTime opens, OffsetDateTime closes) {
        if (now.isBefore(opens)) {
            return TicketScan.Result.NOT_YET_VALID;
        }
        if (now.isAfter(closes)) {
            return TicketScan.Result.EXPIRED;
        }
        return null;
    }

    static boolean zoneAllowed(EventGate gate, Set<EventZone> credentialZones) {
        if (gate.getZones() == null || gate.getZones().isEmpty()) {
            return true;
        }
        Set<UUID> gateZones = gate.getZones().stream().map(EventZone::getId).collect(Collectors.toSet());
        return credentialZones != null && credentialZones.stream().map(EventZone::getId).anyMatch(gateZones::contains);
    }

    private TicketScanResultDto record(ScanContext context, TicketScan.CredentialKind kind, UUID credentialId,
                                       TicketScan.Result result, String holderName, String label, String organisation) {
        TicketScan scan = scanRepository.save(TicketScan.builder()
            .event(context.event())
            .gate(context.gate())
            .credentialKind(kind)
            .credentialId(credentialId)
            .result(result)
            .scannedBy(context.actor())
            .deviceId(context.deviceId() == null || context.deviceId().isBlank() ? null : context.deviceId().trim())
            .build());
        return new TicketScanResultDto(result.name(), result == TicketScan.Result.ADMITTED,
            kind == null ? null : kind.name(), holderName, label, organisation, null, null,
            scan.getScannedAt() == null ? context.now() : scan.getScannedAt());
    }

    private record ScanContext(TicketedEvent event, EventGate gate, User actor, String deviceId, OffsetDateTime now) {
    }
}
