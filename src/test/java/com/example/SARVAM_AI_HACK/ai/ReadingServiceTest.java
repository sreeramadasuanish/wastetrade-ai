package com.example.SARVAM_AI_HACK.ai;

import com.example.SARVAM_AI_HACK.exception.BadRequestException;
import com.example.SARVAM_AI_HACK.exception.DomainException;
import org.junit.jupiter.api.Test;
import java.time.Instant;

import static org.assertj.core.api.Assertions.*;

class ReadingServiceTest {
    @Test void versionsRespectDatabasePrecision() {
        Instant saved = Instant.parse("2028-03-01T00:00:00.123457Z");
        assertThat(ReadingService.sameVersion(saved,"2028-03-01T00:00:00.123456900Z")).isTrue();
        assertThat(ReadingService.sameVersion(saved,"2028-03-01T00:00:00.123456Z")).isFalse();
        assertThat(ReadingService.sameVersion(saved,"stale")).isFalse();
    }

    @Test void chunksNeverBreakWordsOrLoseText() {
        String input="धातु copper ".repeat(320).trim();
        var parts=ReadingService.split(input,1000);
        assertThat(parts).allMatch(p->p.length()<=1000 && !p.isBlank());
        assertThat(String.join(" ",parts)).isEqualTo(input);
        assertThatThrownBy(()->ReadingService.split("a".repeat(1001),1000)).isInstanceOf(BadRequestException.class);
    }

    @Test void invalidAudioCannotBecomeAPlayableFile() {
        var audio=new SpeechAudio();
        assertThatThrownBy(()->audio.append("bm90IGF1ZGlv")).isInstanceOf(DomainException.class);
        assertThatThrownBy(audio::finish).isInstanceOf(DomainException.class);
    }

    @Test void modelAndVoiceMustAgree() {
        assertThat(new ReadingSettings(true,true,"bulbul:v4-flash","shubh_enhi_ads",60).voiceConfigured()).isTrue();
        assertThat(new ReadingSettings(true,true,"bulbul:v4-flash","shubh",60).voiceConfigured()).isFalse();
        assertThat(new ReadingSettings(true,true,"unknown","shubh",60).voiceConfigured()).isFalse();
    }
}
