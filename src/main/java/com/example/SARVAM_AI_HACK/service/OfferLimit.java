package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.entity.BuyerRequirement;
import com.example.SARVAM_AI_HACK.entity.ListingStatus;
import com.example.SARVAM_AI_HACK.entity.WasteListing;

import com.example.SARVAM_AI_HACK.dto.common.Eligibility;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Objects;
import java.util.UUID;

record OfferLimit(BigDecimal maximum, String reason) {
    static OfferLimit calculate(java.time.LocalDate today, WasteListing listing, BigDecimal available, BuyerRequirement requirement,
                                RequirementDemand demand, UUID revision) {
        var supply = Eligibility.supply(listing, available, today);
        if (!supply.eligible()) return blocked(supply.reason());
        if (requirement == null) return new OfferLimit(available, null);
        var need = Eligibility.demand(requirement, demand.outstanding(), demand.review(), today);
        if (!need.eligible()) return blocked(need.reason());
        if (!demand.eligible(requirement, listing)) return blocked("Requirement is closed, covered or incompatible.");
        if (!Objects.equals(demand.pending().get(listing.getId()), revision)) {
            return blocked("Review the existing negotiation for this listing.");
        }
        // Offers have at most three decimal places in the listing unit. Never round demand up.
        BigDecimal cap = MatchingService.convertQuantity(demand.outstanding(), requirement.getUnit(), listing.getUnit())
                .setScale(3, RoundingMode.DOWN).min(available);
        return cap.signum() > 0 ? new OfferLimit(cap, null) : blocked("Remaining demand is below the minimum offer quantity.");
    }

    static OfferLimit blocked(String reason) {
        return new OfferLimit(BigDecimal.ZERO, reason);
    }
}
