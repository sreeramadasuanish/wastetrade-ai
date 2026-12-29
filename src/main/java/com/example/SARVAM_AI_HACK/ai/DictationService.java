package com.example.SARVAM_AI_HACK.ai;

import lombok.RequiredArgsConstructor;
import com.example.SARVAM_AI_HACK.exception.BadRequestException;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
@RequiredArgsConstructor
public class DictationService {
    private final EditorSettings settings;
    private final ReadingService reading;
    private final SarvamClient client;

    public record Review(String transcript, String original, String languageCode, boolean degraded) {}

    private static boolean name(String value) {
        return value.length()<=64 && value.matches("[\\p{L}][\\p{L}\\p{M} .’'\\-]*");
    }

    public Review review(MultipartFile audio, String language, String spelling, String heardAs,
                         ReadingService.Session session) {
        EditorSettings.require(settings.dictation());
        reading.verifySession(session);
        if ((!spelling.isEmpty() && !name(spelling)) ||
                (!heardAs.isEmpty() && (spelling.isEmpty() || !name(heardAs) || spelling.equalsIgnoreCase(heardAs))))
            throw new BadRequestException("Use a name of up to 64 letters. Leave the misheard version blank if it is the same.");
        var clip = AiService.clip(audio,language);
        return settings.limited(session,"dictate","recording",10,()->{
            var result = client.dictate(clip,spelling,heardAs);
            reading.verifySession(session);
            if (!result.path("text").isString() || !result.path("transcript").isString()
                    || !(result.path("degraded").isNull() || result.path("degraded").isString()))
                throw EditorSettings.invalid();
            String original = result.path("transcript").asString().strip();
            boolean degraded = !result.path("degraded").isNull();
            String text = degraded ? original : result.path("text").asString().strip();
            if (original.length()>4000 || text.length()>4000 || original.isBlank()!=text.isBlank())
                throw EditorSettings.invalid();
            String detected = result.path("language_code").asString("unknown");
            return new Review(text,original,"or-IN".equals(detected) ? "od-IN" : detected,degraded);
        });
    }
}
