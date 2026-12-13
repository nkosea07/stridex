package com.racetracker.service.impl;

import com.racetracker.mapper.RegistrationFieldMappings;
import com.opencsv.CSVReader;
import com.racetracker.dto.participant.*;
import com.racetracker.exception.ApiException;
import com.racetracker.exception.ConflictException;
import com.racetracker.exception.ResourceNotFoundException;
import com.racetracker.exception.ServiceUnavailableException;
import com.racetracker.exception.UnauthorizedException;
import com.racetracker.mapper.ImportJobMapper;
import com.racetracker.mapper.ParticipantMapper;
import com.racetracker.model.*;
import com.racetracker.repository.*;
import com.racetracker.security.CapabilityAuthorizationService;
import com.racetracker.security.RaceAccessGuard;
import com.racetracker.service.ParticipantService;
import com.racetracker.service.ParticipantCredentialService;
import com.racetracker.service.RegistrationEmailService;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.springframework.scheduling.annotation.Async;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.StringWriter;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.*;
import java.util.stream.Stream;

@Service
public class ParticipantServiceImpl implements ParticipantService {

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(ParticipantServiceImpl.class);

    private static final int MAX_PARTICIPANT_EXPORT_ROWS = 10_000;

    private static final String WITHDRAWN_BY_ATHLETE = "Withdrawn by the athlete";
    private static final int CHECK_IN_QR_SIZE = 320;

    private static final EnumSet<Participant.ParticipantStatus> CANCELLABLE_STATUSES = EnumSet.of(
        Participant.ParticipantStatus.REGISTERED,
        Participant.ParticipantStatus.CONFIRMED,
        Participant.ParticipantStatus.PENDING_REVIEW,
        Participant.ParticipantStatus.WAITLISTED
    );

    private static final EnumSet<Race.RaceStatus> RACE_STATUSES_BLOCKING_CANCELLATION = EnumSet.of(
        Race.RaceStatus.IN_PROGRESS,
        Race.RaceStatus.COMPLETED,
        Race.RaceStatus.CANCELLED
    );

    private static final java.util.Set<Participant.ParticipantStatus> OCCUPYING_STATUSES =
        RegistrationCapacity.OCCUPYING_STATUSES;

    private final ParticipantRepository participantRepository;
    private final RaceRepository raceRepository;
    private final RaceCategoryRepository raceCategoryRepository;
    private final UserRepository userRepository;
    private final ImportJobRepository importJobRepository;
    private final ParticipantMapper participantMapper;
    private final ImportJobMapper importJobMapper;
    private final com.racetracker.config.RaceTrackerProperties raceTrackerProperties;
    private final ParticipantCredentialService participantCredentialService;
    private final TeamRepository teamRepository;
    private final RaceRegistrationFieldRepository registrationFieldRepository;
    private final ParticipantRegistrationAnswerRepository registrationAnswerRepository;
    private final RegistrationEmailService registrationEmailService;
    private final com.racetracker.service.NotificationService notificationService;
    private final ParticipantImportProcessor importProcessor;
    private final ImportSourceStore importSourceStore;
    private final CapabilityAuthorizationService capabilityAuthorizationService;
    private final RaceAccessGuard raceAccessGuard;
    private final ParticipantIdentityService participantIdentityService;

    private final com.racetracker.service.ParticipantChangeControl participantChangeControl;
    private final RegistrationCapacity registrationCapacity;

    public ParticipantServiceImpl(
        ParticipantRepository participantRepository,
        RaceRepository raceRepository,
        RaceCategoryRepository raceCategoryRepository,
        UserRepository userRepository,
        ImportJobRepository importJobRepository,
        ParticipantMapper participantMapper,
        ImportJobMapper importJobMapper,
        com.racetracker.config.RaceTrackerProperties raceTrackerProperties,
        ParticipantCredentialService participantCredentialService,
        TeamRepository teamRepository,
        RaceRegistrationFieldRepository registrationFieldRepository,
        ParticipantRegistrationAnswerRepository registrationAnswerRepository,
        RegistrationEmailService registrationEmailService,
        com.racetracker.service.NotificationService notificationService,
        ParticipantImportProcessor importProcessor,
        CapabilityAuthorizationService capabilityAuthorizationService,
        RaceAccessGuard raceAccessGuard,
        ParticipantIdentityService participantIdentityService,
        ImportSourceStore importSourceStore,
        com.racetracker.service.ParticipantChangeControl participantChangeControl,
        RegistrationCapacity registrationCapacity
    ) {
        this.participantRepository = participantRepository;
        this.raceRepository = raceRepository;
        this.raceCategoryRepository = raceCategoryRepository;
        this.userRepository = userRepository;
        this.importJobRepository = importJobRepository;
        this.participantMapper = participantMapper;
        this.importJobMapper = importJobMapper;
        this.raceTrackerProperties = raceTrackerProperties;
        this.participantCredentialService = participantCredentialService;
        this.teamRepository = teamRepository;
        this.registrationFieldRepository = registrationFieldRepository;
        this.registrationAnswerRepository = registrationAnswerRepository;
        this.registrationEmailService = registrationEmailService;
        this.notificationService = notificationService;
        this.importProcessor = importProcessor;
        this.capabilityAuthorizationService = capabilityAuthorizationService;
        this.raceAccessGuard = raceAccessGuard;
        this.participantIdentityService = participantIdentityService;
        this.importSourceStore = importSourceStore;
        this.participantChangeControl = participantChangeControl;
        this.registrationCapacity = registrationCapacity;
    }

    @Override
    @Transactional(readOnly = true)
    public List<ParticipantDto> listByRace(UUID raceId) {
        raceAccessGuard.assertCanReadStaff(raceId);
        verifyRaceExists(raceId);
        return participantRepository.findByRaceIdOrderByRegisteredAtDesc(raceId)
            .stream()
            .map(this::toStaffAwareDto)
            .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<ParticipantDto> listByRace(UUID raceId, Participant.ParticipantStatus status) {
        if (status == null) {
            return listByRace(raceId);
        }
        raceAccessGuard.assertCanReadStaff(raceId);
        verifyRaceExists(raceId);
        return participantRepository.findByRaceIdAndStatusOrderByRegisteredAtAsc(raceId, status)
            .stream()
            .map(this::toStaffAwareDto)
            .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public ParticipantDto getByRaceAndId(UUID raceId, UUID participantId) {
        raceAccessGuard.assertCanReadStaff(raceId);
        Participant participant = getParticipant(raceId, participantId);
        ParticipantDto dto = participantMapper.toDto(participant);
        dto.setAnswers(loadAnswers(participantId));
        return redactSensitiveStaffFields(dto);
    }

    @Override
    @Transactional
    public ParticipantDto create(UUID raceId, ParticipantCreateRequest request) {
        raceAccessGuard.assertCanManage(raceId);
        Race race = getRace(raceId);
        Participant participant = new Participant();
        participant.setRace(race);
        assertIdentifiersAvailable(raceId, null, request.getBibNumber(), request.getRfidTag());
        applyCreateFields(participant, request);

        if (participant.getStatus() == null) {
            participant.setStatus(Participant.ParticipantStatus.REGISTERED);
        }
        if (participant.getRegisteredAt() == null) {
            participant.setRegisteredAt(OffsetDateTime.now());
        }
        if (participant.getPaymentStatus() != Participant.PaymentStatus.PAID) {
            participant.setPaymentStatus(defaultPaymentStatus(participant, race));
        }
        participantIdentityService.assign(participant);

        Participant saved = participantRepository.save(participant);
        participantCredentialService.syncParticipantCredentials(saved, request.getRfidTag(), request.getCredentials());
        return toStaffAwareDto(saved);
    }

    @Override
    @Transactional
    public ParticipantDto update(UUID raceId, UUID participantId, ParticipantUpdateRequest request) {
        raceAccessGuard.assertCanManage(raceId);
        assertIdentifiersAvailable(raceId, participantId, request.getBibNumber(), request.getRfidTag());
        Participant participant = getParticipant(raceId, participantId);
        com.racetracker.service.ParticipantChangeControl.Snapshot before = participantChangeControl.snapshot(participant);
        applyUpdateFields(participant, request);
        participantChangeControl.verifyAndRecord(before, participant, request.getStatusReason());

        Participant saved = participantRepository.save(participant);
        participantCredentialService.syncParticipantCredentials(saved, request.getRfidTag(), request.getCredentials());
        return toStaffAwareDto(saved);
    }

    @Override
    @Transactional
    public void delete(UUID raceId, UUID participantId) {
        raceAccessGuard.assertCanManage(raceId);
        Participant participant = getParticipant(raceId, participantId);
        participantChangeControl.verifyDeletable(participant);
        participantChangeControl.recordDeletion(participant);
        registrationAnswerRepository.deleteByParticipantId(participantId);
        participantRepository.delete(participant);
    }

    @Override
    @Transactional
    public ParticipantDto checkIn(UUID raceId, UUID participantId) {
        raceAccessGuard.assertCanPerformOperationalAction(raceId);
        Participant participant = participantRepository.findByRaceIdAndIdForUpdate(raceId, participantId)
            .orElseThrow(() -> new ResourceNotFoundException("Participant not found"));
        if (participant.getCheckedInAt() != null) {
            return toStaffAwareDto(participant);
        }
        if (participant.getStatus() != Participant.ParticipantStatus.REGISTERED
            && participant.getStatus() != Participant.ParticipantStatus.CONFIRMED) {
            throw new ConflictException("Participant is not eligible for check-in", "CHECK_IN_NOT_ELIGIBLE");
        }
        if (com.racetracker.service.RegistrationFees.owes(participant, participant.getRace())) {
            throw new ConflictException("The entry fee has not been paid or waived", "CHECK_IN_PAYMENT_REQUIRED");
        }
        participant.setCheckedInAt(OffsetDateTime.now());
        participant.setStatus(Participant.ParticipantStatus.CHECKED_IN);
        Participant saved = participantRepository.save(participant);
        notifyParticipant(saved, com.racetracker.model.Notification.NotificationType.RACE_UPDATE,
            "registration.checked_in", raceName(saved));
        return toStaffAwareDto(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public List<com.racetracker.dto.participant.StaffParticipantSearchResultDto> searchForStaff(UUID raceId, String query) {
        raceAccessGuard.assertCanReadStaff(raceId);
        String term = query == null ? "" : query.replaceAll("[%_\\\\]", "").trim();
        if (term.isEmpty() || term.length() > 50) {
            throw new ApiException("Enter a bib number or a name of up to 50 characters", "PARTICIPANT_SEARCH_INVALID");
        }
        return participantRepository.searchForStaff(raceId, term, org.springframework.data.domain.PageRequest.of(0, STAFF_SEARCH_LIMIT))
            .stream()
            .map(participant -> new com.racetracker.dto.participant.StaffParticipantSearchResultDto(
                participant.getId(),
                participant.getBibNumber(),
                participant.getFirstName(),
                participant.getLastName(),
                participant.getCategory() != null ? participant.getCategory().getName() : null,
                participant.getWave() != null ? participant.getWave().getName() : null,
                participant.getStatus() != null ? participant.getStatus().name() : null,
                participant.getCheckedInAt()))
            .toList();
    }

    private static final int STAFF_SEARCH_LIMIT = 20;

    @Override
    @Transactional
    public ParticipantDto checkInByQr(UUID raceId, String code) {
        if (code == null || code.isBlank()) {
            throw new ApiException("A check-in QR code is required", "QR_CHECK_IN_CODE_REQUIRED");
        }
        String normalized = code.trim();
        if (normalized.startsWith(com.racetracker.service.CheckInQr.PREFIX)) {
            normalized = normalized.substring(com.racetracker.service.CheckInQr.PREFIX.length());
        }
        UUID participantId;
        try {
            participantId = UUID.fromString(normalized);
        } catch (IllegalArgumentException ex) {
            throw new ApiException("Invalid check-in QR code", "QR_CHECK_IN_CODE_INVALID");
        }
        return checkIn(raceId, participantId);
    }

    @Override
    @Transactional(readOnly = true)
    public com.racetracker.dto.participant.ImportPreviewDto previewImport(UUID raceId, MultipartFile file) {
        raceAccessGuard.assertCanManage(raceId);
        if (file == null || file.isEmpty()) {
            throw new ApiException("An import file is required", "IMPORT_FILE_REQUIRED");
        }
        String fileName = sanitizedImportFileName(file.getOriginalFilename());
        importExtension(fileName);
        try {
            return importProcessor.preview(file.getInputStream(), fileName, raceId);
        } catch (IOException ex) {
            throw new ApiException("Could not read import file");
        }
    }

    @Override
    @Transactional
    public ImportJobDto importCsv(UUID raceId, MultipartFile file) {
        raceAccessGuard.assertCanManage(raceId);
        Race race = getRace(raceId);
        User user = resolveCurrentUser();

        if (file == null || file.isEmpty()) {
            throw new ApiException("An import file is required", "IMPORT_FILE_REQUIRED");
        }
        String originalFilename = sanitizedImportFileName(file.getOriginalFilename());
        importExtension(originalFilename);
        byte[] content;
        try {
            content = file.getBytes();
        } catch (IOException e) {
            log.warn("Failed to read participant import upload; raceId={}, errorType={}", raceId, e.getClass().getSimpleName());
            throw new ApiException("The import file could not be read", "IMPORT_FILE_UNREADABLE");
        }

        ImportJob job = importJobRepository.save(ImportJob.builder()
            .race(race)
            .createdBy(user)
            .fileName(originalFilename)
            .status(ImportJob.JobStatus.PENDING)
            .build());
        importSourceStore.save(job.getId(), content);

        UUID jobId = job.getId();
        if (org.springframework.transaction.support.TransactionSynchronizationManager.isSynchronizationActive()) {
            org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
                new org.springframework.transaction.support.TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        importProcessor.process(jobId);
                    }
                });
        } else {
            importProcessor.process(jobId);
        }

        return importJobMapper.toDto(job);
    }

    private static final java.util.Set<String> IMPORT_EXTENSIONS = java.util.Set.of(".csv", ".xlsx", ".xls");

    private String sanitizedImportFileName(String original) {
        String name = original == null ? "" : original.replace('\\', '/');
        name = name.substring(name.lastIndexOf('/') + 1).replaceAll("[\\p{Cntrl}]", "").trim();
        if (name.isEmpty()) {
            name = "import.csv";
        }
        return name.length() > 255 ? name.substring(name.length() - 255) : name;
    }

    private String importExtension(String fileName) {
        int dot = fileName.lastIndexOf('.');
        String extension = dot < 0 ? "" : fileName.substring(dot).toLowerCase(java.util.Locale.ROOT);
        if (!IMPORT_EXTENSIONS.contains(extension)) {
            throw new ApiException("Import files must be .csv, .xlsx, or .xls", "IMPORT_FILE_TYPE_UNSUPPORTED");
        }
        return extension;
    }

    @Override
    @Transactional(readOnly = true)
    public ImportJobDto getImportJob(UUID raceId, UUID jobId) {
        raceAccessGuard.assertCanReadStaff(raceId);
        ImportJob job = importJobRepository.findByRaceIdAndId(raceId, jobId)
            .orElseThrow(() -> new ResourceNotFoundException("Import job not found"));
        return importJobMapper.toDto(job);
    }

    @Override
    @Transactional(readOnly = true)
    public List<ImportJobDto> listImportJobs(UUID raceId) {
        raceAccessGuard.assertCanReadStaff(raceId);
        verifyRaceExists(raceId);
        return importJobRepository.findByRaceIdOrderByCreatedAtDesc(raceId)
            .stream()
            .map(importJobMapper::toDto)
            .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public com.racetracker.service.ExportedFile export(UUID raceId, String format) {
        raceAccessGuard.assertCanManage(raceId);
        String normalized = format == null ? "csv" : format.trim().toLowerCase(Locale.ROOT);
        if (!normalized.equals("csv") && !normalized.equals("xlsx")) {
            throw new ApiException("Unsupported export format: " + format);
        }
        List<ParticipantExportRow> participants = participantsForExport(raceId);
        try {
            if (normalized.equals("csv")) {
                return new com.racetracker.service.ExportedFile(
                    writeLegacyCsv(participants).getBytes(StandardCharsets.UTF_8), "text/csv",
                    "participants-" + raceId + ".csv");
            }
            Iterable<String[]> rows = () -> Stream.concat(
                Stream.<String[]>of(new String[]{"id", "firstName", "lastName", "email", "phone", "bibNumber",
                    "status", "gender", "nationality", "registeredAt"}),
                participants.stream().map(this::toExportRow)).iterator();
            return new com.racetracker.service.ExportedFile(TabularExportWriter.xlsx("Participants", rows),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "participants-" + raceId + ".xlsx");
        } catch (RuntimeException ex) {
            throw new ServiceUnavailableException("Participant export generation failed", "EXPORT_GENERATION_FAILED", ex);
        }
    }

    private String[] toExportRow(ParticipantExportRow participant) {
        return new String[]{
            participant.id() == null ? null : participant.id().toString(), participant.firstName(),
            participant.lastName(), participant.email(), participant.phone(), participant.bibNumber(),
            participant.status() == null ? null : participant.status().name(),
            participant.gender() == null ? null : participant.gender().name(), participant.nationality(),
            participant.registeredAt() == null ? null : participant.registeredAt().toString()
        };
    }

    @Override
    @Transactional(readOnly = true)
    public String exportCsv(UUID raceId) {
        raceAccessGuard.assertCanManage(raceId);
        List<ParticipantExportRow> participants = participantsForExport(raceId);
        try {
            return writeLegacyCsv(participants);
        } catch (RuntimeException ex) {
            throw new ServiceUnavailableException("Participant export generation failed", "EXPORT_GENERATION_FAILED", ex);
        }
    }

    private List<ParticipantExportRow> participantsForExport(UUID raceId) {
        if (participantRepository.countByRaceId(raceId) > MAX_PARTICIPANT_EXPORT_ROWS) {
            throw new ApiException("Participant export exceeds pilot limit", "EXPORT_TOO_LARGE");
        }
        List<ParticipantExportRow> participants = participantRepository.findExportRowsByRaceId(
            raceId, PageRequest.of(0, MAX_PARTICIPANT_EXPORT_ROWS + 1));
        if (participants.size() > MAX_PARTICIPANT_EXPORT_ROWS) {
            throw new ApiException("Participant export exceeds pilot limit", "EXPORT_TOO_LARGE");
        }
        return participants;
    }

    private String writeLegacyCsv(List<ParticipantExportRow> participants) {
        StringWriter out = new StringWriter();
        out.append("id,firstName,lastName,email,phone,bibNumber,status,gender,nationality,registeredAt\n");

        for (ParticipantExportRow p : participants) {
            out.append(csv(p.id())).append(',')
                .append(csv(p.firstName())).append(',')
                .append(csv(p.lastName())).append(',')
                .append(csv(p.email())).append(',')
                .append(csv(p.phone())).append(',')
                .append(csv(p.bibNumber())).append(',')
                .append(csv(p.status() != null ? p.status().name() : null)).append(',')
                .append(csv(p.gender() != null ? p.gender().name() : null)).append(',')
                .append(csv(p.nationality())).append(',')
                .append(csv(p.registeredAt()))
                .append('\n');
        }

        return out.toString();
    }

    @Override
    @Transactional
    public RegistrationDto registerForRace(UUID raceId, RaceRegistrationRequest request) {
        capabilityAuthorizationService.require(com.racetracker.model.UserCapabilityType.ATHLETE);
        Race race = raceRepository.findByIdForUpdate(raceId)
            .orElseThrow(() -> new ResourceNotFoundException("Race not found"));
        User user = resolveCurrentUser();

        Participant previous = participantRepository.findByRaceIdAndUserId(raceId, user.getId()).orElse(null);
        if (previous != null && previous.getStatus() != Participant.ParticipantStatus.WITHDRAWN) {
            throw new ConflictException("You are already registered for this race");
        }

        validateRegistrationOpen(race);

        RaceCategory category = resolveCategory(raceId, request.getCategoryId());
        assertCategoryEligible(category, race, request.getGender(), request.getDateOfBirth());

        if (Boolean.TRUE.equals(race.getRequireWaiver())
            && !Boolean.TRUE.equals(request.getWaiverAccepted())) {
            throw new ApiException("You must accept the race waiver before registering");
        }

        Map<UUID, String> answers = validateAnswers(raceId, request.getAnswers());

        boolean raceFull = isRaceFull(race);
        boolean categoryFull = isCategoryFull(raceId, category);
        Participant.ParticipantStatus status;
        Integer waitlistPosition = null;
        if (raceFull || categoryFull) {
            if (!Boolean.TRUE.equals(race.getWaitlistEnabled())) {
                throw raceFull
                    ? new ConflictException("This race is full")
                    : new ConflictException("This category is full", "CATEGORY_FULL");
            }
            status = Participant.ParticipantStatus.WAITLISTED;
            waitlistPosition = nextWaitlistPosition(raceId);
        } else if (Boolean.TRUE.equals(race.getRequireApproval())) {
            status = Participant.ParticipantStatus.PENDING_REVIEW;
        } else {
            status = Participant.ParticipantStatus.REGISTERED;
        }

        Participant participant = previous != null ? previous : new Participant();
        if (previous != null) {
            clearPreviousEntry(previous);
        }
        participant.setRace(race);
        participant.setCategory(category);
        participant.setUser(user);
        participant.setGender(request.getGender());
        participant.setDateOfBirth(request.getDateOfBirth());
        participant.setFirstName(user.getFirstName());
        participant.setLastName(user.getLastName());
        participant.setEmail(user.getEmail());
        participant.setPhone(user.getPhone());
        participant.setStatus(status);
        participant.setRegistrationSource("PUBLIC_PORTAL");
        participant.setRegisteredAt(OffsetDateTime.now());
        if (Boolean.TRUE.equals(request.getMediaPublicationConsent())) {
            participant.setMediaPublicationConsentAt(OffsetDateTime.now());
            participant.setMediaPublicationConsentVersion(
                com.racetracker.service.MediaConsentService.CURRENT_MEDIA_PUBLICATION_CONSENT_VERSION);
        } else {
            participant.setMediaPublicationConsentAt(null);
            participant.setMediaPublicationConsentVersion(null);
        }
        participant.setBloodType(request.getBloodType());
        participant.setMedicalConditions(request.getMedicalConditions());
        participant.setAllergies(request.getAllergies());
        participant.setEmergencyContactName(request.getEmergencyContact().getName());
        participant.setEmergencyContactPhone(request.getEmergencyContact().getPhone());
        participant.setEmergencyContactRelation(request.getEmergencyContact().getRelationship());
        participant.setIsTrackingEnabled(true);
        participant.setShirtSize(request.getShirtSize());
        participant.setWaitlistPosition(waitlistPosition);
        participant.setClubName(request.getClubName() != null && !request.getClubName().isBlank()
            ? request.getClubName().trim() : null);
        if (Boolean.TRUE.equals(race.getRequireWaiver())) {
            participant.setWaiverAcceptedAt(OffsetDateTime.now());
            participant.setWaiverVersion(race.getWaiverVersion());
        }
        participant.setTeam(resolveRegistrationTeam(race, user, request));
        if (participant.getPaymentStatus() != Participant.PaymentStatus.PAID) {
            participant.setPaymentStatus(defaultPaymentStatus(participant, race));
        }
        participantIdentityService.assign(participant);

        Participant saved = participantRepository.save(participant);
        if (previous != null) {
            registrationAnswerRepository.deleteByParticipantId(saved.getId());
        }
        saveAnswers(saved, answers);

        RegistrationDto dto = toRegistrationDto(saved);
        sendRegistrationEmailAfterCommit(saved);
        return dto;
    }

    @Override
    @Transactional(readOnly = true)
    public List<RegistrationDto> getMyRegistrations() {
        capabilityAuthorizationService.require(com.racetracker.model.UserCapabilityType.ATHLETE);
        User user = resolveCurrentUser();
        return participantRepository.findByUserIdOrderByRegisteredAtDesc(user.getId())
            .stream()
            .map(this::toRegistrationDto)
            .toList();
    }

    @Override
    @Transactional
    public void cancelRegistration(UUID registrationId) {
        capabilityAuthorizationService.require(com.racetracker.model.UserCapabilityType.ATHLETE);
        User user = resolveCurrentUser();
        Participant participant = participantRepository.findByIdForUpdate(registrationId)
            .orElseThrow(() -> new ResourceNotFoundException("Registration not found"));

        if (participant.getUser() == null || !user.getId().equals(participant.getUser().getId())) {
            throw new ResourceNotFoundException("Registration not found");
        }

        Race race = participant.getRace();
        if (!CANCELLABLE_STATUSES.contains(participant.getStatus())
            || race == null || RACE_STATUSES_BLOCKING_CANCELLATION.contains(race.getStatus())) {
            throw new ConflictException("Registration can no longer be cancelled", "REGISTRATION_NOT_CANCELLABLE");
        }

        Participant.ParticipantStatus previousStatus = participant.getStatus();
        com.racetracker.service.ParticipantChangeControl.Snapshot before = participantChangeControl.snapshot(participant);
        participant.setStatus(Participant.ParticipantStatus.WITHDRAWN);
        participant.setStatusReason(WITHDRAWN_BY_ATHLETE);
        participant.setWaitlistPosition(null);
        participant.setBibNumber(null);
        participantChangeControl.verifyAndRecord(before, participant, WITHDRAWN_BY_ATHLETE);
        participantRepository.save(participant);

        if (OCCUPYING_STATUSES.contains(previousStatus)) {
            registrationCapacity.fillFreedPlaces(race.getId());
        }
        if (participant.getPaymentStatus() == Participant.PaymentStatus.PAID) {
            notifyOrganizersAfterCommit(race, participant, "registration.withdrawn_paid",
                raceName(participant), participantName(participant));
        }
    }

    @Override
    @Transactional(readOnly = true)
    public com.racetracker.dto.participant.CheckInQrDto getMyCheckInQr(UUID participantId) {
        capabilityAuthorizationService.require(com.racetracker.model.UserCapabilityType.ATHLETE);
        User user = resolveCurrentUser();
        Participant participant = participantRepository.findById(participantId)
            .filter(found -> found.getUser() != null && user.getId().equals(found.getUser().getId()))
            .orElseThrow(() -> new ResourceNotFoundException("Registration not found"));
        if (!com.racetracker.service.CheckInQr.available(participant)) {
            throw new ConflictException("Check-in is not available for this registration", "CHECK_IN_QR_UNAVAILABLE");
        }
        return new com.racetracker.dto.participant.CheckInQrDto(participantId,
            com.racetracker.service.CheckInQr.content(participantId),
            java.util.Base64.getEncoder().encodeToString(com.racetracker.service.CheckInQr.png(participantId, CHECK_IN_QR_SIZE)));
    }

    private void clearPreviousEntry(Participant previous) {
        previous.setStatusReason(null);
        previous.setCheckedInAt(null);
        previous.setApprovedAt(null);
        previous.setApprovedBy(null);
        previous.setRejectionReason(null);
        previous.setWaitlistPosition(null);
    }

    private void assertCategoryEligible(RaceCategory category, Race race, Participant.Gender gender, java.time.LocalDate dateOfBirth) {
        String required = category.getGender() == null ? "ANY" : category.getGender().trim().toUpperCase(Locale.ROOT);
        if ((required.equals("MALE") || required.equals("FEMALE")) && (gender == null || !gender.name().equals(required))) {
            throw new ApiException("This category is not open to the gender you selected", "CATEGORY_GENDER_INELIGIBLE");
        }
        if (category.getMinAge() == null && category.getMaxAge() == null) {
            return;
        }
        if (dateOfBirth == null) {
            throw new ApiException("A date of birth is required for this category", "CATEGORY_AGE_INELIGIBLE");
        }
        java.time.LocalDate on = race.getRaceDate() != null ? race.getRaceDate() : java.time.LocalDate.now();
        int age = java.time.Period.between(dateOfBirth, on).getYears();
        if ((category.getMinAge() != null && age < category.getMinAge())
            || (category.getMaxAge() != null && age > category.getMaxAge())) {
            throw new ApiException("Your age on race day is outside this category's age range", "CATEGORY_AGE_INELIGIBLE");
        }
    }

    private boolean isCategoryFull(UUID raceId, RaceCategory category) {
        return registrationCapacity.isCategoryFull(raceId, category);
    }

    private void notifyOrganizersAfterCommit(Race race, Participant participant, String templateCode, Object... args) {
        java.util.Set<UUID> organizers = new java.util.LinkedHashSet<>();
        if (race.getCreatedBy() != null) {
            organizers.add(race.getCreatedBy().getId());
        }
        if (race.getAdmins() != null) {
            race.getAdmins().forEach(admin -> organizers.add(admin.getId()));
        }
        Map<String, String> data = notificationData(participant, "REGISTRATION");
        runAfterCommit(() -> organizers.forEach(organizerId -> {
            try {
                notificationService.notifyLocalized(organizerId, com.racetracker.model.Notification.NotificationType.RACE_UPDATE,
                    templateCode, args, data);
            } catch (RuntimeException ex) {
                // Notification delivery must never break registration flows.
            }
        }));
    }

    private void runAfterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    private String participantName(Participant participant) {
        return java.util.stream.Stream.of(participant.getFirstName(), participant.getLastName())
            .filter(part -> part != null && !part.isBlank())
            .collect(java.util.stream.Collectors.joining(" "));
    }

    @Override
    @Transactional
    public ParticipantDto reviewRegistration(UUID raceId, UUID participantId,
                                             RegistrationApprovalRequest request, String actorEmail) {
        raceAccessGuard.assertCanManage(raceId);
        if (!raceRepository.existsById(raceId)) {
            throw new ResourceNotFoundException("Race not found");
        }
        raceRepository.findByIdForUpdate(raceId)
            .orElseThrow(() -> new ResourceNotFoundException("Race not found"));
        Participant participant = participantRepository.findByRaceIdAndIdForUpdate(raceId, participantId)
            .orElseThrow(() -> new ResourceNotFoundException("Participant not found"));
        Race race = participant.getRace();
        ensureReviewable(participant);
        UUID actorId = resolveUserId(actorEmail);
        String decision = request.getDecision() == null ? "" : request.getDecision().trim().toUpperCase(Locale.ROOT);
        boolean heldPlace = OCCUPYING_STATUSES.contains(participant.getStatus());

        switch (decision) {
            case "APPROVE", "APPROVED", "CONFIRM", "CONFIRMED" -> {
                boolean alreadyOccupying = OCCUPYING_STATUSES.contains(participant.getStatus());
                if (!alreadyOccupying && isRaceFull(race) && !Boolean.TRUE.equals(request.getForce())) {
                    throw new ConflictException("Race is full; waitlist or increase capacity before approving");
                }
                if (!alreadyOccupying && isCategoryFull(raceId, participant.getCategory()) && !Boolean.TRUE.equals(request.getForce())) {
                    throw new ConflictException("Category is full; waitlist or increase its capacity before approving",
                        "CATEGORY_FULL");
                }
                if (requiresPayment(participant, race)
                    && !Boolean.TRUE.equals(request.getForce())
                    && participant.getPaymentStatus() != Participant.PaymentStatus.PAID
                    && participant.getPaymentStatus() != Participant.PaymentStatus.WAIVED) {
                    throw new ApiException("Payment must be verified before approval");
                }
                participant.setStatus(Participant.ParticipantStatus.CONFIRMED);
                participant.setApprovedAt(OffsetDateTime.now());
                participant.setApprovedBy(actorId);
                participant.setRejectionReason(null);
                participant.setWaitlistPosition(null);
                participantIdentityService.assign(participant);
            }
            case "REJECT", "REJECTED" -> {
                participant.setStatus(Participant.ParticipantStatus.REJECTED);
                participant.setApprovedBy(actorId);
                participant.setApprovedAt(null);
                participant.setRejectionReason(request.getReason());
                participant.setWaitlistPosition(null);
                participant.setBibNumber(null);
            }
            case "WAITLIST", "WAITLISTED" -> {
                boolean alreadyWaitlisted = participant.getStatus() == Participant.ParticipantStatus.WAITLISTED
                    && participant.getWaitlistPosition() != null;
                participant.setStatus(Participant.ParticipantStatus.WAITLISTED);
                participant.setApprovedBy(actorId);
                participant.setApprovedAt(null);
                if (!alreadyWaitlisted) {
                    participant.setWaitlistPosition(nextWaitlistPosition(raceId));
                }
                participant.setBibNumber(null);
            }
            default -> throw new ApiException("Unknown registration decision: " + request.getDecision());
        }

        Participant saved = participantRepository.save(participant);
        if (heldPlace && !OCCUPYING_STATUSES.contains(saved.getStatus())) {
            registrationCapacity.fillFreedPlaces(raceId);
        }
        sendReviewEmailAfterCommit(saved);
        return participantMapper.toDto(saved);
    }

    @Override
    @Transactional
    public ParticipantDto verifyPayment(UUID raceId, UUID participantId,
                                        PaymentVerifyRequest request, String actorEmail) {
        raceAccessGuard.assertCanManage(raceId);
        Participant participant = participantRepository.findByRaceIdAndIdForUpdate(raceId, participantId)
            .orElseThrow(() -> new ResourceNotFoundException("Participant not found"));
        if (participant.getPaymentStatus() == Participant.PaymentStatus.REFUNDED) {
            throw new ConflictException("Refunded registration payment cannot be manually changed", "REFUND_STATE_CONFLICT");
        }
        Participant.PaymentStatus status;
        try {
            status = Participant.PaymentStatus.valueOf(request.getStatus().trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            throw new ApiException("Invalid payment status: " + request.getStatus());
        }

        participant.setPaymentStatus(status);
        participant.setPaymentReference(request.getReference());
        if (request.getAmount() != null) {
            participant.setPaymentAmount(request.getAmount());
        }
        participant.setPaymentVerifiedBy(resolveUserId(actorEmail));
        participant.setPaymentVerifiedAt(OffsetDateTime.now());

        Participant saved = participantRepository.save(participant);
        return participantMapper.toDto(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public List<RaceRegistrationFieldDto> listRegistrationFields(UUID raceId, boolean activeOnly) {
        if (!activeOnly) {
            raceAccessGuard.assertCanReadStaff(raceId);
        }
        Race race = raceRepository.findById(raceId)
            .orElseThrow(() -> new ResourceNotFoundException("Race not found"));
        if (activeOnly && race.getStatus() == Race.RaceStatus.DRAFT) {
            throw new ResourceNotFoundException("Race not found");
        }
        List<RaceRegistrationField> fields = activeOnly
            ? registrationFieldRepository.findByRaceIdAndActiveTrueOrderByDisplayOrderAsc(raceId)
            : registrationFieldRepository.findByRaceIdOrderByDisplayOrderAsc(raceId);
        return fields.stream().map(RegistrationFieldMappings::toDto).toList();
    }

    @Override
    @Transactional
    public RaceRegistrationFieldDto createRegistrationField(UUID raceId, RegistrationFieldRequest request) {
        raceAccessGuard.assertCanManage(raceId);
        Race race = getRace(raceId);
        String fieldKey = deriveFieldKey(request.getFieldKey(), request.getLabel());
        registrationFieldRepository.findByRaceIdAndFieldKey(raceId, fieldKey).ifPresent(existing -> {
            throw new ConflictException("A registration field with key '" + fieldKey + "' already exists");
        });

        RaceRegistrationField.FieldType type = parseFieldType(request.getFieldType());
        if (type == RaceRegistrationField.FieldType.SELECT
            && (request.getOptions() == null || request.getOptions().isEmpty())) {
            throw new ApiException("SELECT fields require at least one option");
        }

        RaceRegistrationField field = RaceRegistrationField.builder()
            .race(race)
            .fieldKey(fieldKey)
            .label(request.getLabel().trim())
            .fieldType(type)
            .required(Boolean.TRUE.equals(request.getRequired()))
            .options(request.getOptions() != null ? request.getOptions() : new ArrayList<>())
            .displayOrder(request.getDisplayOrder() != null ? request.getDisplayOrder() : 0)
            .active(request.getActive() == null || Boolean.TRUE.equals(request.getActive()))
            .build();

        return RegistrationFieldMappings.toDto(registrationFieldRepository.save(field));
    }

    @Override
    @Transactional
    public RaceRegistrationFieldDto updateRegistrationField(UUID raceId, UUID fieldId, RegistrationFieldRequest request) {
        raceAccessGuard.assertCanManage(raceId);
        RaceRegistrationField field = registrationFieldRepository.findByRaceIdAndId(raceId, fieldId)
            .orElseThrow(() -> new ResourceNotFoundException("Registration field not found"));

        RaceRegistrationField.FieldType type = parseFieldType(
            request.getFieldType() != null ? request.getFieldType() : field.getFieldType().name());
        if (type == RaceRegistrationField.FieldType.SELECT
            && (request.getOptions() == null || request.getOptions().isEmpty())) {
            throw new ApiException("SELECT fields require at least one option");
        }

        field.setLabel(request.getLabel().trim());
        field.setFieldType(type);
        field.setRequired(Boolean.TRUE.equals(request.getRequired()));
        if (request.getOptions() != null) {
            field.setOptions(request.getOptions());
        }
        if (request.getDisplayOrder() != null) {
            field.setDisplayOrder(request.getDisplayOrder());
        }
        if (request.getActive() != null) {
            field.setActive(request.getActive());
        }

        return RegistrationFieldMappings.toDto(registrationFieldRepository.save(field));
    }

    @Override
    @Transactional
    public void deleteRegistrationField(UUID raceId, UUID fieldId) {
        raceAccessGuard.assertCanManage(raceId);
        RaceRegistrationField field = registrationFieldRepository.findByRaceIdAndId(raceId, fieldId)
            .orElseThrow(() -> new ResourceNotFoundException("Registration field not found"));
        registrationFieldRepository.delete(field);
    }

    @Override
    @Transactional(readOnly = true)
    public List<TeamDto> listTeams(UUID raceId) {
        raceAccessGuard.assertCanReadStaff(raceId);
        verifyRaceExists(raceId);
        return teamRepository.findByRaceIdOrderByNameAsc(raceId)
            .stream()
            .map(this::toTeamDto)
            .toList();
    }

    @Override
    @Transactional
    public TeamDto createTeam(UUID raceId, TeamCreateRequest request) {
        raceAccessGuard.assertCanManage(raceId);
        Race race = getRace(raceId);
        User user = resolveCurrentUser();
        String name = request.getName().trim();
        teamRepository.findByRaceIdAndNameIgnoreCase(raceId, name).ifPresent(existing -> {
            throw new ConflictException("A team named '" + name + "' already exists for this race");
        });

        Team team = Team.builder()
            .race(race)
            .name(name)
            .clubName(request.getClubName())
            .captainUser(user)
            .status(Team.TeamStatus.OPEN)
            .build();

        return toTeamDto(teamRepository.save(team));
    }

    // ------------------------------------------------------------------
    // Registration helpers
    // ------------------------------------------------------------------

    private void validateRegistrationOpen(Race race) {
        if (!Boolean.TRUE.equals(race.getIsPublicRegistration())) {
            throw new ApiException("Public registration is not available for this race");
        }
        if (race.getStatus() != Race.RaceStatus.REGISTRATION_OPEN) {
            throw new ApiException("Registration is not open for this race", "REGISTRATION_NOT_OPEN");
        }

        OffsetDateTime now = OffsetDateTime.now();
        if (race.getRegistrationOpens() != null && now.isBefore(race.getRegistrationOpens())) {
            throw new ApiException("Registration has not opened yet");
        }
        if (race.getRegistrationCloses() != null && now.isAfter(race.getRegistrationCloses())) {
            throw new ApiException("Registration has closed for this race");
        }
    }

    private boolean isRaceFull(Race race) {
        return registrationCapacity.isRaceFull(race);
    }

    private void ensureReviewable(Participant participant) {
        Participant.ParticipantStatus status = participant.getStatus();
        if (status == Participant.ParticipantStatus.CHECKED_IN
            || status == Participant.ParticipantStatus.STARTED
            || status == Participant.ParticipantStatus.FINISHED
            || status == Participant.ParticipantStatus.DNF
            || status == Participant.ParticipantStatus.DNS
            || status == Participant.ParticipantStatus.DISQUALIFIED
            || status == Participant.ParticipantStatus.WITHDRAWN) {
            throw new ApiException("Registration cannot be reviewed in its current state");
        }
    }

    private int nextWaitlistPosition(UUID raceId) {
        Integer max = participantRepository.maxWaitlistPosition(raceId, Participant.ParticipantStatus.WAITLISTED);
        return (max == null ? 0 : max) + 1;
    }

    private Participant.PaymentStatus defaultPaymentStatus(Participant participant, Race race) {
        return requiresPayment(participant, race) ? Participant.PaymentStatus.UNPAID : Participant.PaymentStatus.WAIVED;
    }

    private boolean requiresPayment(Participant participant, Race race) {
        return com.racetracker.service.RegistrationFees.requiresPayment(participant, race);
    }

    private Map<UUID, String> validateAnswers(UUID raceId, List<RegistrationAnswerRequest> requests) {
        List<RaceRegistrationField> fields = registrationFieldRepository.findByRaceIdAndActiveTrueOrderByDisplayOrderAsc(raceId);
        Map<UUID, RaceRegistrationField> byId = new HashMap<>();
        for (RaceRegistrationField field : fields) {
            byId.put(field.getId(), field);
        }

        Map<UUID, String> provided = new HashMap<>();
        if (requests != null) {
            for (RegistrationAnswerRequest answer : requests) {
                if (answer == null || answer.getFieldId() == null) {
                    continue;
                }
                RaceRegistrationField field = byId.get(answer.getFieldId());
                if (field == null) {
                    throw new ApiException("Unknown or inactive registration field: " + answer.getFieldId());
                }
                provided.put(field.getId(), normalizeAnswer(field, answer.getValue()));
            }
        }

        for (RaceRegistrationField field : fields) {
            boolean required = Boolean.TRUE.equals(field.getRequired());
            String value = provided.get(field.getId());
            boolean missing = value == null || value.isBlank();
            if (required && missing) {
                throw new ApiException("Missing required registration field: " + field.getLabel());
            }
            if (required && field.getFieldType() == RaceRegistrationField.FieldType.CHECKBOX
                && !"true".equalsIgnoreCase(value)) {
                throw new ApiException("Field '" + field.getLabel() + "' must be accepted");
            }
        }
        return provided;
    }

    private String normalizeAnswer(RaceRegistrationField field, String raw) {
        if (raw == null) {
            return null;
        }
        String value = raw.trim();
        switch (field.getFieldType()) {
            case NUMBER -> {
                try {
                    Double.parseDouble(value);
                } catch (NumberFormatException ex) {
                    throw new ApiException("Field '" + field.getLabel() + "' must be a number");
                }
            }
            case CHECKBOX -> {
                if (!value.isEmpty() && !"true".equalsIgnoreCase(value) && !"false".equalsIgnoreCase(value)
                    && !"1".equals(value) && !"0".equals(value) && !"yes".equalsIgnoreCase(value) && !"no".equalsIgnoreCase(value)) {
                    throw new ApiException("Field '" + field.getLabel() + "' must be a yes/no value");
                }
                value = ("true".equalsIgnoreCase(value) || "1".equals(value) || "yes".equalsIgnoreCase(value)) ? "true" : "false";
            }
            case SELECT -> {
                if (field.getOptions() != null && !field.getOptions().isEmpty() && !field.getOptions().contains(value)) {
                    throw new ApiException("Invalid option for field '" + field.getLabel() + "'");
                }
            }
            default -> {
                // TEXT requires no extra validation.
            }
        }
        return value;
    }

    private void saveAnswers(Participant participant, Map<UUID, String> answers) {
        if (answers == null || answers.isEmpty()) {
            return;
        }
        List<ParticipantRegistrationAnswer> entities = new ArrayList<>();
        for (Map.Entry<UUID, String> entry : answers.entrySet()) {
            RaceRegistrationField field = registrationFieldRepository.findById(entry.getKey()).orElse(null);
            if (field == null) {
                continue;
            }
            entities.add(ParticipantRegistrationAnswer.builder()
                .participant(participant)
                .field(field)
                .value(entry.getValue())
                .build());
        }
        if (!entities.isEmpty()) {
            registrationAnswerRepository.saveAll(entities);
        }
    }

    private Team resolveRegistrationTeam(Race race, User user, RaceRegistrationRequest request) {
        if (request.getTeamId() != null) {
            Team team = teamRepository.findByRaceIdAndId(race.getId(), request.getTeamId())
                .orElseThrow(() -> new ResourceNotFoundException("Team not found"));
            if (team.getStatus() == Team.TeamStatus.LOCKED) {
                throw new ApiException("This team is locked and no longer accepting registrations");
            }
            return team;
        }
        if (request.getTeamName() == null || request.getTeamName().isBlank()) {
            return null;
        }
        String name = request.getTeamName().trim();
        return teamRepository.findByRaceIdAndNameIgnoreCase(race.getId(), name)
            .orElseGet(() -> teamRepository.save(Team.builder()
                .race(race)
                .name(name)
                .clubName(request.getClubName())
                .captainUser(user)
                .status(Team.TeamStatus.OPEN)
                .build()));
    }

    private void sendRegistrationEmailAfterCommit(Participant participant) {
        org.springframework.transaction.support.TransactionSynchronization sync =
            new org.springframework.transaction.support.TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    registrationEmailService.sendRegistrationReceived(participant);
                }
            };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(sync);
        } else {
            registrationEmailService.sendRegistrationReceived(participant);
        }
    }

    private void sendReviewEmailAfterCommit(Participant participant) {
        Participant.ParticipantStatus status = participant.getStatus();
        Runnable action = switch (status) {
            case CONFIRMED, CHECKED_IN -> () -> {
                registrationEmailService.sendRegistrationApproved(participant);
                notifyParticipant(participant, com.racetracker.model.Notification.NotificationType.RACE_UPDATE,
                    "registration.confirmed", raceName(participant));
            };
            case WAITLISTED -> () -> {
                registrationEmailService.sendRegistrationWaitlisted(participant);
                notifyParticipant(participant, com.racetracker.model.Notification.NotificationType.RACE_UPDATE,
                    "registration.waitlisted", raceName(participant));
            };
            case REJECTED -> () -> {
                registrationEmailService.sendRegistrationRejected(participant);
                notifyParticipant(participant, com.racetracker.model.Notification.NotificationType.ALERT,
                    "registration.rejected", raceName(participant));
            };
            default -> null;
        };
        if (action == null) {
            return;
        }
        TransactionSynchronization sync = new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                action.run();
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(sync);
        } else {
            action.run();
        }
    }

    private void notifyParticipant(Participant participant, com.racetracker.model.Notification.NotificationType type,
                                   String templateCode, Object... args) {
        if (participant.getUser() == null) {
            return;
        }
        try {
            notificationService.notifyLocalized(participant.getUser().getId(), type, templateCode, args,
                notificationData(participant, "REGISTRATION"));
        } catch (RuntimeException ex) {
            // Notification delivery must never break registration flows.
        }
    }

    private String raceName(Participant participant) {
        return participant.getRace() != null && participant.getRace().getName() != null
            ? participant.getRace().getName() : "";
    }

    private void assertIdentifiersAvailable(UUID raceId, UUID participantId, String requestedBib, String requestedTag) {
        String bib = blankToNull(requestedBib);
        if (bib != null && (participantId == null
            ? participantRepository.existsByRaceIdAndBibNumber(raceId, bib)
            : participantRepository.existsByRaceIdAndBibNumberAndIdNot(raceId, bib, participantId))) {
            throw new ConflictException("This bib number is already assigned in this race", "BIB_NUMBER_IN_USE");
        }
        String tag = com.racetracker.service.RfidTagValues.canonical(requestedTag);
        if (tag != null && (participantId == null
            ? participantRepository.existsByRaceIdAndRfidTag(raceId, tag)
            : participantRepository.existsByRaceIdAndRfidTagAndIdNot(raceId, tag, participantId))) {
            throw new ConflictException("This RFID tag is already assigned in this race", "RFID_TAG_IN_USE");
        }
    }

    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private void applyCreateFields(Participant participant, ParticipantCreateRequest request) {
        participant.setCategory(resolveCategoryNullable(participant.getRace().getId(), request.getCategoryId()));
        participant.setFirstName(request.getFirstName().trim());
        participant.setLastName(request.getLastName().trim());
        participant.setEmail(request.getEmail().trim().toLowerCase(Locale.ROOT));
        participant.setPhone(request.getPhone());
        participant.setDateOfBirth(request.getDateOfBirth());
        participant.setGender(parseGenderNullable(request.getGender()));
        participant.setNationality(request.getNationality());
        participant.setBibNumber(blankToNull(request.getBibNumber()));
        participant.setRfidTag(com.racetracker.service.RfidTagValues.canonical(request.getRfidTag()));
        participant.setEmergencyContactName(request.getEmergencyContactName());
        participant.setEmergencyContactPhone(request.getEmergencyContactPhone());
        participant.setEmergencyContactRelation(request.getEmergencyContactRelation());
        participant.setBloodType(request.getBloodType());
        participant.setMedicalConditions(request.getMedicalConditions());
        participant.setAllergies(request.getAllergies());
        participant.setClubName(request.getClubName());
        participant.setTeamName(request.getTeamName());
        participant.setRegistrationSource(request.getRegistrationSource() != null ? request.getRegistrationSource() : "ADMIN");
        participant.setIsTrackingEnabled(request.getIsTrackingEnabled() != null ? request.getIsTrackingEnabled() : true);
    }

    private void applyUpdateFields(Participant participant, ParticipantUpdateRequest request) {
        if (request.getCategoryId() != null) participant.setCategory(resolveCategory(participant.getRace().getId(), request.getCategoryId()));
        if (request.getFirstName() != null) participant.setFirstName(request.getFirstName());
        if (request.getLastName() != null) participant.setLastName(request.getLastName());
        if (request.getEmail() != null) participant.setEmail(request.getEmail().toLowerCase(Locale.ROOT));
        if (request.getPhone() != null) participant.setPhone(request.getPhone());
        if (request.getDateOfBirth() != null) participant.setDateOfBirth(request.getDateOfBirth());
        if (request.getGender() != null) participant.setGender(parseGenderNullable(request.getGender()));
        if (request.getNationality() != null) participant.setNationality(request.getNationality());
        if (request.getBibNumber() != null) participant.setBibNumber(blankToNull(request.getBibNumber()));
        if (request.getRfidTag() != null) participant.setRfidTag(com.racetracker.service.RfidTagValues.canonical(request.getRfidTag()));
        if (request.getStatus() != null) {
            Participant.ParticipantStatus newStatus = parseStatus(request.getStatus());
            participant.setStatus(newStatus);
            if (newStatus != Participant.ParticipantStatus.WAITLISTED) {
                participant.setWaitlistPosition(null);
            }
        }
        if (request.getEmergencyContactName() != null) participant.setEmergencyContactName(request.getEmergencyContactName());
        if (request.getEmergencyContactPhone() != null) participant.setEmergencyContactPhone(request.getEmergencyContactPhone());
        if (request.getEmergencyContactRelation() != null) participant.setEmergencyContactRelation(request.getEmergencyContactRelation());
        if (request.getBloodType() != null) participant.setBloodType(request.getBloodType());
        if (request.getMedicalConditions() != null) participant.setMedicalConditions(request.getMedicalConditions());
        if (request.getAllergies() != null) participant.setAllergies(request.getAllergies());
        if (request.getClubName() != null) participant.setClubName(request.getClubName());
        if (request.getTeamName() != null) participant.setTeamName(request.getTeamName());
        if (request.getRegistrationSource() != null) participant.setRegistrationSource(request.getRegistrationSource());
        if (request.getIsTrackingEnabled() != null) participant.setIsTrackingEnabled(request.getIsTrackingEnabled());
    }

    private RegistrationDto toRegistrationDto(Participant participant) {
        RegistrationDto dto = new RegistrationDto();
        dto.setId(participant.getId());
        dto.setRaceId(participant.getRace() != null ? participant.getRace().getId() : null);
        if (participant.getRace() != null) {
            dto.setRaceName(participant.getRace().getName());
            dto.setRaceDate(participant.getRace().getRaceDate());
            dto.setRaceCity(participant.getRace().getCity());
        }
        dto.setUserId(participant.getUser() != null ? participant.getUser().getId() : null);
        dto.setCategoryId(participant.getCategory() != null ? participant.getCategory().getId() : null);
        dto.setAthleteCode(participant.getAthleteCode());
        dto.setBibNumber(participant.getBibNumber());
        dto.setStatus(mapRegistrationStatus(participant.getStatus()));
        dto.setRegistrationDate(participant.getRegisteredAt());
        dto.setMediaPublicationConsent(participant.getMediaPublicationConsentAt() != null);
        dto.setPublicLocationSharing(participant.isPublicLocationSharing());
        dto.setPublicLocationSharingDecided(participant.getPublicLocationSharingDecidedAt() != null);
        dto.setCheckInQrAvailable(com.racetracker.service.CheckInQr.available(participant));
        dto.setCanWithdraw(CANCELLABLE_STATUSES.contains(participant.getStatus())
            && participant.getRace() != null
            && !RACE_STATUSES_BLOCKING_CANCELLATION.contains(participant.getRace().getStatus()));
        dto.setShirtSize(participant.getShirtSize());
        dto.setPaymentStatus(participant.getPaymentStatus() != null ? participant.getPaymentStatus().name() : null);
        dto.setPaymentAmount(participant.getPaymentAmount());
        if (participant.getPaymentStatus() == Participant.PaymentStatus.UNPAID
            || participant.getPaymentStatus() == Participant.PaymentStatus.PENDING) {
            java.math.BigDecimal fee = com.racetracker.service.RegistrationFees.current(participant, participant.getRace());
            dto.setAmountDue(fee != null && fee.signum() > 0 ? fee : null);
        }
        dto.setCurrency(participant.getRace() != null ? participant.getRace().getCurrency() : null);
        dto.setRejectionReason(participant.getRejectionReason());
        dto.setWaitlistPosition(participant.getWaitlistPosition());
        if (participant.getTeam() != null) {
            dto.setTeamId(participant.getTeam().getId());
            dto.setTeamName(participant.getTeam().getName());
        }

        RegistrationDto.EmergencyContact emergencyContact = new RegistrationDto.EmergencyContact();
        emergencyContact.setName(participant.getEmergencyContactName());
        emergencyContact.setPhone(participant.getEmergencyContactPhone());
        emergencyContact.setRelationship(participant.getEmergencyContactRelation());
        dto.setEmergencyContact(emergencyContact);
        return dto;
    }

    private List<RegistrationAnswerDto> loadAnswers(UUID participantId) {
        return registrationAnswerRepository.findByParticipantId(participantId).stream()
            .map(answer -> {
                RegistrationAnswerDto dto = new RegistrationAnswerDto();
                dto.setFieldId(answer.getField() != null ? answer.getField().getId() : null);
                dto.setFieldKey(answer.getField() != null ? answer.getField().getFieldKey() : null);
                dto.setLabel(answer.getField() != null ? answer.getField().getLabel() : null);
                dto.setValue(answer.getValue());
                return dto;
            })
            .toList();
    }

    private TeamDto toTeamDto(Team team) {
        TeamDto dto = new TeamDto();
        dto.setId(team.getId());
        dto.setRaceId(team.getRace() != null ? team.getRace().getId() : null);
        dto.setName(team.getName());
        dto.setClubName(team.getClubName());
        dto.setStatus(team.getStatus() != null ? team.getStatus().name() : null);
        dto.setCaptainUserId(team.getCaptainUser() != null ? team.getCaptainUser().getId() : null);
        if (team.getRace() != null) {
            dto.setMemberCount(participantRepository.countByRaceIdAndTeamId(team.getRace().getId(), team.getId()));
        }
        return dto;
    }

    private RaceRegistrationField.FieldType parseFieldType(String input) {
        if (input == null || input.isBlank()) {
            return RaceRegistrationField.FieldType.TEXT;
        }
        try {
            return RaceRegistrationField.FieldType.valueOf(input.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            throw new ApiException("Invalid field type: " + input);
        }
    }

    private String deriveFieldKey(String provided, String label) {
        String base = (provided != null && !provided.isBlank()) ? provided : label;
        String key = base.trim().toLowerCase(Locale.ROOT)
            .replaceAll("[^a-z0-9]+", "_")
            .replaceAll("^_+|_+$", "");
        if (key.isBlank()) {
            key = "field_" + UUID.randomUUID().toString().substring(0, 8);
        }
        return key.length() > 80 ? key.substring(0, 80) : key;
    }

    private String mapRegistrationStatus(Participant.ParticipantStatus status) {
        if (status == null) return "pending";
        return switch (status) {
            case CONFIRMED, CHECKED_IN, STARTED -> "confirmed";
            case PENDING_REVIEW -> "pending_review";
            case WAITLISTED -> "waitlisted";
            case REJECTED -> "rejected";
            case WITHDRAWN -> "cancelled";
            case DNS -> "dns";
            case DNF -> "dnf";
            case FINISHED -> "finished";
            case DISQUALIFIED -> "disqualified";
            case REGISTERED -> "pending";
        };
    }

    private Participant.ParticipantStatus parseStatus(String input) {
        try {
            return Participant.ParticipantStatus.valueOf(input.trim().toUpperCase(Locale.ROOT));
        } catch (Exception ex) {
            throw new ApiException("Invalid participant status: " + input);
        }
    }

    private Participant.ParticipantStatus parseStatusNullable(String input, Participant.ParticipantStatus fallback) {
        if (input == null || input.isBlank()) {
            return fallback;
        }
        return parseStatus(input);
    }

    private Participant.Gender parseGenderNullable(String input) {
        if (input == null || input.isBlank()) {
            return null;
        }
        try {
            return Participant.Gender.valueOf(input.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            throw new ApiException("Invalid gender: " + input);
        }
    }

    private Participant getParticipant(UUID raceId, UUID participantId) {
        return participantRepository.findByRaceIdAndId(raceId, participantId)
            .orElseThrow(() -> new ResourceNotFoundException("Participant not found"));
    }

    private ParticipantDto toStaffAwareDto(Participant participant) {
        return redactSensitiveStaffFields(participantMapper.toDto(participant));
    }

    private ParticipantDto redactSensitiveStaffFields(ParticipantDto dto) {
        if (!isAssignedStaff() || dto == null) {
            return dto;
        }
        dto.setEmail(null);
        dto.setPhone(null);
        dto.setDateOfBirth(null);
        dto.setGender(null);
        dto.setNationality(null);
        dto.setRfidTag(null);
        dto.setEmergencyContactName(null);
        dto.setEmergencyContactPhone(null);
        dto.setEmergencyContactRelation(null);
        dto.setBloodType(null);
        dto.setMedicalConditions(null);
        dto.setAllergies(null);
        dto.setRegistrationSource(null);
        dto.setWaiverAcceptedAt(null);
        dto.setWaiverVersion(null);
        dto.setRejectionReason(null);
        dto.setPaymentStatus(null);
        dto.setPaymentReference(null);
        dto.setPaymentAmount(null);
        dto.setPaymentVerifiedAt(null);
        dto.setCredentials(List.of());
        dto.setAnswers(List.of());
        return dto;
    }

    private boolean isAssignedStaff() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication != null && authentication.isAuthenticated()
            && authentication.getAuthorities().stream().anyMatch(authority ->
                "ROLE_OFFICIAL".equals(authority.getAuthority())
                    || "ROLE_VOLUNTEER".equals(authority.getAuthority()));
    }

    private Race getRace(UUID raceId) {
        return raceRepository.findById(raceId)
            .orElseThrow(() -> new ResourceNotFoundException("Race not found"));
    }

    private void verifyRaceExists(UUID raceId) {
        if (!raceRepository.existsById(raceId)) {
            throw new ResourceNotFoundException("Race not found");
        }
    }

    private RaceCategory resolveCategory(UUID raceId, UUID categoryId) {
        RaceCategory category = raceCategoryRepository.findById(categoryId)
            .orElseThrow(() -> new ResourceNotFoundException("Race category not found"));
        if (category.getRace() == null || !raceId.equals(category.getRace().getId())) {
            throw new ApiException("Category does not belong to race");
        }
        return category;
    }

    private RaceCategory resolveCategoryNullable(UUID raceId, UUID categoryId) {
        if (categoryId == null) return null;
        return resolveCategory(raceId, categoryId);
    }

    private User resolveCurrentUser() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getName() == null) {
            throw new UnauthorizedException("Unauthorized");
        }
        return userRepository.findByEmailIgnoreCase(authentication.getName())
            .orElseThrow(() -> new UnauthorizedException("Unauthorized"));
    }

    private UUID resolveUserId(String email) {
        if (email == null) {
            return null;
        }
        return userRepository.findByEmailIgnoreCase(email).map(User::getId).orElse(null);
    }

    private Map<String, Integer> headerIndex(String[] headers) {
        Map<String, Integer> map = new HashMap<>();
        for (int i = 0; i < headers.length; i++) {
            if (headers[i] != null) {
                map.put(headers[i].trim(), i);
            }
        }
        return map;
    }

    private String cell(String[] row, Map<String, Integer> index, String key) {
        Integer i = index.get(key);
        if (i == null || i < 0 || i >= row.length) return null;
        String value = row[i];
        return value == null ? null : value.trim();
    }

    private String requiredCell(String[] row, Map<String, Integer> index, String key) {
        String value = cell(row, index, key);
        if (value == null || value.isBlank()) {
            throw new ApiException("Missing required field: " + key);
        }
        return value;
    }

    private boolean parseBoolean(String input, boolean fallback) {
        if (input == null || input.isBlank()) return fallback;
        return "true".equalsIgnoreCase(input) || "1".equals(input) || "yes".equalsIgnoreCase(input);
    }

    private String csv(Object value) {
        if (value == null) return "";
        String s = String.valueOf(value).replace("\"", "\"\"");
        return '"' + s + '"';
    }

    private static java.util.Map<String, String> notificationData(Participant participant, String kind) {
        java.util.Map<String, String> data = new java.util.LinkedHashMap<>();
        data.put("kind", kind);
        data.put("participantId", participant.getId().toString());
        if (participant.getRace() != null && participant.getRace().getId() != null) {
            data.put("raceId", participant.getRace().getId().toString());
        }
        return data;
    }
}
