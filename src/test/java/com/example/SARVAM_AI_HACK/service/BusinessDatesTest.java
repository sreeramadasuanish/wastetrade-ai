package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.dto.common.DateInput;
import com.example.SARVAM_AI_HACK.exception.BadRequestException;
import com.example.SARVAM_AI_HACK.exception.ConflictException;
import java.time.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class BusinessDatesTest {
    private final Clock midnight = Clock.fixed(Instant.parse("2028-02-29T18:30:00Z"), ZoneOffset.UTC);

    @Test void leapDayEndsAtIndiaMidnight() {
        var before = Clock.offset(midnight, Duration.ofNanos(-1));
        var leap = LocalDate.of(2028, 2, 29);
        var range = BusinessDates.create(before, null, new DateInput(leap));
        assertEquals(leap, range.start());
        range.checkPublish(before);
        assertThrows(ConflictException.class, () -> range.checkPublish(midnight));
        assertEquals(leap.plusDays(1), BusinessDates.create(midnight, null, null).start());
        range.edit(null, new DateInput(null)).checkPublish(midnight);
    }

    @Test void inclusiveWindowAlignsPermissionsAndWrites() {
        var listing = new com.example.SARVAM_AI_HACK.entity.WasteListing();
        var need = new com.example.SARVAM_AI_HACK.entity.BuyerRequirement();
        listing.setStatus(com.example.SARVAM_AI_HACK.entity.ListingStatus.ACTIVE);
        need.setStatus(com.example.SARVAM_AI_HACK.entity.RequirementStatus.ACTIVE);
        var leap = LocalDate.of(2028, 2, 29);
        listing.setAvailableFrom(leap);
        listing.setAvailableUntil(leap);
        need.setRequiredBy(leap);
        var one = java.math.BigDecimal.ONE;
        for (long seconds : new long[]{-86401, -86400, -1, 0}) {
            var day = new MarketCalendar(Clock.offset(midnight, Duration.ofSeconds(seconds)), true).day();
            var supply = com.example.SARVAM_AI_HACK.dto.common.Eligibility.supply(listing, one, day);
            var demand = com.example.SARVAM_AI_HACK.dto.common.Eligibility.demand(need, one, false, day);
            assertEquals(seconds < 0, demand.eligible());
            assertEquals(seconds >= -86400 && seconds < 0, supply.eligible());
            var range = new BusinessDates(leap, leap);
            assertEquals(supply.eligible(), OfferLimit.calculate(day, listing, one, null, null, null).maximum().signum() > 0);
            if (supply.eligible()) range.requireCurrent(day, "Listing");
            else assertThrows(ConflictException.class, () -> range.requireCurrent(day, "Listing"));
        }
    }

    @Test void publishAndResponseShareOneTransactionDay() {
        var before = Clock.offset(midnight, Duration.ofNanos(-1));
        var leap = LocalDate.of(2028, 2, 29);
        org.springframework.transaction.support.TransactionSynchronizationManager.initSynchronization();
        try {
            var dates = BusinessDates.create(before, null, new DateInput(leap));
            dates.checkPublish(midnight);
            assertEquals(leap, new MarketCalendar(midnight, true).day());
        } finally {
            org.springframework.transaction.support.TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test void legacyAndReversedWindows() {
        var legacy = new BusinessDates(null, null);
        assertEquals(legacy, legacy.edit(null, null));
        assertThrows(BadRequestException.class, () -> new BusinessDates(LocalDate.MAX, LocalDate.MIN));
    }
}
