package com.racetracker.service;

import com.racetracker.dto.staff.RaceStaffAssignmentDto;
import com.racetracker.dto.staff.RaceStaffAssignmentRequest;
import com.racetracker.dto.staff.RaceStaffMemberDto;
import com.racetracker.dto.staff.StaffCandidateDto;
import com.racetracker.model.StaffRole;

import java.util.List;
import java.util.UUID;

public interface RaceStaffAssignmentService {
    void promote(UUID userId, StaffRole role, String actorEmail);
    RaceStaffAssignmentDto assign(UUID raceId, RaceStaffAssignmentRequest request, String actorEmail);
    void revoke(UUID raceId, UUID userId, String actorEmail);
    List<RaceStaffMemberDto> list(UUID raceId, String actorEmail);
    StaffCandidateDto lookup(UUID raceId, String email, String actorEmail);
}
