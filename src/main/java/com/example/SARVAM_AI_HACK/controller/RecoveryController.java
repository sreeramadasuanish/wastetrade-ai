package com.example.SARVAM_AI_HACK.controller;

import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import com.example.SARVAM_AI_HACK.service.EditorRecovery;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/editor-recovery/{kind}/{slot}")
@RequiredArgsConstructor
public class RecoveryController {
    private final EditorRecovery recovery;

    @GetMapping
    public Map<String,?> read(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable String kind,
                              @PathVariable String slot) {
        return Map.of("copy",recovery.read(user,kind,slot));
    }

    @PutMapping
    public EditorRecovery.Copy write(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable String kind,
                                     @PathVariable String slot, @RequestBody EditorRecovery.Write input) {
        return recovery.write(user,kind,slot,input);
    }

    @DeleteMapping("/{version}")
    public void discard(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable String kind,
                        @PathVariable String slot, @PathVariable UUID version) {
        recovery.discard(user,kind,slot,version);
    }
}
