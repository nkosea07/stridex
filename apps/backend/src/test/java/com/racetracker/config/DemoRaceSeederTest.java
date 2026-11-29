package com.racetracker.config;

import com.racetracker.dto.checkpoint.CheckpointCreateRequest;
import com.racetracker.dto.participant.ParticipantCreateRequest;
import com.racetracker.dto.race.RaceCategoryDto;
import com.racetracker.dto.race.RaceCreateRequest;
import com.racetracker.dto.race.RaceDto;
import com.racetracker.dto.staff.RaceStaffAssignmentRequest;
import com.racetracker.model.Race;
import com.racetracker.model.RaceStaffAssignment;
import com.racetracker.model.StaffRole;
import com.racetracker.model.User;
import com.racetracker.repository.RaceRepository;
import com.racetracker.repository.RaceStaffAssignmentRepository;
import com.racetracker.repository.UserRepository;
import com.racetracker.service.CheckpointService;
import com.racetracker.service.ParticipantService;
import com.racetracker.service.RaceService;
import com.racetracker.service.RaceStaffAssignmentService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class DemoRaceSeederTest {

    private static final String RACE_ADMIN = "race-admin@example.com";
    private static final String OFFICIAL = "official@example.com";
    private static final String VOLUNTEER = "volunteer@example.com";

    @Mock RaceRepository raceRepository;
    @Mock UserRepository userRepository;
    @Mock RaceStaffAssignmentRepository staffAssignmentRepository;
    @Mock RaceService raceService;
    @Mock CheckpointService checkpointService;
    @Mock ParticipantService participantService;
    @Mock RaceStaffAssignmentService staffAssignmentService;
    @Mock UserDetailsService userDetailsService;
    @Mock PlatformTransactionManager transactionManager;

    private final UUID raceId = UUID.randomUUID();
    private final User raceAdmin = user(User.UserRole.RACE_ADMIN);
    private final User official = user(User.UserRole.OFFICIAL);
    private final User volunteer = user(User.UserRole.VOLUNTEER);
    private Race race;

    @BeforeEach
    void setUp() {
        when(transactionManager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        when(userRepository.findByEmailIgnoreCase(DataInitializer.DEFAULT_ADMIN_EMAIL)).thenReturn(Optional.of(user(User.UserRole.SUPER_ADMIN)));
        when(userDetailsService.loadUserByUsername(DataInitializer.DEFAULT_ADMIN_EMAIL)).thenReturn(
            org.springframework.security.core.userdetails.User.withUsername(DataInitializer.DEFAULT_ADMIN_EMAIL)
                .password("unused").roles("SUPER_ADMIN").build());
        when(userRepository.findByEmailIgnoreCase(RACE_ADMIN)).thenReturn(Optional.of(raceAdmin));
        when(userRepository.findByEmailIgnoreCase(OFFICIAL)).thenReturn(Optional.of(official));
        when(userRepository.findByEmailIgnoreCase(VOLUNTEER)).thenReturn(Optional.of(volunteer));

        race = Race.builder().id(raceId).name(DemoRaceSeeder.DEMO_RACE_NAME).admins(new HashSet<>()).build();
        when(raceRepository.findById(raceId)).thenReturn(Optional.of(race));
    }

    @Test
    void createsTheDemoRaceWithCheckpointsParticipantsAndStaff() {
        when(raceRepository.findFirstByNameOrderByCreatedAtAsc(DemoRaceSeeder.DEMO_RACE_NAME)).thenReturn(Optional.empty());
        RaceDto created = new RaceDto();
        created.setId(raceId);
        created.setCategories(List.of(category(DemoRaceSeeder.OPEN_CATEGORY), category(DemoRaceSeeder.MASTERS_CATEGORY)));
        when(raceService.create(any(RaceCreateRequest.class))).thenReturn(created);

        seeder().seed();

        ArgumentCaptor<RaceCreateRequest> raceRequest = ArgumentCaptor.forClass(RaceCreateRequest.class);
        verify(raceService).create(raceRequest.capture());
        assertThat(raceRequest.getValue().getIsPublicRegistration()).isTrue();
        assertThat(raceRequest.getValue().getRaceDate()).isAfter(java.time.LocalDate.now());
        verify(raceService).updateStatus(raceId, "REGISTRATION_OPEN", null);
        verify(checkpointService, times(4)).create(eq(raceId), any(CheckpointCreateRequest.class));

        ArgumentCaptor<ParticipantCreateRequest> participants = ArgumentCaptor.forClass(ParticipantCreateRequest.class);
        verify(participantService, times(12)).create(eq(raceId), participants.capture());
        assertThat(participants.getAllValues()).allSatisfy(request -> {
            assertThat(request.getCategoryId()).isNotNull();
            assertThat(request.getEmail()).endsWith("@example.com");
        });
        assertThat(participants.getAllValues()).extracting(ParticipantCreateRequest::getRfidTag).doesNotHaveDuplicates();

        verify(raceService).assignAdmin(raceId, raceAdmin.getId(), DataInitializer.DEFAULT_ADMIN_EMAIL);
        ArgumentCaptor<RaceStaffAssignmentRequest> staff = ArgumentCaptor.forClass(RaceStaffAssignmentRequest.class);
        verify(staffAssignmentService, times(2)).assign(eq(raceId), staff.capture(), eq(DataInitializer.DEFAULT_ADMIN_EMAIL));
        assertThat(staff.getAllValues()).extracting(RaceStaffAssignmentRequest::getRole)
            .containsExactly(StaffRole.OFFICIAL, StaffRole.VOLUNTEER);
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
    }

    @Test
    void leavesAnExistingDemoRaceAndExistingAssignmentsAlone() {
        when(raceRepository.findFirstByNameOrderByCreatedAtAsc(DemoRaceSeeder.DEMO_RACE_NAME)).thenReturn(Optional.of(race));
        race.setAdmins(new HashSet<>(Set.of(raceAdmin)));
        when(staffAssignmentRepository.findFirstByRaceIdAndUserIdAndActiveTrue(eq(raceId), any()))
            .thenReturn(Optional.of(new RaceStaffAssignment()));

        seeder().seed();

        verify(raceService, never()).create(any());
        verifyNoInteractions(checkpointService, participantService, staffAssignmentService);
        verify(raceService, never()).assignAdmin(any(), any(), anyString());
    }

    @Test
    void skipsSeedingWhenTheDefaultAdminIsMissing() {
        when(userRepository.findByEmailIgnoreCase(DataInitializer.DEFAULT_ADMIN_EMAIL)).thenReturn(Optional.empty());

        seeder().seed();

        verifyNoInteractions(raceService, checkpointService, participantService, staffAssignmentService);
    }

    private DemoRaceSeeder seeder() {
        return new DemoRaceSeeder(raceRepository, userRepository, staffAssignmentRepository, raceService,
            checkpointService, participantService, staffAssignmentService, userDetailsService,
            new TransactionTemplate(transactionManager), RACE_ADMIN, OFFICIAL, VOLUNTEER);
    }

    private static User user(User.UserRole role) {
        return User.builder().id(UUID.randomUUID()).role(role).email(role.name().toLowerCase() + "@example.com").build();
    }

    private static RaceCategoryDto category(String name) {
        RaceCategoryDto category = new RaceCategoryDto();
        category.setId(UUID.randomUUID());
        category.setName(name);
        return category;
    }
}
