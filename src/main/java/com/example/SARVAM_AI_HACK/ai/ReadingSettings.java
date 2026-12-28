package com.example.SARVAM_AI_HACK.ai;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public record ReadingSettings(
        @Value("${ai.descriptions.enabled:false}") boolean descriptions,
        @Value("${ai.speech.enabled:false}") boolean speech,
        @Value("${sarvam.tts.model:bulbul:v4-flash}") String model,
        @Value("${sarvam.tts.speaker:shubh_enhi_ads}") String speaker,
        @Value("${ai.reading.calls-per-minute:60}") int callsPerMinute
) {
    boolean voiceConfigured() {
        return model.equals("bulbul:v4-flash") && speaker.matches("[a-z0-9]+_[a-z0-9]+_[a-z0-9_]+")
                || model.equals("bulbul:v3") && speaker.matches("[a-z]{2,32}");
    }
}
