package com.example.SARVAM_AI_HACK;

import java.io.*;
import java.nio.file.*;
import java.time.*;
import org.springframework.context.annotation.*;

/** Loaded only by the isolated E3 boundary harness, never packaged in the application. */
@Configuration
@Profile("e3-clock")
public class E3Clock {
    @Bean @Primary
    Clock fixtureClock() {
        return atZone(ZoneOffset.UTC);
    }

    private Clock atZone(ZoneId zone) {
        return new Clock() {
            public ZoneId getZone() { return zone; }
            public Clock withZone(ZoneId other) { return atZone(other); }
            public Instant instant() {
                try {
                    return Instant.parse(Files.readString(Path.of(System.getProperty("fixture.clock"))));
                } catch (IOException e) {
                    throw new UncheckedIOException(e);
                }
            }
        };
    }
}
