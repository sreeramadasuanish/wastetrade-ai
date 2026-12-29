package com.example.SARVAM_AI_HACK.ai;

import com.example.SARVAM_AI_HACK.dto.ai.DraftInput;
import com.example.SARVAM_AI_HACK.dto.ai.DraftResponse;
import com.example.SARVAM_AI_HACK.dto.ai.ExplanationResponse;
import com.example.SARVAM_AI_HACK.dto.ai.MatchExplanationRequest;
import com.example.SARVAM_AI_HACK.dto.ai.TranscriptResponse;
import com.example.SARVAM_AI_HACK.dto.ai.TranslateRequest;
import com.example.SARVAM_AI_HACK.dto.ai.TranslateResponse;
import com.example.SARVAM_AI_HACK.dto.match.MatchResponse;
import com.example.SARVAM_AI_HACK.entity.MaterialCategory;
import com.example.SARVAM_AI_HACK.entity.MaterialUnit;
import com.example.SARVAM_AI_HACK.entity.QualityGrade;
import com.example.SARVAM_AI_HACK.exception.BadRequestException;
import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import com.example.SARVAM_AI_HACK.service.MatchingService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class AiService {

    public static final long MAX_AUDIO_BYTES = 5L * 1024L * 1024L; // 5 MB

    public static final Set<String> SUPPORTED_TRANSLATE_TARGET_CODES = Set.of(
            "en-IN", "bn-IN", "gu-IN", "hi-IN", "kn-IN", "ml-IN",
            "mr-IN", "od-IN", "pa-IN", "ta-IN", "te-IN"
    );

    private static final java.util.Map<String,String> AUDIO_TYPES = java.util.Map.ofEntries(
            java.util.Map.entry("audio/wav","wav"), java.util.Map.entry("audio/x-wav","wav"),
            java.util.Map.entry("audio/wave","wav"), java.util.Map.entry("audio/mpeg","mp3"),
            java.util.Map.entry("audio/mp3","mp3"), java.util.Map.entry("audio/webm","webm"),
            java.util.Map.entry("video/webm","webm"), java.util.Map.entry("audio/ogg","ogg"),
            java.util.Map.entry("application/ogg","ogg"), java.util.Map.entry("audio/aac","aac"),
            java.util.Map.entry("audio/flac","flac"), java.util.Map.entry("audio/x-flac","flac"),
            java.util.Map.entry("audio/m4a","m4a"), java.util.Map.entry("audio/x-m4a","m4a"),
            java.util.Map.entry("audio/mp4","m4a"));

    public static final int DRAFT_MAX_TOKENS = 4096;
    public static final int EXPLAIN_MAX_TOKENS = 2048;

    private final SarvamClient sarvamClient;
    private final MatchingService matchingService;
    private final ObjectMapper objectMapper;

    record Clip(byte[] bytes, String filename, String language) {}
    static Clip clip(MultipartFile audio, String languageCode) {
        if (audio == null || audio.isEmpty()) {
            throw new BadRequestException("Please record or choose an audio file.");
        }
        if (audio.getSize() > MAX_AUDIO_BYTES) {
            throw new BadRequestException("Audio file must be 5 MB or smaller.");
        }

        String contentType = audio.getContentType() == null
                ? ""
                : audio.getContentType().trim().toLowerCase(Locale.ROOT);
        String lang = languageCode == null || languageCode.isBlank() ? "unknown" : languageCode.trim();
        if (!"unknown".equals(lang) && !SUPPORTED_TRANSLATE_TARGET_CODES.contains(lang))
            throw new BadRequestException("Choose a supported speaking language or automatic detection.");
        String extension = AUDIO_TYPES.get(contentType.split(";",2)[0].trim());
        if (extension == null) {
            throw new BadRequestException("Unsupported audio format. Use WAV, MP3, WebM, OGG, M4A, or FLAC.");
        }

        byte[] bytes;
        try {
            bytes = audio.getBytes();
        } catch (IOException ex) {
            throw new BadRequestException("Could not read the uploaded audio file.");
        }

        return new Clip(bytes, "recording."+extension, lang);
    }

    public TranscriptResponse transcribe(MultipartFile audio, String languageCode) {
        var clip = clip(audio,languageCode);
        SarvamClient.SttResult result = sarvamClient.transcribe(clip.bytes(),clip.filename(),clip.language());
        List<String> warnings = new ArrayList<>();
        if (result.transcript().isBlank()) {
            warnings.add("No speech was detected in the recording. Please try again or type manually.");
        }
        return new TranscriptResponse(result.transcript(), result.languageCode(), warnings);
    }

    public TranslateResponse translate(TranslateRequest request) {
        String source = request.sourceLanguageCode().trim();
        String target = request.targetLanguageCode().trim();

        boolean validSource = "auto".equals(source) || SUPPORTED_TRANSLATE_TARGET_CODES.contains(source);
        if (!validSource || !SUPPORTED_TRANSLATE_TARGET_CODES.contains(target)) {
            throw new BadRequestException("Selected translation language pair is not supported.");
        }
        if (source.equals(target)) {
            throw new BadRequestException("Source and target languages must be different.");
        }

        String input = request.text().trim();
        boolean indirect = !source.equals("auto") && !source.equals("en-IN") && !target.equals("en-IN");
        if (indirect) {
            input = sarvamClient.translate(input, source, "en-IN").translatedText();
            if (input.length()>1000) throw new BadRequestException("Shorten the description before translating.");
        }
        SarvamClient.TranslateResult result = sarvamClient.translate(input, indirect ? "en-IN" : source, target);
        return new TranslateResponse(
                request.text().trim(),
                result.translatedText(),
                indirect ? source : result.sourceLanguageCode(),
                target
        );
    }

    public DraftResponse extractDraft(DraftInput input) {
        String targetType = input.targetType().trim().toUpperCase(Locale.ROOT);
        String systemPrompt = """
                You extract structured industrial waste trading draft fields from user text.
                Return ONLY a valid JSON object (no markdown fences, no commentary) with these keys:
                category: one of %s or null. Use PAPER for cardboard. Use OTHER only for a known unlisted type.
                material: short material name (max 100 chars) or null
                unit: one of KG, TONNE, PIECE or null
                quantity: positive decimal number string or null
                pricePerUnit: positive decimal number string (INR, for LISTING only) or null
                minPrice: non-negative decimal number string (INR, for REQUIREMENT only) or null
                maxPrice: positive decimal number string (INR, for REQUIREMENT only) or null
                quality: one of A, B, C or null
                location: city/state/address string or null
                description: optional concise material notes for review, or null. Omit private instructions and contact details.
                Rules:
                - If target type is REQUIREMENT and user gives a single price per unit, set maxPrice to that value and leave minPrice null.
                - Leave any unknown or ambiguous field as null. Do not invent values.
                """.formatted(MaterialCategory.CODES);

        String userPrompt = "Target type: " + targetType + "\nUser input:\n" + input.text().trim();
        String rawContent = sarvamClient.completeChat(systemPrompt, userPrompt, DRAFT_MAX_TOKENS);
        return parseAndValidateDraft(targetType, rawContent);
    }

    public ExplanationResponse explainMatch(MatchExplanationRequest request, AuthenticatedUser principal) {
        // Compute deterministic match server-side and enforce requirement ownership
        MatchResponse match = matchingService.findPair(request.requirementId(), request.listingId(), principal);

        // Sarvam selects emphasis. Only server-computed facts are rendered.
        var factors = match.factors();
        String options = factors.stream().map(f -> f.key() + " - " + f.detail())
                .collect(java.util.stream.Collectors.joining("\n"));
        String selected = sarvamClient.completeChat(
                "Select the most useful match factor to explain first. Return only its exact key.",
                options, EXPLAIN_MAX_TOKENS).trim();
        if (!match.equals(matchingService.findPair(request.requirementId(), request.listingId(), principal)))
            throw new com.example.SARVAM_AI_HACK.exception.ConflictException("Match changed. Review the latest dates and terms.");
        return new ExplanationResponse(request.requirementId(), request.listingId(), match.score(),
                explanation(match, selected), match);
    }

    static String explanation(MatchResponse match, String selected) {
        String details = match.factors().stream().sorted(java.util.Comparator.comparing(f -> !f.key().equals(selected)))
                .map(f -> f.label() + " — " + f.detail())
                .collect(java.util.stream.Collectors.joining(". "));
        return "Match score " + match.score() + "/100. " + details + ".";
    }

    DraftResponse parseAndValidateDraft(String targetType, String rawContent) {
        List<String> suggestedFields = new ArrayList<>();
        List<String> warnings = new ArrayList<>();

        String cleaned = stripCodeFence(rawContent);
        JsonNode root;
        try {
            root = objectMapper.readTree(cleaned);
        } catch (Exception ex) {
            warnings.add("Could not parse structured suggestions. Please fill in the fields manually.");
            return new DraftResponse(targetType, null, null, null, null, null, null, null, null, null, null, suggestedFields, warnings);
        }

        MaterialCategory category = parseEnum(root, "category", MaterialCategory.class, warnings);
        if (category != null) suggestedFields.add("category");

        String material = parseText(root, "material", 100, warnings);
        if (material != null) suggestedFields.add("material");

        MaterialUnit unit = parseEnum(root, "unit", MaterialUnit.class, warnings);
        if (unit != null) suggestedFields.add("unit");

        String quantity = parseDecimal(root, "quantity", false, warnings);
        if (quantity != null) suggestedFields.add("quantity");

        String pricePerUnit = null;
        String minPrice = null;
        String maxPrice = null;
        if ("LISTING".equals(targetType)) {
            pricePerUnit = parseDecimal(root, "pricePerUnit", false, warnings);
            if (pricePerUnit != null) suggestedFields.add("pricePerUnit");
        } else {
            minPrice = parseDecimal(root, "minPrice", true, warnings);
            maxPrice = parseDecimal(root, "maxPrice", false, warnings);
            if (minPrice != null && maxPrice != null
                    && new BigDecimal(maxPrice).compareTo(new BigDecimal(minPrice)) < 0) {
                warnings.add("Ignored suggested price range because maximum was below minimum.");
                minPrice = null;
                maxPrice = null;
            }
            if (minPrice != null) suggestedFields.add("minPrice");
            if (maxPrice != null) suggestedFields.add("maxPrice");
        }

        QualityGrade quality = parseEnum(root, "quality", QualityGrade.class, warnings);
        if (quality != null) suggestedFields.add("quality");

        String location = parseText(root, "location", 500, warnings);
        if (location != null) suggestedFields.add("location");

        String description = parseText(root, "description", 4000, warnings);
        if (description != null) suggestedFields.add("description");

        return new DraftResponse(
                targetType, category, material, unit, quantity,
                pricePerUnit, minPrice, maxPrice, quality, location, description,
                suggestedFields, warnings
        );
    }

    private String stripCodeFence(String text) {
        String trimmed = text == null ? "" : text.trim();
        if (trimmed.startsWith("```")) {
            int firstNewline = trimmed.indexOf('\n');
            if (firstNewline >= 0) {
                trimmed = trimmed.substring(firstNewline + 1);
            }
            if (trimmed.endsWith("```")) {
                trimmed = trimmed.substring(0, trimmed.length() - 3);
            }
        }
        return trimmed.trim();
    }

    private <E extends Enum<E>> E parseEnum(JsonNode root, String field, Class<E> enumType, List<String> warnings) {
        JsonNode node = root.get(field);
        if (node == null || node.isNull()) return null;
        String value = node.asString("").trim().toUpperCase(Locale.ROOT);
        if (value.isEmpty() || "NULL".equals(value)) return null;
        try {
            return Enum.valueOf(enumType, value);
        } catch (IllegalArgumentException ex) {
            warnings.add("Ignored invalid suggested " + field + ".");
            return null;
        }
    }

    private String parseText(JsonNode root, String field, int maxLen, List<String> warnings) {
        JsonNode node = root.get(field);
        if (node == null || node.isNull()) return null;
        String value = node.asString("").trim();
        if (value.isEmpty() || "null".equalsIgnoreCase(value)) return null;
        if (value.length() > maxLen) {
            warnings.add("Trimmed suggested " + field + " to " + maxLen + " characters.");
            return value.substring(0, maxLen);
        }
        return value;
    }

    private String parseDecimal(JsonNode root, String field, boolean allowZero, List<String> warnings) {
        JsonNode node = root.get(field);
        if (node == null || node.isNull()) return null;
        String value = node.asString("").trim();
        if (value.isEmpty() || "null".equalsIgnoreCase(value)) return null;
        try {
            BigDecimal number = new BigDecimal(value);
            int cmp = number.compareTo(BigDecimal.ZERO);
            if (allowZero ? cmp < 0 : cmp <= 0) {
                warnings.add("Ignored non-positive suggested " + field + ".");
                return null;
            }
            return number.stripTrailingZeros().toPlainString();
        } catch (NumberFormatException ex) {
            warnings.add("Ignored invalid suggested numeric value for " + field + ".");
            return null;
        }
    }
}
