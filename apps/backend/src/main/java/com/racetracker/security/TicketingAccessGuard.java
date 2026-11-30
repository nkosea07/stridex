package com.racetracker.security;

import com.racetracker.exception.UnauthorizedException;
import com.racetracker.model.EventStaff;
import com.racetracker.model.Race;
import com.racetracker.model.TicketedEvent;
import com.racetracker.model.User;
import com.racetracker.repository.EventStaffRepository;
import com.racetracker.repository.UserRepository;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;

import java.util.EnumSet;
import java.util.Set;

@Component
public class TicketingAccessGuard {

    private static final Set<User.UserRole> EVENT_CREATORS = EnumSet.of(User.UserRole.SUPER_ADMIN, User.UserRole.RACE_ADMIN);

    private final UserRepository userRepository;
    private final EventStaffRepository eventStaffRepository;
    private final RaceAccessGuard raceAccessGuard;

    public TicketingAccessGuard(UserRepository userRepository, EventStaffRepository eventStaffRepository,
                                RaceAccessGuard raceAccessGuard) {
        this.userRepository = userRepository;
        this.eventStaffRepository = eventStaffRepository;
        this.raceAccessGuard = raceAccessGuard;
    }

    public User requireActor(String email) {
        if (email == null) {
            throw new UnauthorizedException("Unauthorized");
        }
        return userRepository.findByEmailIgnoreCase(email).orElseThrow(() -> new UnauthorizedException("Unauthorized"));
    }

    public void assertCanCreate(User actor, Race race) {
        if (!EVENT_CREATORS.contains(actor.getRole())) {
            throw new AccessDeniedException("Only super admins and race admins can create events");
        }
        if (race != null) {
            raceAccessGuard.assertCanManage(race, actor);
        }
    }

    public boolean isOwnerOrSuperAdmin(TicketedEvent event, User actor) {
        return actor.getRole() == User.UserRole.SUPER_ADMIN
            || (event.getCreatedBy() != null && event.getCreatedBy().getId().equals(actor.getId()));
    }

    public boolean canManage(TicketedEvent event, User actor) {
        if (isOwnerOrSuperAdmin(event, actor)) {
            return true;
        }
        if (!EVENT_CREATORS.contains(actor.getRole())
            && actor.getRole() != User.UserRole.OFFICIAL && actor.getRole() != User.UserRole.VOLUNTEER) {
            return false;
        }
        if (eventStaffRepository.existsByEventIdAndUserIdAndRole(event.getId(), actor.getId(), EventStaff.Role.MANAGER)) {
            return true;
        }
        if (event.getRace() != null && actor.getRole() == User.UserRole.RACE_ADMIN) {
            try {
                raceAccessGuard.assertCanManage(event.getRace(), actor);
                return true;
            } catch (AccessDeniedException ignored) {
                return false;
            }
        }
        return false;
    }

    public void assertCanManage(TicketedEvent event, User actor) {
        if (!canManage(event, actor)) {
            throw new AccessDeniedException("You do not manage this event");
        }
    }

    public void assertCanScan(TicketedEvent event, User actor) {
        if (canManage(event, actor)) {
            return;
        }
        if (actor.getRole() == User.UserRole.ATHLETE || actor.getRole() == User.UserRole.SPECTATOR
            || !eventStaffRepository.existsByEventIdAndUserId(event.getId(), actor.getId())) {
            throw new AccessDeniedException("You are not assigned to scan at this event");
        }
    }
}
