package com.example.SARVAM_AI_HACK.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import java.time.Clock;
import java.time.LocalDate;

@Component
public record MarketCalendar(Clock clock, @Value("${calendar.evaluation:false}") boolean enabled) {
    public String metadata() {
        var now = clock.instant();
        var date = now.atZone(BusinessDates.ZONE).toLocalDate();
        return now.toEpochMilli() + "|" + date + "|" + BusinessDates.ZONE + "|"
                + date.plusDays(1).atStartOfDay(BusinessDates.ZONE).toInstant().toEpochMilli();
    }

    LocalDate day() {
        return enabled ? BusinessDates.today(clock) : null;
    }
}
