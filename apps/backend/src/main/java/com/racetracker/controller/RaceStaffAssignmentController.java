package com.racetracker.controller;

import com.racetracker.dto.auth.ApiMessageResponse;
import com.racetracker.dto.staff.RaceStaffAssignmentDto;
import com.racetracker.dto.staff.RaceStaffAssignmentRequest;
import com.racetracker.dto.staff.RaceStaffMemberDto;
import com.racetracker.dto.staff.StaffCandidateDto;
import com.racetracker.dto.staff.StaffPromotionRequest;
import com.racetracker.security.RaceAccessGuard;
import com.racetracker.service.RaceStaffAssignmentService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/v${racetracker.api.version}")
public class RaceStaffAssignmentController {

    private final RaceStaffAssignmentService assignmentService;
    private final RaceAccessGuard raceAccessGuard;

    public RaceStaffAssignmentController(
        RaceStaffAssignmentService assignmentService,
        RaceAccessGuard raceAccessGuard
    ) {
        this.assignmentService = assignmentService;
        this.raceAccessGuard = raceAccessGuard;
    }

    @PostMapping("/staff/users/{userId}/promote")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    public ResponseEntity<ApiMessageResponse> promote(
        @PathVariable UUID userId,
        @Valid @RequestBody StaffPromotionRequest request,
        Authentication authentication
    ) {
        assignmentService.promote(userId, request.getRole(), authentication.getName());
        return ResponseEntity.ok(new ApiMessageResponse("Staff role promoted"));
    }

    @PostMapping("/races/{raceId}/staff")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN', 'RACE_ADMIN')")
    public ResponseEntity<RaceStaffAssignmentDto> assign(
        @PathVariable UUID raceId,
        @Valid @RequestBody RaceStaffAssignmentRequest request,
        Authentication authentication
    ) {
        raceAccessGuard.assertCanManage(raceId);
        return ResponseEntity.ok(assignmentService.assign(raceId, request, authentication.getName()));
    }

    @GetMapping("/races/{raceId}/staff")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN', 'RACE_ADMIN')")
    public ResponseEntity<List<RaceStaffMemberDto>> list(@PathVariable UUID raceId, Authentication authentication) {
        raceAccessGuard.assertCanManage(raceId);
        return ResponseEntity.ok(assignmentService.list(raceId, authentication.getName()));
    }

    @GetMapping("/races/{raceId}/staff/lookup")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN', 'RACE_ADMIN')")
    public ResponseEntity<StaffCandidateDto> lookup(
        @PathVariable UUID raceId,
        @RequestParam(required = false) String email,
        Authentication authentication
    ) {
        raceAccessGuard.assertCanManage(raceId);
        return ResponseEntity.ok(assignmentService.lookup(raceId, email, authentication.getName()));
    }

    @DeleteMapping("/races/{raceId}/staff/{userId}")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN', 'RACE_ADMIN')")
    public ResponseEntity<ApiMessageResponse> revoke(
        @PathVariable UUID raceId,
        @PathVariable UUID userId,
        Authentication authentication
    ) {
        raceAccessGuard.assertCanManage(raceId);
        assignmentService.revoke(raceId, userId, authentication.getName());
        return ResponseEntity.ok(new ApiMessageResponse("Race staff assignment revoked"));
    }
}
