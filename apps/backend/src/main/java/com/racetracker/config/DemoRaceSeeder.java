package com.racetracker.config;

import com.racetracker.dto.checkpoint.CheckpointCreateRequest;
import com.racetracker.dto.participant.ParticipantCreateRequest;
import com.racetracker.dto.race.RaceCategoryDto;
import com.racetracker.dto.race.RaceCategoryRequest;
import com.racetracker.dto.race.RaceCreateRequest;
import com.racetracker.dto.race.RaceDto;
import com.racetracker.dto.staff.RaceStaffAssignmentRequest;
import com.racetracker.model.Race;
import com.racetracker.model.StaffRole;
import com.racetracker.model.User;
import com.racetracker.repository.RaceRepository;
import com.racetracker.repository.RaceStaffAssignmentRepository;
import com.racetracker.repository.UserRepository;
import com.racetracker.service.CheckpointService;
import com.racetracker.service.ParticipantService;
import com.racetracker.service.RaceService;
import com.racetracker.service.RaceStaffAssignmentService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.Profile;
import org.springframework.context.event.EventListener;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Slf4j
@Component
@Profile("dev")
@ConditionalOnProperty(name = "racetracker.seed.demo-race.enabled", havingValue = "true")
public class DemoRaceSeeder {

    static final String DEMO_RACE_NAME = "Demo City 10K";
    static final String OPEN_CATEGORY = "Open";
    static final String MASTERS_CATEGORY = "Masters 40+";

    private static final ZoneId ZONE = ZoneId.of("Africa/Johannesburg");

    private static final List<DemoCheckpoint> CHECKPOINTS = List.of(
        new DemoCheckpoint("Start", "START", "0", "-26.158000", "28.030000", true, true),
        new DemoCheckpoint("5 km split", "INTERMEDIATE", "5", "-26.145000", "28.005000", true, false),
        new DemoCheckpoint("Water station", "WATER_STATION", "7.5", "-26.152000", "28.015000", false, true),
        new DemoCheckpoint("Finish", "FINISH", "10", "-26.158500", "28.030500", true, true)
    );

    private static final List<DemoRunner> RUNNERS = List.of(
        new DemoRunner("Thandiwe", "Nkosi", "FEMALE", 1996, OPEN_CATEGORY, "Soweto Striders"),
        new DemoRunner("Sipho", "Dlamini", "MALE", 1992, OPEN_CATEGORY, "Soweto Striders"),
        new DemoRunner("Amelia", "van der Merwe", "FEMALE", 2000, OPEN_CATEGORY, null),
        new DemoRunner("Tendai", "Moyo", "MALE", 1998, OPEN_CATEGORY, "Harare Harriers"),
        new DemoRunner("Fatima", "Patel", "FEMALE", 1994, OPEN_CATEGORY, null),
        new DemoRunner("Jean", "Mbeki", "MALE", 2001, OPEN_CATEGORY, "Rand Road Runners"),
        new DemoRunner("Lerato", "Mokoena", "FEMALE", 1990, OPEN_CATEGORY, "Rand Road Runners"),
        new DemoRunner("Pedro", "Santos", "MALE", 1995, OPEN_CATEGORY, null),
        new DemoRunner("Grace", "Ochieng", "FEMALE", 1978, MASTERS_CATEGORY, "Harare Harriers"),
        new DemoRunner("Johan", "Botha", "MALE", 1972, MASTERS_CATEGORY, null),
        new DemoRunner("Nomsa", "Khumalo", "FEMALE", 1980, MASTERS_CATEGORY, "Soweto Striders"),
        new DemoRunner("Farai", "Chikwanha", "MALE", 1975, MASTERS_CATEGORY, "Harare Harriers")
    );

    private final RaceRepository raceRepository;
    private final UserRepository userRepository;
    private final RaceStaffAssignmentRepository staffAssignmentRepository;
    private final RaceService raceService;
    private final CheckpointService checkpointService;
    private final ParticipantService participantService;
    private final RaceStaffAssignmentService staffAssignmentService;
    private final UserDetailsService userDetailsService;
    private final TransactionTemplate transactionTemplate;
    private final String raceAdminEmail;
    private final String officialEmail;
    private final String volunteerEmail;

    public DemoRaceSeeder(
        RaceRepository raceRepository,
        UserRepository userRepository,
        RaceStaffAssignmentRepository staffAssignmentRepository,
        RaceService raceService,
        CheckpointService checkpointService,
        ParticipantService participantService,
        RaceStaffAssignmentService staffAssignmentService,
        UserDetailsService userDetailsService,
        TransactionTemplate transactionTemplate,
        @Value("${racetracker.seed.local-users.race-admin-email:}") String raceAdminEmail,
        @Value("${racetracker.seed.local-users.official-email:}") String officialEmail,
        @Value("${racetracker.seed.local-users.volunteer-email:}") String volunteerEmail
    ) {
        this.raceRepository = raceRepository;
        this.userRepository = userRepository;
        this.staffAssignmentRepository = staffAssignmentRepository;
        this.raceService = raceService;
        this.checkpointService = checkpointService;
        this.participantService = participantService;
        this.staffAssignmentService = staffAssignmentService;
        this.userDetailsService = userDetailsService;
        this.transactionTemplate = transactionTemplate;
        this.raceAdminEmail = raceAdminEmail;
        this.officialEmail = officialEmail;
        this.volunteerEmail = volunteerEmail;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void seed() {
        String adminEmail = DataInitializer.DEFAULT_ADMIN_EMAIL;
        if (userRepository.findByEmailIgnoreCase(adminEmail).isEmpty()) {
            log.warn("Demo race not seeded: the default admin account does not exist");
            return;
        }

        SecurityContext previous = SecurityContextHolder.getContext();
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        UserDetails admin = userDetailsService.loadUserByUsername(adminEmail);
        context.setAuthentication(new UsernamePasswordAuthenticationToken(admin, null, admin.getAuthorities()));
        SecurityContextHolder.setContext(context);
        try {
            transactionTemplate.executeWithoutResult(status -> {
                UUID raceId = raceRepository.findFirstByNameOrderByCreatedAtAsc(DEMO_RACE_NAME)
                    .map(Race::getId)
                    .orElseGet(this::createDemoRace);
                assignRaceAdmin(raceId, adminEmail);
                assignStaff(raceId, officialEmail, StaffRole.OFFICIAL, adminEmail);
                assignStaff(raceId, volunteerEmail, StaffRole.VOLUNTEER, adminEmail);
            });
        } finally {
            SecurityContextHolder.setContext(previous);
        }
    }

    private UUID createDemoRace() {
        LocalDate raceDate = LocalDate.now(ZONE).plusDays(14);
        RaceCreateRequest request = new RaceCreateRequest();
        request.setName(DEMO_RACE_NAME);
        request.setDescription("Sample race created by the dev profile so every role has data to work with.");
        request.setRaceType(Race.RaceType.TEN_K.name());
        request.setTimezone(ZONE.getId());
        request.setCity("Johannesburg");
        request.setCountry("South Africa");
        request.setStartLocationLat(new BigDecimal("-26.158000"));
        request.setStartLocationLng(new BigDecimal("28.030000"));
        request.setFinishLocationLat(new BigDecimal("-26.158500"));
        request.setFinishLocationLng(new BigDecimal("28.030500"));
        request.setRaceDate(raceDate);
        request.setStartTime(LocalTime.of(7, 0));
        request.setRegistrationOpens(OffsetDateTime.now(ZONE).minusDays(7));
        request.setRegistrationCloses(raceDate.minusDays(1).atTime(20, 0).atZone(ZONE).toOffsetDateTime());
        request.setDistanceKm(BigDecimal.TEN);
        request.setMaxParticipants(500);
        request.setIsPublicRegistration(true);
        request.setCategories(List.of(
            category(OPEN_CATEGORY, null),
            category(MASTERS_CATEGORY, 40)
        ));

        RaceDto race = raceService.create(request);
        raceService.updateStatus(race.getId(), Race.RaceStatus.REGISTRATION_OPEN.name(), null);

        for (int index = 0; index < CHECKPOINTS.size(); index++) {
            checkpointService.create(race.getId(), CHECKPOINTS.get(index).toRequest(index));
        }

        Map<String, UUID> categoryIds = race.getCategories().stream()
            .collect(Collectors.toMap(RaceCategoryDto::getName, RaceCategoryDto::getId));
        for (int index = 0; index < RUNNERS.size(); index++) {
            DemoRunner runner = RUNNERS.get(index);
            participantService.create(race.getId(), runner.toRequest(index + 1, categoryIds.get(runner.category())));
        }

        log.info("Seeded demo race '{}' with {} checkpoints and {} participants",
            DEMO_RACE_NAME, CHECKPOINTS.size(), RUNNERS.size());
        return race.getId();
    }

    private void assignRaceAdmin(UUID raceId, String actorEmail) {
        if (raceAdminEmail == null || raceAdminEmail.isBlank()) {
            return;
        }
        userRepository.findByEmailIgnoreCase(raceAdminEmail.trim())
            .filter(user -> user.getRole() == User.UserRole.RACE_ADMIN)
            .ifPresent(user -> {
                Race race = raceRepository.findById(raceId).orElseThrow();
                boolean assigned = race.getAdmins().stream().anyMatch(admin -> admin.getId().equals(user.getId()));
                if (!assigned) {
                    raceService.assignAdmin(raceId, user.getId(), actorEmail);
                }
            });
    }

    private void assignStaff(UUID raceId, String email, StaffRole role, String actorEmail) {
        if (email == null || email.isBlank()) {
            return;
        }
        userRepository.findByEmailIgnoreCase(email.trim())
            .filter(user -> user.getRole() == role.toUserRole())
            .filter(user -> staffAssignmentRepository.findFirstByRaceIdAndUserIdAndActiveTrue(raceId, user.getId()).isEmpty())
            .ifPresent(user -> {
                RaceStaffAssignmentRequest request = new RaceStaffAssignmentRequest();
                request.setUserId(user.getId());
                request.setRole(role);
                staffAssignmentService.assign(raceId, request, actorEmail);
            });
    }

    private static RaceCategoryRequest category(String name, Integer minAge) {
        RaceCategoryRequest category = new RaceCategoryRequest();
        category.setName(name);
        category.setGender("ANY");
        category.setMinAge(minAge);
        return category;
    }

    private record DemoCheckpoint(String name, String type, String distanceKm, String latitude, String longitude,
                                  boolean rfid, boolean qr) {
        CheckpointCreateRequest toRequest(int orderIndex) {
            CheckpointCreateRequest request = new CheckpointCreateRequest();
            request.setName(name);
            request.setCheckpointType(type);
            request.setDistanceFromStartKm(new BigDecimal(distanceKm));
            request.setLatitude(new BigDecimal(latitude));
            request.setLongitude(new BigDecimal(longitude));
            request.setOrderIndex(orderIndex);
            request.setHasRfidReader(rfid);
            request.setHasQrScanner(qr);
            return request;
        }
    }

    private record DemoRunner(String firstName, String lastName, String gender, int birthYear, String category,
                              String clubName) {
        ParticipantCreateRequest toRequest(int number, UUID categoryId) {
            ParticipantCreateRequest request = new ParticipantCreateRequest();
            request.setCategoryId(categoryId);
            request.setFirstName(firstName);
            request.setLastName(lastName);
            request.setEmail(String.format("demo.runner%02d@example.com", number));
            request.setGender(gender);
            request.setDateOfBirth(LocalDate.of(birthYear, 3, number));
            request.setClubName(clubName);
            request.setRfidTag(String.format("E28011700000000000%06d", number));
            request.setRegistrationSource("DEMO_SEED");
            return request;
        }
    }
}
