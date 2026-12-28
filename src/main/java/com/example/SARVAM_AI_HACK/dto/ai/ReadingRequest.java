package com.example.SARVAM_AI_HACK.dto.ai;

import jakarta.validation.constraints.*;
import java.util.UUID;

public record ReadingRequest(
        @NotNull Kind kind, @NotNull UUID id, @NotBlank @Size(max=160) String version,
        @NotBlank @Size(max=10) String sourceLanguageCode,
        @NotBlank @Size(max=10) String targetLanguageCode,
        Boolean viaEnglish, UUID requirementId, @Size(max=4000) String explanation,
        UUID translationId
) {
    public enum Kind { LISTING, REQUIREMENT, MATCH, OFFER, DEAL }
    public boolean description() { return kind == Kind.LISTING || kind == Kind.REQUIREMENT; }
}
