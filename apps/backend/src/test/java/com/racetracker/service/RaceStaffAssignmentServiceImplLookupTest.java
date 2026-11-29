package com.racetracker.service;

import com.racetracker.dto.staff.RaceStaffMemberDto;
import com.racetracker.dto.staff.StaffCandidateDto;
import com.racetracker.exception.ApiException;
import com.racetracker.exception.ResourceNotFoundException;
import com.racetracker.model.Race;
import com.racetracker.model.RaceStaffAssignment;
import com.racetracker.model.User;
import com.racetracker.repository.RaceRepository;
import com.racetracker.repository.RaceStaffAssignmentRepository;
import com.racetracker.repository.UserRepository;
import com.racetracker.security.RaceAccessGuard;
import com.racetracker.service.impl.RaceStaffAssignmentServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.security.access.AccessDeniedException;

import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class RaceStaffAssignmentServiceImplLookupTest {

    private static final String RACE_ADMIN_EMAIL = "organiser@example.com";
    private static final String SUPER_ADMIN_EMAIL = "root@example.com";

    @Mock UserRepository userRepository;
    @Mock RaceRepository raceRepository;
    @Mock RaceStaffAssignmentRepository assignmentRepository;
    @Mock AuditEventService auditEventService;
    @Mock RaceAccessGuard raceAccessGuard;

    private RaceStaffAssignmentServiceImpl service;
    private final UUID raceId = UUID.randomUUID();
    private Race race;

    @BeforeEach
    void setUp() {
        service = new RaceStaffAssignmentServiceImpl(userRepository, raceRepository, assignmentRepository,
            auditEventService, raceAccessGuard);
        race = Race.builder().id(raceId).admins(new HashSet<>()).build();
        when(raceRepository.findById(raceId)).thenReturn(Optional.of(race));
        when(userRepository.findByEmailIgnoreCase(RACE_ADMIN_EMAIL)).thenReturn(Optional.of(user(User.UserRole.RACE_ADMIN, RACE_ADMIN_EMAIL)));
        when(userRepository.findByEmailIgnoreCase(SUPER_ADMIN_EMAIL)).thenReturn(Optional.of(user(User.UserRole.SUPER_ADMIN, SUPER_ADMIN_EMAIL)));
    }

    @Test
    void raceAdminFindsAVerifiedOfficialAndSeesWhetherTheyAreAssigned() {
        User official = user(User.UserRole.OFFICIAL, "official@example.com");
        when(userRepository.findByEmailIgnoreCase("Official@Example.com")).thenReturn(Optional.of(official));
        when(assignmentRepository.findFirstByRaceIdAndUserIdAndActiveTrue(raceId, official.getId()))
            .thenReturn(Optional.of(new RaceStaffAssignment()));

        StaffCandidateDto candidate = service.lookup(raceId, "  Official@Example.com ", RACE_ADMIN_EMAIL);

        assertThat(candidate.userId()).isEqualTo(official.getId());
        assertThat(candidate.role()).isEqualTo(User.UserRole.OFFICIAL);
        assertThat(candidate.assignedToRace()).isTrue();
        verify(userRepository).findByEmailIgnoreCase("Official@Example.com");
        verify(raceAccessGuard).assertCanManage(any(Race.class), any(User.class));
    }

    @Test
    void raceAdminCannotLookUpAthletesOrOtherRaceAdmins() {
        stored(User.UserRole.ATHLETE, "athlete@example.com");
        stored(User.UserRole.RACE_ADMIN, "other-admin@example.com");

        assertThatThrownBy(() -> service.lookup(raceId, "athlete@example.com", RACE_ADMIN_EMAIL))
            .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.lookup(raceId, "other-admin@example.com", RACE_ADMIN_EMAIL))
            .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void superAdminCanLookUpAthletesToPromoteAndRaceAdminsToAdd() {
        User athlete = stored(User.UserRole.ATHLETE, "athlete@example.com");
        User coAdmin = stored(User.UserRole.RACE_ADMIN, "co-admin@example.com");
        race.setAdmins(new HashSet<>(Set.of(coAdmin)));

        assertThat(service.lookup(raceId, "athlete@example.com", SUPER_ADMIN_EMAIL).userId()).isEqualTo(athlete.getId());
        StaffCandidateDto admin = service.lookup(raceId, "co-admin@example.com", SUPER_ADMIN_EMAIL);
        assertThat(admin.role()).isEqualTo(User.UserRole.RACE_ADMIN);
        assertThat(admin.assignedToRace()).isTrue();
    }

    @Test
    void superAdminsAndUnverifiedOrInactiveAccountsAreNeverReturned() {
        stored(User.UserRole.SUPER_ADMIN, "another-root@example.com");
        User unverified = stored(User.UserRole.OFFICIAL, "unverified@example.com");
        unverified.setEmailVerified(false);
        User inactive = stored(User.UserRole.VOLUNTEER, "inactive@example.com");
        inactive.setIsActive(false);

        for (String email : List.of("another-root@example.com", "unverified@example.com", "inactive@example.com", "nobody@example.com")) {
            assertThatThrownBy(() -> service.lookup(raceId, email, SUPER_ADMIN_EMAIL))
                .as(email)
                .isInstanceOf(ResourceNotFoundException.class);
        }
    }

    @Test
    void blankEmailIsRejected() {
        assertThatThrownBy(() -> service.lookup(raceId, "  ", RACE_ADMIN_EMAIL))
            .isInstanceOf(ApiException.class)
            .extracting("code").isEqualTo("STAFF_LOOKUP_EMAIL_REQUIRED");
    }

    @Test
    void lookupHonoursTheRaceGuard() {
        stored(User.UserRole.OFFICIAL, "official@example.com");
        doThrow(new AccessDeniedException("no")).when(raceAccessGuard).assertCanManage(any(Race.class), any(User.class));

        assertThatThrownBy(() -> service.lookup(raceId, "official@example.com", RACE_ADMIN_EMAIL))
            .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void listReturnsActiveStaffWithTheirDetails() {
        User volunteer = user(User.UserRole.VOLUNTEER, "volunteer@example.com");
        OffsetDateTime assignedAt = OffsetDateTime.now().minusDays(1);
        RaceStaffAssignment assignment = RaceStaffAssignment.builder()
            .race(race).user(volunteer).staffRole(User.UserRole.VOLUNTEER).active(true).assignedAt(assignedAt).build();
        when(assignmentRepository.findActiveWithUserByRaceId(raceId)).thenReturn(List.of(assignment));

        List<RaceStaffMemberDto> staff = service.list(raceId, RACE_ADMIN_EMAIL);

        assertThat(staff).containsExactly(new RaceStaffMemberDto(volunteer.getId(), "Test", "Person",
            "volunteer@example.com", User.UserRole.VOLUNTEER, assignedAt));
    }

    @Test
    void listIsLimitedToRaceManagers() {
        when(userRepository.findByEmailIgnoreCase("official@example.com"))
            .thenReturn(Optional.of(user(User.UserRole.OFFICIAL, "official@example.com")));

        assertThatThrownBy(() -> service.list(raceId, "official@example.com"))
            .isInstanceOf(AccessDeniedException.class);
    }

    private User stored(User.UserRole role, String email) {
        User user = user(role, email);
        when(userRepository.findByEmailIgnoreCase(email)).thenReturn(Optional.of(user));
        return user;
    }

    private static User user(User.UserRole role, String email) {
        return User.builder()
            .id(UUID.randomUUID())
            .email(email)
            .firstName("Test")
            .lastName("Person")
            .role(role)
            .isActive(true)
            .emailVerified(true)
            .build();
    }
}
