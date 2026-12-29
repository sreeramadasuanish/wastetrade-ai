package com.example.SARVAM_AI_HACK.controller;

import com.example.SARVAM_AI_HACK.dto.dashboard.DashboardResponse;
import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import com.example.SARVAM_AI_HACK.service.DashboardService;
import com.example.SARVAM_AI_HACK.service.BusinessReports;
import org.springframework.web.bind.annotation.RequestParam;
import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/dashboard")
@RequiredArgsConstructor
public class DashboardController {

    private final DashboardService dashboardService;
    private final BusinessReports reports;

    @GetMapping("/reports")
    public ResponseEntity<BusinessReports.Snapshot> report(@AuthenticationPrincipal AuthenticatedUser principal,
            @RequestParam BusinessReports.Role role, @RequestParam BusinessReports.Kind kind,
            @RequestParam(required=false) LocalDate from, @RequestParam(required=false) LocalDate to) {
        return ResponseEntity.ok().header("Cache-Control","private, no-store")
                .body(reports.preview(principal,role,kind,from,to));
    }

    @GetMapping
    public ResponseEntity<DashboardResponse> getDashboard(
            @AuthenticationPrincipal AuthenticatedUser principal
    ) {
        return ResponseEntity.ok(dashboardService.getDashboard(principal));
    }
}
