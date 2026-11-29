package com.racetracker.service.impl;

import com.racetracker.mapper.RegistrationFieldMappings;
import com.racetracker.dto.race.RaceCloneRequest;
import com.racetracker.dto.race.RaceCreateRequest;
import com.racetracker.dto.race.RaceCategoryRequest;
import com.racetracker.dto.race.RaceDto;
import com.racetracker.dto.race.RaceUpdateRequest;
import com.racetracker.exception.ApiException;
import com.racetracker.exception.ConflictException;
import com.racetracker.exception.ResourceNotFoundException;
import com.racetracker.mapper.RaceMapper;
import com.racetracker.model.Checkpoint;
import com.racetracker.model.Race;
import com.racetracker.model.RaceCategory;
import com.racetracker.model.RaceRegistrationField;
import com.racetracker.model.User;
import com.racetracker.repository.RaceRegistrationFieldRepository;
import com.racetracker.repository.RaceRepository;
import com.racetracker.repository.UserRepository;
import com.racetracker.security.RaceAccessGuard;
import com.racetracker.service.RaceService;
import com.racetracker.service.RaceCompletionService;
import com.racetracker.service.AuditEventService;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Locale;
import java.util.HashSet;
import java.util.UUID;

@Service
public class RaceServiceImpl implements RaceService {

    private final RaceRepository raceRepository;
    private final RaceMapper raceMapper;
    private final RaceRegistrationFieldRepository registrationFieldRepository;
    private final UserRepository userRepository;
    private final RaceCompletionService raceCompletionService;
    private final RaceAccessGuard raceAccessGuard;
    private final AuditEventService auditEventService;
    private final RegistrationCapacity registrationCapacity;

    public RaceServiceImpl(
        RaceRepository raceRepository,
        RaceMapper raceMapper,
        RaceRegistrationFieldRepository registrationFieldRepository,
        UserRepository userRepository,
        RaceCompletionService raceCompletionService,
        RaceAccessGuard raceAccessGuard,
        AuditEventService auditEventService,
        RegistrationCapacity registrationCapacity
    ) {
        this.raceRepository = raceRepository;
        this.raceMapper = raceMapper;
        this.registrationFieldRepository = registrationFieldRepository;
        this.userRepository = userRepository;
        this.raceCompletionService = raceCompletionService;
        this.raceAccessGuard = raceAccessGuard;
        this.auditEventService = auditEventService;
        this.registrationCapacity = registrationCapacity;
    }

    @Override
    @Transactional(readOnly = true)
    public Page<RaceDto> list(String status, Boolean upcoming, boolean includeArchived, Pageable pageable) {
        boolean onlyUpcoming = Boolean.TRUE.equals(upcoming);
        Race.RaceStatus parsedStatus = parseRaceStatusNullable(status);
        Page<Race> races = searchForCurrentUser(parsedStatus, onlyUpcoming, includeArchived, pageable);
        return races.map(raceMapper::toDto);
    }

    private Page<Race> searchForCurrentUser(
        Race.RaceStatus status,
        boolean onlyUpcoming,
        boolean includeArchived,
        Pageable pageable
    ) {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            return searchGlobally(status, onlyUpcoming, includeArchived, pageable);
        }

        if (hasRole(authentication, "ROLE_SUPER_ADMIN")) {
            return searchGlobally(status, onlyUpcoming, includeArchived, pageable);
        }

        if (isPersonalRole(authentication)) {
            LocalDate today = LocalDate.now();
            return status == null
                ? raceRepository.searchForPublic(Race.RaceStatus.DRAFT, onlyUpcoming, today, pageable)
                : raceRepository.searchForPublicByStatus(Race.RaceStatus.DRAFT, status, onlyUpcoming, today, pageable);
        }

        UUID userId = userRepository.findByEmailIgnoreCase(authentication.getName())
            .map(User::getId)
            .orElse(null);
        if (userId == null) {
            if (hasRole(authentication, "ROLE_OFFICIAL") || hasRole(authentication, "ROLE_VOLUNTEER")) {
                return Page.empty(pageable);
            }
            return searchGlobally(status, onlyUpcoming, includeArchived, pageable);
        }

        User.UserRole staffRole = staffRole(authentication);
        if (staffRole != null) {
            LocalDate today = LocalDate.now();
            return status == null
                ? raceRepository.searchForStaff(userId, staffRole, onlyUpcoming, includeArchived, today, pageable)
                : raceRepository.searchForStaffByStatus(userId, staffRole, status, onlyUpcoming, includeArchived,
                    today, pageable);
        }

        if (hasRole(authentication, "ROLE_RACE_ADMIN")) {
            return status == null
                ? raceRepository.searchForOwner(userId, onlyUpcoming, includeArchived, LocalDate.now(), pageable)
                : raceRepository.searchForOwnerByStatus(userId, status, onlyUpcoming, includeArchived,
                    LocalDate.now(), pageable);
        }
        return searchGlobally(status, onlyUpcoming, includeArchived, pageable);
    }

    private Page<Race> searchGlobally(
        Race.RaceStatus status,
        boolean onlyUpcoming,
        boolean includeArchived,
        Pageable pageable
    ) {
        LocalDate today = LocalDate.now();
        if (includeArchived) {
            if (status != null) {
                return onlyUpcoming
                    ? raceRepository.findByStatusAndRaceDateGreaterThanEqual(status, today, pageable)
                    : raceRepository.findByStatus(status, pageable);
            }
            return onlyUpcoming
                ? raceRepository.findByRaceDateGreaterThanEqual(today, pageable)
                : raceRepository.findAll(pageable);
        }
        if (status != null) {
            return onlyUpcoming
                ? raceRepository.findByStatusAndRaceDateGreaterThanEqualAndArchivedAtIsNull(status, today, pageable)
                : raceRepository.findByStatusAndArchivedAtIsNull(status, pageable);
        }
        return onlyUpcoming
            ? raceRepository.findByRaceDateGreaterThanEqualAndArchivedAtIsNull(today, pageable)
            : raceRepository.findAllByArchivedAtIsNull(pageable);
    }

    private User.UserRole staffRole(Authentication authentication) {
        if (hasRole(authentication, "ROLE_OFFICIAL")) {
            return User.UserRole.OFFICIAL;
        }
        if (hasRole(authentication, "ROLE_VOLUNTEER")) {
            return User.UserRole.VOLUNTEER;
        }
        return null;
    }

    @Override
    @Transactional(readOnly = true)
    public RaceDto getById(UUID id) {
        Race race = raceRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Race not found"));
        assertVisibleToPersonalRole(race);
        RaceDto dto = raceMapper.toDto(race);
        dto.setRegistrationFields(registrationFieldRepository.findByRaceIdOrderByDisplayOrderAsc(id)
            .stream()
            .map(RegistrationFieldMappings::toDto)
            .toList());
        return dto;
    }

    private boolean hasRole(Authentication authentication, String role) {
        return authentication.getAuthorities().stream()
            .anyMatch(authority -> role.equals(authority.getAuthority()));
    }

    private boolean isPersonalRole(Authentication authentication) {
        return hasRole(authentication, "ROLE_ATHLETE") || hasRole(authentication, "ROLE_SPECTATOR");
    }

    private void assertVisibleToPersonalRole(Race race) {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.isAuthenticated() && isPersonalRole(authentication)
            && !isPublicRace(race)) {
            throw new ResourceNotFoundException("Race not found");
        }
    }

    private boolean isPublicRace(Race race) {
        return com.racetracker.service.PublicRaceVisibility.isVisible(race);
    }

    private User currentUserOrNull() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getName() == null) {
            return null;
        }
        return userRepository.findByEmailIgnoreCase(authentication.getName()).orElse(null);
    }

    @Override
    @Transactional
    public RaceDto create(RaceCreateRequest request) {
        Race race = new Race();
        race.setCreatedBy(currentUserOrNull());
        applyCommonFields(request, race);

        race.getCategories().clear();
        if (request.getCategories() != null) {
            request.getCategories().forEach(category -> race.getCategories().add(toCategoryEntity(race, category)));
        }

        Race saved = raceRepository.save(race);
        return raceMapper.toDto(saved);
    }

    @Override
    @Transactional
    public RaceDto update(UUID id, RaceUpdateRequest request) {
        Race race = raceRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Race not found"));
        raceAccessGuard.assertCanManage(race);
        Integer previousCapacity = race.getMaxParticipants();

        applyCommonFields(request, race);

        if (request.getCategories() != null) {
            race.getCategories().clear();
            request.getCategories().forEach(category -> race.getCategories().add(toCategoryEntity(race, category)));
        }

        Race saved = raceRepository.save(race);
        if (capacityGrew(previousCapacity, saved.getMaxParticipants())) {
            registrationCapacity.fillFreedPlaces(saved.getId());
        }
        return raceMapper.toDto(saved);
    }

    @Override
    @Transactional
    public void delete(UUID id) {
        Race race = raceRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Race not found"));
        raceAccessGuard.assertCanManage(race);
        if (race.getStatus() != Race.RaceStatus.DRAFT) {
            throw new ConflictException(
                "Only draft races can be deleted. Cancel the race instead so entries, payments, and timing records are kept.",
                "RACE_DELETE_NOT_ALLOWED");
        }
        auditEventService.recordForActor("RACE_DELETED", currentActorEmail(), "RACE", id.toString(), "SUCCESS",
            java.util.Map.of("name", String.valueOf(race.getName())));
        raceRepository.delete(race);
    }

    private String currentActorEmail() {
        org.springframework.security.core.Authentication authentication =
            org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        return authentication == null ? null : authentication.getName();
    }

    @Override
    @Transactional
    public RaceDto updateStatus(UUID id, String status, String reason) {
        Race race = raceRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Race not found"));
        raceAccessGuard.assertCanManage(race);

        Race.RaceStatus target = parseRaceStatus(status);
        if (race.getStatus() == target) {
            return raceMapper.toDto(race);
        }
        assertTransitionAllowed(race.getStatus(), target);

        if (target == Race.RaceStatus.COMPLETED) {
            return raceMapper.toDto(raceCompletionService.completeRace(id));
        }

        race.setStatus(target);
        if (target == Race.RaceStatus.IN_PROGRESS && race.getStartedAt() == null) {
            race.setStartedAt(OffsetDateTime.now());
        }
        if (target == Race.RaceStatus.CANCELLED) {
            race.setCancellationReason(reason == null || reason.isBlank() ? null : reason.trim());
            race.setCancelledAt(OffsetDateTime.now());
        }
        Race saved = raceRepository.save(race);
        return raceMapper.toDto(saved);
    }

    @Override
    @Transactional
    public void assignAdmin(UUID raceId, UUID userId, String actorEmail) {
        Race race = raceRepository.findByIdForUpdate(raceId)
            .orElseThrow(() -> new ResourceNotFoundException("Race not found"));
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        if (race.getAdmins() == null) {
            race.setAdmins(new HashSet<>());
        }

        if (user.getRole() != User.UserRole.RACE_ADMIN) {
            throw new ApiException("Target user must have the RACE_ADMIN role");
        }
        if (race.getAdmins().stream()
            .anyMatch(admin -> userId.equals(admin.getId()))) {
            throw new ConflictException("User is already assigned to this race");
        }

        race.getAdmins().add(user);
        auditEventService.recordForActor(
            "RACE_ADMIN_ASSIGNED", actorEmail, "RACE", raceId.toString(), "SUCCESS",
            java.util.Map.of("assignedUserId", userId.toString())
        );
    }

    @Override
    @Transactional(readOnly = true)
    public List<com.racetracker.dto.staff.RaceStaffMemberDto> listAdmins(UUID raceId) {
        Race race = raceRepository.findById(raceId)
            .orElseThrow(() -> new ResourceNotFoundException("Race not found"));
        raceAccessGuard.assertCanManage(race);
        return race.getAdmins().stream()
            .sorted(java.util.Comparator.comparing(User::getLastName, java.util.Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER))
                .thenComparing(User::getFirstName, java.util.Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)))
            .map(admin -> new com.racetracker.dto.staff.RaceStaffMemberDto(admin.getId(), admin.getFirstName(),
                admin.getLastName(), admin.getEmail(), admin.getRole(), null))
            .toList();
    }

    @Override
    @Transactional
    public void revokeAdmin(UUID raceId, UUID userId, String actorEmail) {
        Race race = raceRepository.findByIdForUpdate(raceId)
            .orElseThrow(() -> new ResourceNotFoundException("Race not found"));
        if (race.getAdmins() == null || !race.getAdmins().removeIf(admin -> userId.equals(admin.getId()))) {
            throw new ResourceNotFoundException("User is not an admin of this race");
        }
        auditEventService.recordForActor(
            "RACE_ADMIN_REVOKED", actorEmail, "RACE", raceId.toString(), "SUCCESS",
            java.util.Map.of("revokedUserId", userId.toString())
        );
    }

    static boolean capacityGrew(Integer previous, Integer current) {
        return previous != null && (current == null || current > previous);
    }

    private void assertTransitionAllowed(Race.RaceStatus from, Race.RaceStatus to) {
        if (from == null) {
            return;
        }
        boolean allowed = switch (from) {
            case DRAFT -> to == Race.RaceStatus.REGISTRATION_OPEN || to == Race.RaceStatus.CANCELLED;
            case REGISTRATION_OPEN -> to == Race.RaceStatus.REGISTRATION_CLOSED || to == Race.RaceStatus.CANCELLED;
            case REGISTRATION_CLOSED -> to == Race.RaceStatus.IN_PROGRESS
                || to == Race.RaceStatus.REGISTRATION_OPEN || to == Race.RaceStatus.CANCELLED;
            case IN_PROGRESS -> to == Race.RaceStatus.COMPLETED || to == Race.RaceStatus.CANCELLED;
            case COMPLETED, CANCELLED -> false;
        };
        if (!allowed) {
            throw new ApiException("Invalid race status transition from " + from + " to " + to);
        }
    }

    @Override
    @Transactional
    public RaceDto clone(UUID id, RaceCloneRequest request) {
        Race source = raceRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Race not found"));
        raceAccessGuard.assertCanManage(source);

        Race copy = new Race();
        copy.setCreatedBy(currentUserOrNull());
        copy.setName(request.getName());
        copy.setDescription(source.getDescription());
        copy.setRaceType(source.getRaceType());
        copy.setStatus(Race.RaceStatus.DRAFT);
        copy.setCity(source.getCity());
        copy.setCountry(source.getCountry());
        copy.setStartLocationLat(source.getStartLocationLat());
        copy.setStartLocationLng(source.getStartLocationLng());
        copy.setFinishLocationLat(source.getFinishLocationLat());
        copy.setFinishLocationLng(source.getFinishLocationLng());
        copy.setRaceDate(request.getRaceDate() != null ? request.getRaceDate() : source.getRaceDate());
        copy.setStartTime(request.getStartTime() != null ? request.getStartTime() : source.getStartTime());
        copy.setRegistrationOpens(request.getRegistrationOpens() != null ? request.getRegistrationOpens() : source.getRegistrationOpens());
        copy.setRegistrationCloses(request.getRegistrationCloses() != null ? request.getRegistrationCloses() : source.getRegistrationCloses());
        copy.setDistanceKm(source.getDistanceKm());
        copy.setMaxParticipants(source.getMaxParticipants());
        copy.setRegistrationFee(source.getRegistrationFee());
        copy.setCurrency(source.getCurrency());
        copy.setBannerImageUrl(source.getBannerImageUrl());
        copy.setLogoUrl(source.getLogoUrl());
        copy.setPosterUrl(source.getPosterUrl());
        copy.setTimezone(source.getTimezone());
        copy.setEarlyBirdEndsAt(source.getEarlyBirdEndsAt());
        copy.setEarlyBirdFee(source.getEarlyBirdFee());
        copy.setTeamFee(source.getTeamFee());
        copy.setBibPrefix(source.getBibPrefix());
        copy.setBibWidth(source.getBibWidth());
        copy.setMedalPlaces(source.getMedalPlaces());
        copy.setBibTemplate(source.getBibTemplate());
        copy.setBibAccentColor(source.getBibAccentColor());
        copy.setIsPublicRegistration(source.getIsPublicRegistration());
        copy.setRequireMedicalClearance(source.getRequireMedicalClearance());
        copy.setRequireApproval(source.getRequireApproval());
        copy.setWaitlistEnabled(source.getWaitlistEnabled());
        copy.setRequireWaiver(source.getRequireWaiver());
        copy.setWaiverVersion(source.getWaiverVersion());
        copy.setWaiverText(source.getWaiverText());
        copy.setResultsPublishedAt(null);
        copy.setArchivedAt(null);

        if (Boolean.TRUE.equals(request.getCopyCategories())) {
            source.getCategories().forEach(category -> copy.getCategories().add(cloneCategory(copy, category)));
        }
        if (Boolean.TRUE.equals(request.getCopyCheckpoints())) {
            source.getCheckpoints().forEach(checkpoint -> copy.getCheckpoints().add(cloneCheckpoint(copy, checkpoint)));
        }

        Race saved = raceRepository.save(copy);

        if (Boolean.TRUE.equals(request.getCopyRegistrationFields())) {
            List<RaceRegistrationField> sourceFields =
                registrationFieldRepository.findByRaceIdOrderByDisplayOrderAsc(source.getId());
            sourceFields.forEach(field -> registrationFieldRepository.save(cloneRegistrationField(saved, field)));
        }

        return raceMapper.toDto(saved);
    }

    @Override
    @Transactional
    public RaceDto archive(UUID id) {
        Race race = raceRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Race not found"));
        raceAccessGuard.assertCanManage(race);
        race.setArchivedAt(OffsetDateTime.now());
        return raceMapper.toDto(raceRepository.save(race));
    }

    @Override
    @Transactional
    public RaceDto restore(UUID id) {
        Race race = raceRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Race not found"));
        raceAccessGuard.assertCanManage(race);
        race.setArchivedAt(null);
        return raceMapper.toDto(raceRepository.save(race));
    }

    private RaceCategory cloneCategory(Race race, RaceCategory source) {
        return RaceCategory.builder()
            .race(race)
            .name(source.getName())
            .description(source.getDescription())
            .minAge(source.getMinAge())
            .maxAge(source.getMaxAge())
            .gender(source.getGender())
            .bibPrefix(source.getBibPrefix())
            .maxParticipants(source.getMaxParticipants())
            .registrationFee(source.getRegistrationFee())
            .earlyBirdFee(source.getEarlyBirdFee())
            .teamFee(source.getTeamFee())
            .build();
    }

    private Checkpoint cloneCheckpoint(Race race, Checkpoint source) {
        return Checkpoint.builder()
            .race(race)
            .name(source.getName())
            .checkpointType(source.getCheckpointType())
            .distanceFromStartKm(source.getDistanceFromStartKm())
            .latitude(source.getLatitude())
            .longitude(source.getLongitude())
            .orderIndex(source.getOrderIndex())
            .cutoffTime(source.getCutoffTime())
            .hasRfidReader(Boolean.TRUE.equals(source.getHasRfidReader()))
            .hasQrScanner(Boolean.TRUE.equals(source.getHasQrScanner()))
            .build();
    }

    private RaceRegistrationField cloneRegistrationField(Race race, RaceRegistrationField source) {
        return RaceRegistrationField.builder()
            .race(race)
            .fieldKey(source.getFieldKey())
            .label(source.getLabel())
            .fieldType(source.getFieldType())
            .required(Boolean.TRUE.equals(source.getRequired()))
            .options(source.getOptions() != null ? new java.util.ArrayList<>(source.getOptions()) : new java.util.ArrayList<>())
            .displayOrder(source.getDisplayOrder())
            .active(Boolean.TRUE.equals(source.getActive()))
            .build();
    }

    private String normalizeTimezone(String timezone) {
        String value = timezone.trim();
        try {
            return java.time.ZoneId.of(value).getId();
        } catch (java.time.DateTimeException ex) {
            throw new ApiException("Race timezone must be a valid IANA time zone", "INVALID_TIMEZONE");
        }
    }

    private void applyCommonFields(RaceCreateRequest request, Race race) {
        race.setName(request.getName());
        race.setDescription(request.getDescription());
        race.setRaceType(parseRaceType(request.getRaceType()));
        race.setTimezone(request.getTimezone() == null || request.getTimezone().isBlank() ? "UTC" : normalizeTimezone(request.getTimezone()));
        race.setCity(request.getCity());
        race.setCountry(request.getCountry());
        race.setStartLocationLat(request.getStartLocationLat());
        race.setStartLocationLng(request.getStartLocationLng());
        race.setFinishLocationLat(request.getFinishLocationLat());
        race.setFinishLocationLng(request.getFinishLocationLng());
        race.setRaceDate(request.getRaceDate());
        race.setStartTime(request.getStartTime());
        race.setRegistrationOpens(request.getRegistrationOpens());
        race.setRegistrationCloses(request.getRegistrationCloses());
        race.setDistanceKm(request.getDistanceKm());
        race.setMaxParticipants(request.getMaxParticipants());
        race.setRegistrationFee(request.getRegistrationFee());
        race.setCurrency(request.getCurrency() == null ? "USD" : request.getCurrency());
        race.setBannerImageUrl(request.getBannerImageUrl());
        race.setLogoUrl(request.getLogoUrl());
        race.setPosterUrl(request.getPosterUrl());
        race.setEarlyBirdEndsAt(request.getEarlyBirdEndsAt());
        race.setEarlyBirdFee(request.getEarlyBirdFee());
        race.setTeamFee(request.getTeamFee());
        race.setBibPrefix(request.getBibPrefix());
        race.setBibWidth(request.getBibWidth() == null ? 4 : request.getBibWidth());
        race.setMedalPlaces(request.getMedalPlaces() == null ? 3 : request.getMedalPlaces());
        race.setBibTemplate(request.getBibTemplate() == null ? "CLASSIC" : request.getBibTemplate());
        race.setBibAccentColor(request.getBibAccentColor());
        race.setIsPublicRegistration(request.getIsPublicRegistration() != null ? request.getIsPublicRegistration() : true);
        race.setRequireMedicalClearance(request.getRequireMedicalClearance() != null ? request.getRequireMedicalClearance() : false);
        race.setRequireApproval(request.getRequireApproval() != null ? request.getRequireApproval() : false);
        race.setWaitlistEnabled(request.getWaitlistEnabled() != null ? request.getWaitlistEnabled() : false);
        race.setRequireWaiver(request.getRequireWaiver() != null ? request.getRequireWaiver() : false);
        race.setWaiverVersion(request.getWaiverVersion());
        race.setWaiverText(request.getWaiverText());
        if (Boolean.TRUE.equals(race.getRequireWaiver())
            && (race.getWaiverText() == null || race.getWaiverText().isBlank())) {
            throw new ApiException("Waiver text is required when a waiver is enforced");
        }
    }

    private void applyCommonFields(RaceUpdateRequest request, Race race) {
        if (request.getName() != null) race.setName(request.getName());
        if (request.getDescription() != null) race.setDescription(request.getDescription());
        if (request.getRaceType() != null) race.setRaceType(parseRaceType(request.getRaceType()));
        if (request.getTimezone() != null) race.setTimezone(normalizeTimezone(request.getTimezone()));
        if (request.getCity() != null) race.setCity(request.getCity());
        if (request.getCountry() != null) race.setCountry(request.getCountry());
        if (request.getStartLocationLat() != null) race.setStartLocationLat(request.getStartLocationLat());
        if (request.getStartLocationLng() != null) race.setStartLocationLng(request.getStartLocationLng());
        if (request.getFinishLocationLat() != null) race.setFinishLocationLat(request.getFinishLocationLat());
        if (request.getFinishLocationLng() != null) race.setFinishLocationLng(request.getFinishLocationLng());
        if (request.getRaceDate() != null) race.setRaceDate(request.getRaceDate());
        if (request.getStartTime() != null) race.setStartTime(request.getStartTime());
        if (request.getRegistrationOpens() != null) race.setRegistrationOpens(request.getRegistrationOpens());
        if (request.getRegistrationCloses() != null) race.setRegistrationCloses(request.getRegistrationCloses());
        if (request.getDistanceKm() != null) race.setDistanceKm(request.getDistanceKm());
        if (request.getMaxParticipants() != null) race.setMaxParticipants(request.getMaxParticipants());
        if (request.getRegistrationFee() != null) race.setRegistrationFee(request.getRegistrationFee());
        if (request.getCurrency() != null) race.setCurrency(request.getCurrency());
        if (request.getBannerImageUrl() != null) race.setBannerImageUrl(request.getBannerImageUrl());
        if (request.getLogoUrl() != null) race.setLogoUrl(request.getLogoUrl());
        if (request.getPosterUrl() != null) race.setPosterUrl(request.getPosterUrl());
        if (request.getEarlyBirdEndsAt() != null) race.setEarlyBirdEndsAt(request.getEarlyBirdEndsAt());
        if (request.getEarlyBirdFee() != null) race.setEarlyBirdFee(request.getEarlyBirdFee());
        if (request.getTeamFee() != null) race.setTeamFee(request.getTeamFee());
        if (request.getBibPrefix() != null) race.setBibPrefix(request.getBibPrefix());
        if (request.getBibWidth() != null) race.setBibWidth(request.getBibWidth());
        if (request.getMedalPlaces() != null) race.setMedalPlaces(request.getMedalPlaces());
        if (request.getBibTemplate() != null) race.setBibTemplate(request.getBibTemplate());
        if (request.getBibAccentColor() != null) race.setBibAccentColor(request.getBibAccentColor());
        if (request.getIsPublicRegistration() != null) race.setIsPublicRegistration(request.getIsPublicRegistration());
        if (request.getRequireMedicalClearance() != null) race.setRequireMedicalClearance(request.getRequireMedicalClearance());
        if (request.getRequireApproval() != null) race.setRequireApproval(request.getRequireApproval());
        if (request.getWaitlistEnabled() != null) race.setWaitlistEnabled(request.getWaitlistEnabled());
        if (request.getRequireWaiver() != null) race.setRequireWaiver(request.getRequireWaiver());
        if (request.getWaiverVersion() != null) race.setWaiverVersion(request.getWaiverVersion());
        if (request.getWaiverText() != null) race.setWaiverText(request.getWaiverText());
        if (Boolean.TRUE.equals(race.getRequireWaiver())
            && (race.getWaiverText() == null || race.getWaiverText().isBlank())) {
            throw new ApiException("Waiver text is required when a waiver is enforced");
        }
    }

    private RaceCategory toCategoryEntity(Race race, RaceCategoryRequest request) {
        return RaceCategory.builder()
            .race(race)
            .name(request.getName())
            .description(request.getDescription())
            .minAge(request.getMinAge())
            .maxAge(request.getMaxAge())
            .gender(request.getGender())
            .bibPrefix(request.getBibPrefix())
            .maxParticipants(request.getMaxParticipants())
            .registrationFee(request.getRegistrationFee())
            .earlyBirdFee(request.getEarlyBirdFee())
            .teamFee(request.getTeamFee())
            .build();
    }

    private Race.RaceType parseRaceType(String input) {
        if (input == null || input.isBlank()) {
            throw new ApiException("Race type is required");
        }
        String normalized = input.trim().toUpperCase(Locale.ROOT)
            .replace('-', '_')
            .replace(' ', '_');

        if ("10K".equalsIgnoreCase(input)) {
            return Race.RaceType.TEN_K;
        }
        if ("5K".equalsIgnoreCase(input)) {
            return Race.RaceType.FIVE_K;
        }

        try {
            return Race.RaceType.valueOf(normalized);
        } catch (IllegalArgumentException ex) {
            throw new ApiException("Invalid race type: " + input);
        }
    }

    private Race.RaceStatus parseRaceStatus(String input) {
        if (input == null || input.isBlank()) {
            throw new ApiException("Status is required");
        }
        try {
            return Race.RaceStatus.valueOf(input.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            throw new ApiException("Invalid race status: " + input);
        }
    }

    private Race.RaceStatus parseRaceStatusNullable(String input) {
        if (input == null || input.isBlank()) {
            return null;
        }
        return parseRaceStatus(input);
    }
}
