package com.example.SARVAM_AI_HACK.dto.match;

import java.util.UUID;

/** One listing from the union of matches across active requirements. */
public record DistinctMatchResponse(UUID requirementId, String requirementMaterial, MatchResponse match) {
}
