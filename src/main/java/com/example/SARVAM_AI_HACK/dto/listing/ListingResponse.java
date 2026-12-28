package com.example.SARVAM_AI_HACK.dto.listing;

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

public record ListingResponse(
        Eligibility eligibility,
        UUID id,
        UUID businessId,
        String businessName,
        UUID createdBy,
        MaterialCategory category,
        String material,
        MaterialUnit unit,
        String remainingQuantity,
        String reservedQuantity,
        String availableQuantity,
        String pricePerUnit,
        QualityGrade quality,
        String description,
        String location,
        String latitude,
        String longitude,
        boolean hasImage,
        UUID imageVersion,
        String imageUrl,
        ListingStatus status,
        java.time.LocalDate availableFrom,
        java.time.LocalDate availableUntil,
        Instant createdAt,
        Instant updatedAt,
        long revision,
        String maxOfferQuantity,
        String offerRestriction,
        String linkedVersion
) {
    public static ListingResponse from(java.time.LocalDate today, WasteListing listing, BigDecimal reservedQuantity) {
        return from(today, listing, reservedQuantity, null, null, null);
    }

    public static ListingResponse from(java.time.LocalDate today, WasteListing listing, BigDecimal reservedQuantity,
                                       BigDecimal maximum, String restriction, String linkedVersion) {
        BigDecimal remaining = listing.getRemainingQuantity().setScale(3, RoundingMode.HALF_UP);
        BigDecimal reserved = (reservedQuantity == null ? BigDecimal.ZERO : reservedQuantity)
                .setScale(3, RoundingMode.HALF_UP);
        BigDecimal available = listing.availableQuantity(reserved).setScale(3, RoundingMode.HALF_UP);
        boolean hasImage = listing.getImageKey() != null && !listing.getImageKey().isBlank();

        return new ListingResponse(
                Eligibility.supply(listing, available, today),
                listing.getId(),
                listing.getBusiness().getId(),
                listing.getBusiness().getName(),
                listing.getCreatedBy().getId(),
                listing.getCategory(),
                listing.getMaterial(),
                listing.getUnit(),
                remaining.toPlainString(),
                reserved.toPlainString(),
                available.toPlainString(),
                listing.getPricePerUnit().setScale(2, RoundingMode.HALF_UP).toPlainString(),
                listing.getQuality(),
                listing.getDescription(),
                listing.getLocation(),
                toPlainOrNull(listing.getLatitude()),
                toPlainOrNull(listing.getLongitude()),
                hasImage,
                hasImage ? UUID.nameUUIDFromBytes(listing.getImageKey().getBytes(java.nio.charset.StandardCharsets.UTF_8)) : null,
                hasImage ? "/api/v1/listings/" + listing.getId() + "/image" : null,
                listing.getStatus(),
                listing.getAvailableFrom(),
                listing.getAvailableUntil(),
                listing.getCreatedAt(),
                listing.getUpdatedAt(),
                listing.getRevision(),
                (maximum == null ? available : maximum).toPlainString(),
                restriction, linkedVersion
        );
    }

    private static String toPlainOrNull(BigDecimal value) {
        return value == null ? null : value.toPlainString();
    }
}
