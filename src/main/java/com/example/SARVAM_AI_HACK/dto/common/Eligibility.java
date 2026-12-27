package com.example.SARVAM_AI_HACK.dto.common;

import com.example.SARVAM_AI_HACK.entity.*;
import java.math.BigDecimal;
import java.time.LocalDate;

public record Eligibility(String window, boolean eligible, String reason) {
    private static Eligibility evaluate(String kind, LocalDate start, LocalDate end, LocalDate today,
                                        boolean active, String restriction) {
        String window = today == null ? "UNASSESSED" : start != null && today.isBefore(start) ? "UPCOMING"
                : end != null && today.isAfter(end) ? "EXPIRED" : "CURRENT";
        String reason = !active ? kind + " is not active." : switch (window) {
            case "UPCOMING" -> kind + " starts on " + start + ".";
            case "EXPIRED" -> kind + " expired on " + end + ".";
            default -> restriction;
        };
        return new Eligibility(window, reason == null, reason);
    }

    public static Eligibility supply(WasteListing l, BigDecimal available, LocalDate today) {
        return evaluate("Listing", l.getAvailableFrom(), l.getAvailableUntil(), today,
                l.getStatus() == ListingStatus.ACTIVE, available.signum() > 0 ? null : "No stock is currently available.");
    }

    public static Eligibility demand(BuyerRequirement r, BigDecimal outstanding, boolean review, LocalDate today) {
        return evaluate("Requirement", r.getRequiredFrom(), r.getRequiredBy(), today,
                r.getStatus() == RequirementStatus.ACTIVE, review ? "Review required."
                        : outstanding.signum() > 0 ? null : "Demand is covered.");
    }
}
