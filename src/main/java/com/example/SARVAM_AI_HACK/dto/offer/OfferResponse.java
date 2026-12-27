package com.example.SARVAM_AI_HACK.dto.offer;

import com.example.SARVAM_AI_HACK.entity.ListingStatus;
import com.example.SARVAM_AI_HACK.entity.MaterialCategory;
import com.example.SARVAM_AI_HACK.entity.MaterialUnit;
import com.example.SARVAM_AI_HACK.entity.Offer;
import com.example.SARVAM_AI_HACK.entity.OfferStatus;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.UUID;

public record OfferResponse(
        boolean listingDiscoverable,
        String reviewToken,
        java.time.LocalDate availableFrom,
        java.time.LocalDate availableUntil,
        java.time.LocalDate requiredFrom,
        java.time.LocalDate requiredBy,
        UUID id,
        UUID listingId,
        String listingMaterial,
        MaterialCategory listingCategory,
        MaterialUnit listingUnit,
        ListingStatus listingStatus,
        UUID supplierBusinessId,
        String supplierBusinessName,
        UUID buyerBusinessId,
        String buyerBusinessName,
        UUID requirementId,
        UUID previousOfferId,
        UUID createdById,
        String createdByName,
        UUID createdByBusinessId,
        String createdByBusinessName,
        String quantity,
        String pricePerUnit,
        String totalValue,
        OfferStatus status,
        UUID dealId,
        Instant createdAt,
        UUID threadId,
        String availableQuantity,
        String maxQuantity,
        String reason,
        boolean actionable,
        boolean canAccept,
        boolean canCounter,
        boolean canReject,
        boolean canWithdraw
) {
    public static String token(Offer offer) {
        var l = offer.getListing();
        var r = offer.getRequirement();
        return offer.getId() + "/" + l.getRevision() + "/" + l.getAvailableFrom() + "/" + l.getAvailableUntil()
                + (r == null ? "" : "/" + r.getUpdatedAt() + "/" + r.getRequiredFrom() + "/" + r.getRequiredBy());
    }

    public static OfferResponse from(java.time.LocalDate day, Offer offer, UUID dealId, UUID viewer, BigDecimal available,
                                     BigDecimal maximum, String reason) {
        Offer root = offer;
        while (root.getPreviousOffer() != null) root = root.getPreviousOffer();
        boolean pending = offer.getStatus() == OfferStatus.PENDING;
        boolean incoming = !offer.getCreatedBy().getBusiness().getId().equals(viewer);
        boolean actionable = pending && maximum.signum() > 0;
        BigDecimal qty = offer.getQuantity().setScale(3, RoundingMode.HALF_UP);
        BigDecimal price = offer.getPricePerUnit().setScale(2, RoundingMode.HALF_UP);
        BigDecimal total = qty.multiply(price).setScale(2, RoundingMode.HALF_UP);

        return new OfferResponse(
                com.example.SARVAM_AI_HACK.dto.common.Eligibility.supply(offer.getListing(), available, day).eligible(),
                pending ? token(offer) : null,
                offer.getListing().getAvailableFrom(), offer.getListing().getAvailableUntil(),
                offer.getRequirement() == null ? null : offer.getRequirement().getRequiredFrom(),
                offer.getRequirement() == null ? null : offer.getRequirement().getRequiredBy(),
                offer.getId(),
                offer.getListing().getId(),
                offer.getListing().getMaterial(),
                offer.getListing().getCategory(),
                offer.getListing().getUnit(),
                offer.getListing().getStatus(),
                offer.getListing().getBusiness().getId(),
                offer.getListing().getBusiness().getName(),
                offer.getBuyerBusiness().getId(),
                offer.getBuyerBusiness().getName(),
                offer.getRequirement() == null ? null : offer.getRequirement().getId(),
                offer.getPreviousOffer() == null ? null : offer.getPreviousOffer().getId(),
                offer.getCreatedBy().getId(),
                offer.getCreatedBy().getName(),
                offer.getCreatedBy().getBusiness().getId(),
                offer.getCreatedBy().getBusiness().getName(),
                qty.toPlainString(),
                price.toPlainString(),
                total.toPlainString(),
                offer.getStatus(),
                dealId,
                offer.getCreatedAt(),
                root.getId(), available.toPlainString(), maximum.toPlainString(), reason,
                actionable, actionable && incoming && qty.compareTo(maximum) <= 0,
                actionable && incoming, pending && incoming, pending && !incoming
        );
    }
}
