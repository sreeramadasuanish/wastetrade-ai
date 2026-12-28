package com.example.SARVAM_AI_HACK.dto.marketplace;

import com.example.SARVAM_AI_HACK.entity.ListingStatus;
import com.example.SARVAM_AI_HACK.entity.MaterialCategory;
import com.example.SARVAM_AI_HACK.entity.MaterialUnit;
import com.example.SARVAM_AI_HACK.entity.QualityGrade;
import com.example.SARVAM_AI_HACK.entity.WasteListing;
import com.example.SARVAM_AI_HACK.dto.common.Eligibility;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.UUID;

public record ListingSummary(
        Eligibility eligibility,
        UUID id,
        UUID businessId,
        String businessName,
        MaterialCategory category,
        String material,
        MaterialUnit unit,
        String availableQuantity,
        String pricePerUnit,
        QualityGrade quality,
        String location,
        boolean hasNotes,
        boolean hasImage,
        UUID imageVersion,
        String imageUrl,
        java.time.LocalDate availableFrom,
        java.time.LocalDate availableUntil,
        Instant createdAt,
        Instant updatedAt,
        ListingStatus status
) {
    public static ListingSummary from(java.time.LocalDate today, WasteListing listing, BigDecimal reservedQuantity) {
        BigDecimal reserved = (reservedQuantity == null ? BigDecimal.ZERO : reservedQuantity)
                .setScale(3, RoundingMode.HALF_UP);
        BigDecimal available = listing.availableQuantity(reserved)
                .setScale(3, RoundingMode.HALF_UP);
        boolean hasImage = listing.getImageKey() != null && !listing.getImageKey().isBlank();

        return new ListingSummary(
                Eligibility.supply(listing, available, today),
                listing.getId(),
                listing.getBusiness().getId(),
                listing.getBusiness().getName(),
                listing.getCategory(),
                listing.getMaterial(),
                listing.getUnit(),
                available.toPlainString(),
                listing.getPricePerUnit().setScale(2, RoundingMode.HALF_UP).toPlainString(),
                listing.getQuality(),
                listing.getLocation(),
                listing.getDescription() != null && !listing.getDescription().isBlank(),
                hasImage,
                hasImage ? UUID.nameUUIDFromBytes(listing.getImageKey().getBytes(java.nio.charset.StandardCharsets.UTF_8)) : null,
                hasImage ? "/api/v1/listings/" + listing.getId() + "/image" : null,
                listing.getAvailableFrom(),
                listing.getAvailableUntil(),
                listing.getCreatedAt(),
                listing.getUpdatedAt(),
                listing.getStatus()
        );
    }
}
