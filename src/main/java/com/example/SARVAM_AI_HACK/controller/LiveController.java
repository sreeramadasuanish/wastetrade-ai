package com.example.SARVAM_AI_HACK.controller;

import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import com.example.SARVAM_AI_HACK.security.JwtService;
import com.example.SARVAM_AI_HACK.service.LiveUpdates;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequiredArgsConstructor
@ConditionalOnProperty(name = "live.evaluation", havingValue = "true")
public class LiveController {
    private final LiveUpdates live;
    private final JwtService jwt;
    private final com.example.SARVAM_AI_HACK.service.CalendarActivity activity;

    // The authentication filter supplies X-Market-Clock. A rollover probe needs no inventory snapshot.
    @GetMapping(value = "/api/v1/live/calendar", params = "clockOnly=true")
    @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    public void clock(HttpServletResponse response) {
        response.setHeader("Cache-Control","private, no-store");
    }

    @GetMapping("/api/v1/live/calendar")
    public com.example.SARVAM_AI_HACK.service.CalendarActivity.Snapshot calendar(
            @AuthenticationPrincipal AuthenticatedUser user, HttpServletResponse response) {
        response.setHeader("Cache-Control","private, no-store");
        return activity.snapshot(user);
    }

    @GetMapping(value = "/api/v1/live", produces = "text/event-stream")
    public SseEmitter stream(@AuthenticationPrincipal AuthenticatedUser user,
                             @RequestHeader("Authorization") String authorization,
                             HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-store, no-transform");
        response.setHeader("X-Accel-Buffering", "no");
        return live.open(user, jwt.expiration(authorization.substring(7).trim()));
    }
}
