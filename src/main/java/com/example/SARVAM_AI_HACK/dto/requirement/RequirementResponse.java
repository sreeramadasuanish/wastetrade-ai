package com.example.SARVAM_AI_HACK.dto.requirement;

import com.example.SARVAM_AI_HACK.entity.BuyerRequirement;
import com.example.SARVAM_AI_HACK.entity.MaterialCategory;
import com.example.SARVAM_AI_HACK.entity.MaterialUnit;
import com.example.SARVAM_AI_HACK.entity.QualityGrade;
import com.example.SARVAM_AI_HACK.entity.RequirementStatus;

import com.example.SARVAM_AI_HACK.dto.common.Eligibility;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.UUID;
import java.util.List;

public record RequirementResponse(
        Eligibility eligibility,
        UUID id,
        UUID businessId,
        String businessName,
        UUID createdBy,
        MaterialCategory category,
        String material,
        MaterialUnit unit,
        String quantity,
        QualityGrade minimumQuality,
        String minPrice,
        String maxPrice,
        String location,
        String latitude,
        String longitude,
        String description,
        RequirementStatus status,
        java.time.LocalDate requiredFrom,
        java.time.LocalDate requiredBy,
        Instant createdAt,
        Instant updatedAt,
        String outstandingQuantity,
        String confirmedQuantity,
        String completedQuantity,
        boolean reviewRequired,
        boolean termsLocked,
        List<UUID> pendingOfferIds
) {
    public static RequirementResponse from(java.time.LocalDate today, BuyerRequirement r, BigDecimal outstanding,
                                           BigDecimal confirmed, BigDecimal completed, boolean review,
                                           boolean locked, List<UUID> pending) {
        return new RequirementResponse(
                Eligibility.demand(r, outstanding, review, today),
                r.getId(),
                r.getBusiness().getId(),
                r.getBusiness().getName(),
                r.getCreatedBy().getId(),
                r.getCategory(),
                r.getMaterial(),
                r.getUnit(),
                r.getQuantity().setScale(3, RoundingMode.HALF_UP).toPlainString(),
                r.getMinimumQuality(),
                r.getMinPrice().setScale(2, RoundingMode.HALF_UP).toPlainString(),
                r.getMaxPrice().setScale(2, RoundingMode.HALF_UP).toPlainString(),
                r.getLocation(),
                toPlainOrNull(r.getLatitude()),
                toPlainOrNull(r.getLongitude()),
                r.getDescription(),
                r.getStatus(),
                r.getRequiredFrom(),
                r.getRequiredBy(),
                r.getCreatedAt(),
                r.getUpdatedAt(),
                outstanding.toPlainString(), confirmed.toPlainString(), completed.toPlainString(),
                review, locked, pending
        );
    }

    private static String toPlainOrNull(BigDecimal value) {
        return value == null ? null : value.toPlainString();
    }
}
