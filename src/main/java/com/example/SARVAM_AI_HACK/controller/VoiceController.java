package com.example.SARVAM_AI_HACK.controller;

import com.example.SARVAM_AI_HACK.ai.*;
import com.example.SARVAM_AI_HACK.security.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/ai/voice/sessions")
@RequiredArgsConstructor
public class VoiceController {
    private final VoiceGateway voice;
    private final JwtService jwt;
    public record Start(String language) {}

    @PostMapping
    public ResponseEntity<VoiceGateway.Ticket> start(@AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader(HttpHeaders.AUTHORIZATION) String bearer,@RequestHeader(HttpHeaders.ORIGIN) String origin,
            @RequestBody Start input){
        var session=new ReadingService.Session(user,jwt.expiration(bearer.substring(7)));
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL,"private, no-store")
                .body(voice.create(session,origin,input.language()));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void end(@AuthenticationPrincipal AuthenticatedUser user,@PathVariable UUID id){
        voice.end(user,id);
    }
}
