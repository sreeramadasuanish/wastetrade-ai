package com.example.SARVAM_AI_HACK.controller;

import com.example.SARVAM_AI_HACK.dto.common.ConfirmRequest;
import com.example.SARVAM_AI_HACK.dto.common.PageResponse;
import com.example.SARVAM_AI_HACK.dto.requirement.RequirementRequest;
import com.example.SARVAM_AI_HACK.dto.requirement.RequirementResponse;
import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import com.example.SARVAM_AI_HACK.service.RequirementService;
import jakarta.validation.Valid;
import com.example.SARVAM_AI_HACK.service.CalendarActivity;
import lombok.RequiredArgsConstructor;
import com.example.SARVAM_AI_HACK.service.EditorRecovery;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/requirements")
@RequiredArgsConstructor
public class RequirementController {

    private final CalendarActivity activity;
    private final EditorRecovery recovery;
    private final RequirementService requirementService;

    @PostMapping
    public ResponseEntity<RequirementResponse> createDraft(
            @AuthenticationPrincipal AuthenticatedUser principal,
            @RequestParam(required = false) UUID recoveryVersion,
            @RequestParam(defaultValue = "false") boolean leaving,
            @Valid @RequestBody RequirementRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(recovery.save(principal, "requirement", null, recoveryVersion, leaving, request,
                        () -> requirementService.createDraft(principal, request), RequirementResponse::id,
                        savedId -> requirementService.getRequirement(savedId, principal)));
    }

    @GetMapping
    public ResponseEntity<?> getMyRequirements(
            @RequestParam(defaultValue = "false") boolean withCalendar,
            @AuthenticationPrincipal AuthenticatedUser principal,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "12") int size,
            @RequestParam java.util.Map<String,String> filters
    ) {
        return ResponseEntity.ok(activity.attach(requirementService.getMyRequirements(principal, page, size, filters),withCalendar,principal));
    }

    @GetMapping("/{id}")
    public ResponseEntity<RequirementResponse> getRequirement(
            @PathVariable UUID id,
            @AuthenticationPrincipal AuthenticatedUser principal
    ) {
        return ResponseEntity.ok(requirementService.getRequirement(id, principal));
    }

    @PutMapping("/{id}")
    public ResponseEntity<RequirementResponse> updateRequirement(
            @PathVariable UUID id,
            @AuthenticationPrincipal AuthenticatedUser principal,
            @RequestParam(required = false) UUID recoveryVersion,
            @RequestParam(defaultValue = "false") boolean leaving,
            @Valid @RequestBody RequirementRequest request
    ) {
        return ResponseEntity.ok(recovery.save(principal, "requirement", id, recoveryVersion, leaving, request,
                () -> requirementService.updateRequirement(id, principal, request), RequirementResponse::id,
                savedId -> requirementService.getRequirement(savedId, principal)));
    }

    @PostMapping("/{id}/publish")
    public ResponseEntity<RequirementResponse> publishRequirement(
            @PathVariable UUID id,
            @AuthenticationPrincipal AuthenticatedUser principal,
            @Valid @RequestBody ConfirmRequest request
    ) {
        return ResponseEntity.ok(requirementService.publishRequirement(id, principal));
    }

    @PostMapping("/{id}/close")
    public ResponseEntity<RequirementResponse> closeRequirement(
            @PathVariable UUID id,
            @AuthenticationPrincipal AuthenticatedUser principal
    ) {
        return ResponseEntity.ok(requirementService.closeRequirement(id, principal));
    }
}
