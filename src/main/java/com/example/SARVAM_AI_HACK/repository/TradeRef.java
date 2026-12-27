package com.example.SARVAM_AI_HACK.repository;

import java.util.UUID;

// Immutable foreign keys only. Do not populate the persistence context before locking.
public record TradeRef(UUID listingId, UUID requirementId) {}
