package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.dto.common.DateInput;
import com.example.SARVAM_AI_HACK.exception.BadRequestException;
import com.example.SARVAM_AI_HACK.exception.ConflictException;
import java.time.Clock;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import java.time.LocalDate;
import java.time.ZoneId;

record BusinessDates(LocalDate start, LocalDate end) {
    static final ZoneId ZONE = ZoneId.of("Asia/Kolkata");

    BusinessDates {
        if (start != null && end != null && end.isBefore(start))
            throw new BadRequestException("End date must be on or after the start date.");
    }

    // Keep one market date across nested dashboard queries. Trade writes first call this after locking.
    private record Day(LocalDate value) implements org.springframework.transaction.support.TransactionSynchronization {}

    static LocalDate today(Clock clock) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            for (var sync : TransactionSynchronizationManager.getSynchronizations())
                if (sync instanceof Day day) return day.value();
            var day = new Day(LocalDate.now(clock.withZone(ZONE)));
            TransactionSynchronizationManager.registerSynchronization(day);
            return day.value();
        }
        return LocalDate.now(clock.withZone(ZONE));
    }

    static BusinessDates create(Clock clock, DateInput start, DateInput end) {
        return new BusinessDates(start == null || start.value() == null
                ? today(clock) : start.value(), end == null ? null : end.value());
    }

    BusinessDates edit(DateInput from, DateInput until) {
        if (from != null && from.value() == null && start != null)
            throw new BadRequestException("Start date cannot be cleared.");
        return new BusinessDates(from == null ? start : from.value(), until == null ? end : until.value());
    }

    void requireCurrent(LocalDate day, String kind) {
        if (start != null && day.isBefore(start) || end != null && day.isAfter(end))
            throw new ConflictException(kind + " is outside its current date range. Review the latest dates.");
    }

    void checkPublish(Clock clock) {
        if (end != null && today(clock).isAfter(end))
            throw new ConflictException("This date range has expired. Update the dates before publishing.");
    }
}
