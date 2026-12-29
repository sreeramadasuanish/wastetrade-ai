package com.example.SARVAM_AI_HACK.controller;

import com.example.SARVAM_AI_HACK.ai.ReadingService;
import com.example.SARVAM_AI_HACK.dto.ai.ReadingRequest;
import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import com.example.SARVAM_AI_HACK.security.JwtService;
import jakarta.validation.Valid;
import com.example.SARVAM_AI_HACK.dto.ai.Discovery.*;
import com.example.SARVAM_AI_HACK.service.DiscoveryService;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/ai")
@RequiredArgsConstructor
public class ReadingController {
    private final ReadingService reading;
    private final com.example.SARVAM_AI_HACK.ai.VoiceGateway voice;
    private final JwtService jwt;
    private final DiscoveryService discovery;
    private final com.example.SARVAM_AI_HACK.ai.NegotiationAssistant negotiations;
    private final com.example.SARVAM_AI_HACK.ai.EditorSettings editors;

    @GetMapping("/capabilities")
    public Map<String,Boolean> capabilities() {
        var readingOptions = reading.capabilities();
        var options = new java.util.HashMap<>(Map.of("descriptions", readingOptions.descriptions(), "speech", readingOptions.speech()));
        if (discovery.searchEnabled()) options.put("search",true);
        if (discovery.insightsEnabled()) options.put("insights",true);
        if (editors.dictation()) options.put("dictate",true);
        if (editors.checks()) options.put("check",true);
        if (editors.documents()) options.put("documents",true);
        if (voice.enabled()) options.put("chat",true);
        if (voice.microphoneEnabled()) options.put("voice",true);
        if (negotiations.enabled()) options.put("negotiation",true);
        return options;
    }

    @PostMapping("/marketplace/interpret")
    public ResponseEntity<Proposal> interpret(@Valid @RequestBody SearchRequest request,
            @AuthenticationPrincipal AuthenticatedUser user, @RequestHeader(HttpHeaders.AUTHORIZATION) String bearer) {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL,"private, no-store")
                .body(discovery.interpret(request,new ReadingService.Session(user,jwt.expiration(bearer.substring(7)))));
    }

    @PostMapping("/dashboard/insights")
    public ResponseEntity<Insights> insights(@Valid @RequestBody InsightRequest request,
            @AuthenticationPrincipal AuthenticatedUser user, @RequestHeader(HttpHeaders.AUTHORIZATION) String bearer) {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL,"private, no-store")
                .body(discovery.insights(request,new ReadingService.Session(user,jwt.expiration(bearer.substring(7)))));
    }

    @PostMapping("/notes/translate")
    public ResponseEntity<Map<String,String>> translateNote(@Valid @RequestBody ReadingService.NoteInput request,
            @AuthenticationPrincipal AuthenticatedUser user, @RequestHeader(HttpHeaders.AUTHORIZATION) String bearer) {
        var text=reading.translateNote(request,new ReadingService.Session(user,jwt.expiration(bearer.substring(7))));
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL,"private, no-store")
                .body(Map.of("translatedText",text,"targetLanguageCode",request.targetLanguageCode()));
    }

    @PostMapping("/notes/speech")
    public ResponseEntity<byte[]> speakNote(@Valid @RequestBody ReadingService.NoteInput request,
            @AuthenticationPrincipal AuthenticatedUser user, @RequestHeader(HttpHeaders.AUTHORIZATION) String bearer) {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL,"private, no-store")
                .contentType(MediaType.parseMediaType("audio/wav"))
                .body(reading.speakNote(request,new ReadingService.Session(user,jwt.expiration(bearer.substring(7)))));
    }

    @PostMapping("/descriptions/translate")
    public ResponseEntity<ReadingService.Translation> translate(@Valid @RequestBody ReadingRequest request,
            @AuthenticationPrincipal AuthenticatedUser user, @RequestHeader(HttpHeaders.AUTHORIZATION) String bearer) {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL,"private, no-store")
                .body(reading.translate(request,new ReadingService.Session(user,jwt.expiration(bearer.substring(7)))));
    }

    @PostMapping("/speech")
    public ResponseEntity<byte[]> speech(@Valid @RequestBody ReadingRequest request,
            @AuthenticationPrincipal AuthenticatedUser user, @RequestHeader(HttpHeaders.AUTHORIZATION) String bearer) {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL,"private, no-store")
                .contentType(MediaType.parseMediaType("audio/wav"))
                .body(reading.speech(request,new ReadingService.Session(user,jwt.expiration(bearer.substring(7)))));
    }
}
