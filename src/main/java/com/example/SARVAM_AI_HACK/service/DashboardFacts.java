package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.entity.MaterialUnit;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.*;
import java.util.function.ToLongFunction;

/** Only these server-authored facts and destinations can reach an insight card. */
public record DashboardFacts(String version, List<Fact> facts) {
    public record Fact(String id, String action, String value, String text, String nextStep, String path) {}

    static final class Builder {
        private final String role;
        private final LocalDate day;
        private final Map<String, Fact> entries = new TreeMap<>();

        Builder(String role, LocalDate day) {
            this.role = role;
            this.day = day;
        }

        void add(String action, long count, String meaning, String step, String path) {
            if (count > 0) put(action, Long.toString(count), meaning, step, path);
        }

        void amount(String action, MaterialUnit unit, BigDecimal value, String meaning, String step, String path) {
            if (value.signum() > 0)
                put(action, value.stripTrailingZeros().toPlainString() + " " + unit, meaning, step, path);
        }

        private void put(String action, String value, String meaning, String step, String path) {
            entries.put(action + ":" + value, new Fact("", action, value, value + " " + meaning, step, path));
        }

        void calendar(String path, ToLongFunction<Map<String,String>> count) {
            add("UPCOMING", count.applyAsLong(Map.of("view","upcoming")), "upcoming starts",
                    "Check start dates", path + "?view=upcoming");
            add("DEADLINE", count.applyAsLong(Map.of("view","active","endsWithinDays","3")),
                    "active records due today or within three days", "Review deadlines",
                    path + "?view=active&endsWithinDays=3");
        }

        DashboardFacts finish(long pending, long confirmed, long completed, long cancelled) {
            add("OFFERS", pending, "incoming negotiations ready for a response", "Review offers",
                    "/offers?view=active&direction=received&role=" + role);
            add("CONFIRMED", confirmed, "confirmed deals", "Review commitments", "/deals?status=CONFIRMED&role=" + role);
            add("COMPLETED", completed, "completed deals", "View completed deals", "/deals?status=COMPLETED&role=" + role);
            add("CANCELLED", cancelled, "cancelled deals", "Review cancellations", "/deals?status=CANCELLED&role=" + role);
            var facts = new ArrayList<Fact>();
            entries.values().forEach(f -> facts.add(new Fact("F" + facts.size(), f.action(), f.value(),
                    f.text(), f.nextStep(), f.path())));
            var version = UUID.nameUUIDFromBytes((role + "|" + day + "|" + facts).getBytes(StandardCharsets.UTF_8));
            return new DashboardFacts(version.toString(), List.copyOf(facts));
        }
    }
}
