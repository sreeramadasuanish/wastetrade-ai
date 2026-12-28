package com.example.SARVAM_AI_HACK.controller;

import com.example.SARVAM_AI_HACK.ai.NegotiationAssistant;
import com.example.SARVAM_AI_HACK.ai.ReadingService.Session;
import com.example.SARVAM_AI_HACK.dto.ai.Negotiation.*;
import com.example.SARVAM_AI_HACK.security.*;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/ai/negotiation")
public class NegotiationController {
    private final NegotiationAssistant assistant;
    private final JwtService jwt;

    @PostMapping({"/summary","/suggest"})
    public ResponseEntity<Preview> preview(@Valid @RequestBody Request request,
            @AuthenticationPrincipal AuthenticatedUser principal, @RequestHeader(HttpHeaders.AUTHORIZATION) String bearer,
            jakarta.servlet.http.HttpServletRequest http) {
        var session=new Session(principal,jwt.expiration(bearer.substring(7)));
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL,"private, no-store")
                .body(assistant.generate(request,session,http.getServletPath().endsWith("/summary")));
    }

    @PostMapping("/review")
    public ResponseEntity<Void> review(@Valid @RequestBody Request request,
            @RequestParam String snapshot,@RequestParam boolean summary,
            @AuthenticationPrincipal AuthenticatedUser principal,@RequestHeader(HttpHeaders.AUTHORIZATION) String bearer) {
        assistant.review(request,new Session(principal,jwt.expiration(bearer.substring(7))),snapshot,summary);
        return ResponseEntity.noContent().build();
    }
}
