package com.example.SARVAM_AI_HACK.ai;

import com.example.SARVAM_AI_HACK.exception.DomainException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.net.SocketTimeoutException;
import java.util.List;
import java.util.Map;

@Component
@EnableConfigurationProperties(SarvamProperties.class)
@Slf4j
public class SarvamClient {

    private static final String API_KEY_HEADER = "api-subscription-key";

    private final SarvamProperties properties;
    private final RestClient restClient;
    private final ObjectMapper objectMapper;

    public SarvamClient(SarvamProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(properties.connectTimeoutMs());
        factory.setReadTimeout(properties.readTimeoutMs());
        this.restClient = RestClient.builder()
                .baseUrl(properties.baseUrl())
                .requestFactory(factory)
                .build();
    }

    public record SttResult(String transcript, String languageCode) {
    }

    public record TranslateResult(String translatedText, String sourceLanguageCode) {
    }

    private MultiValueMap<String,Object> audioBody(byte[] audioBytes, String filename) {
        ensureConfigured();

        String safeName = (filename == null || filename.isBlank()) ? "recording.webm" : filename;
        ByteArrayResource fileResource = new ByteArrayResource(audioBytes) {
            @Override
            public String getFilename() {
                return safeName;
            }
        };

        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        String format = safeName.substring(safeName.lastIndexOf('.')+1);
        String mime = switch (format) {
            case "mp3" -> "audio/mpeg";
            case "m4a" -> "audio/mp4";
            default -> "audio/"+format;
        };
        var headers = new org.springframework.http.HttpHeaders();
        headers.setContentType(MediaType.parseMediaType(mime));
        body.add("file", new org.springframework.http.HttpEntity<>(fileResource,headers));
        return body;
    }

    JsonNode dictate(AiService.Clip clip, String spelling, String heardAs) {
        var body = audioBody(clip.bytes(),clip.filename());
        if (!spelling.isEmpty()) {
            var entry = new java.util.HashMap<String,Object>();
            entry.put("word",spelling);
            if (!heardAs.isEmpty()) entry.put("sounds_like",List.of(heardAs));
            body.add("vocabulary",objectMapper.writeValueAsString(List.of(entry)));
        }
        body.add("language_code",switch(clip.language()) {
            case "unknown" -> "auto";
            case "od-IN" -> "or-IN";
            default -> clip.language();
        });
        body.add("style", """
                {"preset":"clean","rules":"Keep the spoken language. Preserve exact material names, quantities, prices, currencies, units, locations and dates. Never infer missing facts."}
                """);
        return bounded(restClient.post().uri("/v2/dictate").contentType(MediaType.MULTIPART_FORM_DATA)
                .body(body),"dictation",65536);
    }

    public SttResult transcribe(byte[] audioBytes, String filename, String languageCode) {
        var body = audioBody(audioBytes,filename);
        body.add("model", properties.sttModel());
        body.add("mode", "transcribe");
        if (languageCode != null && !languageCode.isBlank()) {
            body.add("language_code", languageCode);
        } else {
            body.add("language_code", "unknown");
        }

        String raw = execute(() -> restClient.post()
                .uri("/speech-to-text")
                .header(API_KEY_HEADER, properties.key())
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(body)
                .retrieve()
                .body(String.class), "transcription");

        JsonNode root = parseJson(raw, "transcription");
        if(!root.path("transcript").isString() && !root.path("transcript").isNull())
            throw new DomainException(HttpStatus.BAD_GATEWAY,"AI_INVALID_RESULT","Could not read the transcript. Try again or type instead.");
        String transcript = root.path("transcript").asString("").trim();
        String detectedLang = root.path("language_code").asString(languageCode == null ? "unknown" : languageCode);
        if (!transcript.isEmpty() && languageCode!=null && !"unknown".equals(languageCode)) {
            if (!"unknown".equals(detectedLang) && !languageCode.equals(detectedLang))
                throw languageError(true);
            verifyScript(transcript,languageCode,true);
            detectedLang=languageCode;
        } else if (!transcript.isEmpty()) verifyScript(transcript,detectedLang,true);
        return new SttResult(transcript, detectedLang);
    }

    public TranslateResult translate(String text, String sourceLanguageCode, String targetLanguageCode) {
        ensureConfigured();

        Map<String, Object> payload = Map.of(
                "input", text,
                "source_language_code", sourceLanguageCode,
                "target_language_code", targetLanguageCode,
                "model", properties.translateModel()
        );

        String raw = execute(() -> restClient.post()
                .uri("/translate")
                .header(API_KEY_HEADER, properties.key())
                .contentType(MediaType.APPLICATION_JSON)
                .body(payload)
                .retrieve()
                .body(String.class), "translation");

        JsonNode root = parseJson(raw, "translation");
        String translated = root.path("translated_text").asString("").trim();
        if (translated.isEmpty()) {
            throw new DomainException(
                    HttpStatus.BAD_GATEWAY,
                    "AI_MALFORMED_RESPONSE",
                    "Translation service returned an empty result. Please try again or edit manually."
            );
        }
        String resolvedSource = root.path("source_language_code").asString(sourceLanguageCode);
        if (!targetLanguageCode.equals(root.path("target_language_code").asString(targetLanguageCode))
                || (!"auto".equals(sourceLanguageCode) && !resolvedSource.equals(sourceLanguageCode)))
            throw languageError(false);
        verifyScript(translated,targetLanguageCode,false);
        return new TranslateResult(translated, resolvedSource);
    }

    private static DomainException languageError(boolean speech) {
        return new DomainException(HttpStatus.BAD_GATEWAY, "AI_LANGUAGE_MISMATCH", speech
                ? "The transcript did not match the speaking language. Check the language and try again."
                : "The translation did not match the selected language. Check the original language or retry.");
    }

    // Reject obvious script mismatches. Preserve numbers and embedded Latin product codes.
    private static void verifyScript(String text, String language, boolean speech) {
        var expected = switch (language) {
            case "en-IN" -> "LATIN";
            case "hi-IN","mr-IN" -> "DEVANAGARI";
            case "gu-IN" -> "GUJARATI";
            case "te-IN" -> "TELUGU";
            case "ta-IN" -> "TAMIL";
            case "bn-IN" -> "BENGALI";
            case "kn-IN" -> "KANNADA";
            case "ml-IN" -> "MALAYALAM";
            case "od-IN" -> "ORIYA";
            case "pa-IN" -> "GURMUKHI";
            default -> "";
        };
        if (expected.isEmpty()) return;
        int matches=0, other=0, latin=0;
        for(int c : text.codePoints().filter(Character::isLetter).toArray()) {
            var script=Character.UnicodeScript.of(c).name();
            if(expected.equals(script)) matches++;
            else if("LATIN".equals(script)) latin++;
            else other++;
        }
        if(other>matches || (!speech && matches==0 && latin>0)) throw languageError(speech);
    }

    void synthesize(String text, String language, ReadingSettings settings, SpeechAudio output) {
        ensureConfigured();
        var payload = Map.of("model", settings.model(), "speaker", settings.speaker(), "text", text,
                "language_code", language, "speech_sample_rate", 22050, "output_audio_codec", "wav");
        String raw = execute(() -> restClient.post().uri("/text-to-speech")
                .header(API_KEY_HEADER, properties.key()).contentType(MediaType.APPLICATION_JSON)
                .body(payload).exchange((request,response) -> {
                    var status = response.getStatusCode();
                    if (status.is4xxClientError()) {
                        throw org.springframework.web.client.HttpClientErrorException.create(
                                status, "Speech request rejected", response.getHeaders(), null, null);
                    }
                    if (!status.is2xxSuccessful()) throw SpeechAudio.invalid();
                    int limit = 8 * 1024 * 1024;
                    if (response.getHeaders().getContentLength() > limit) throw SpeechAudio.invalid();
                    byte[] bytes = response.getBody().readNBytes(limit + 1);
                    if (bytes.length > limit) throw SpeechAudio.invalid();
                    return new String(bytes, java.nio.charset.StandardCharsets.UTF_8);
                }), "speech");
        var audios = parseJson(raw, "speech").path("audios");
        if (!audios.isArray() || audios.size()==0 || audios.size()>16) throw SpeechAudio.invalid();
        for (var audio : audios) output.append(audio.asString(""));
    }

    JsonNode decide(Map<String,Object> request) {
        return bounded(restClient.post().uri("/v2/systemone").contentType(MediaType.APPLICATION_JSON)
                .body(request), "consistency", 32768);
    }

    JsonNode extract(byte[] pdf, String schema) {
        var body = new LinkedMultiValueMap<String,Object>();
        body.add("file", new ByteArrayResource(pdf) {
            @Override public String getFilename() { return "materials.pdf"; }
        });
        body.add("schema",schema);
        body.add("output_format","json");
        body.add("model","sarvam-vision-v1");
        body.add("mode","basic");
        return bounded(restClient.post().uri("/doc-ai/v1/job/extract")
                .contentType(MediaType.MULTIPART_FORM_DATA).body(body), "document submission", 32768);
    }

    JsonNode document(String id, boolean results) {
        return bounded(restClient.get().uri("/doc-ai/v1/job/{id}/" + (results ? "results" : "status"),id),
                "document retrieval", results ? 1048576 : 65536);
    }

    private JsonNode bounded(RestClient.RequestHeadersSpec<?> request, String operation, int limit) {
        ensureConfigured();
        String raw = execute(() -> request.header(API_KEY_HEADER,properties.key()).exchange((req,res) -> {
            var status=res.getStatusCode();
            if (!status.is2xxSuccessful()) throw org.springframework.web.client.HttpClientErrorException.create(
                    status,"Provider request failed",res.getHeaders(),null,null);
            byte[] bytes=res.getBody().readNBytes(limit+1);
            if (bytes.length>limit) throw new DomainException(HttpStatus.BAD_GATEWAY,"AI_INVALID_RESULT",
                    "Provider result exceeds the review limit.");
            return new String(bytes,java.nio.charset.StandardCharsets.UTF_8);
        }),operation);
        return parseJson(raw,operation);
    }

    String negotiationChat(String model, String instructions, String context, int tokens) {
        var payload = Map.of("model",model,"messages",List.of(
                Map.of("role","system","content",instructions), Map.of("role","user","content",context)),
                "temperature",0.1,"max_tokens",tokens,"stream",false,"response_format",Map.of("type","json_object"));
        var root = bounded(restClient.post().uri("/v2/chat/completions")
                .contentType(MediaType.APPLICATION_JSON).body(payload),"negotiation",32768);
        var choice = root.path("choices").path(0);
        var content = choice.path("message").path("content");
        if (!"stop".equals(choice.path("finish_reason").asString("")) || !content.isString()
                || content.asString().length()>1024 || content.asString().isBlank()) throw EditorSettings.invalid();
        return content.asString();
    }

    public String completeChat(String systemPrompt, String userPrompt, int maxTokens) {
        return completeChat(systemPrompt,userPrompt,maxTokens,null);
    }

    public static Map<String,Object> objectSchema(Map<String,?> properties) {
        return Map.of("type","object","additionalProperties",false,"required",properties.keySet(),"properties",properties);
    }

    public String completeChat(String systemPrompt, String userPrompt, int maxTokens, Map<String,Object> schema) {
        ensureConfigured();

        Map<String, Object> payload = new java.util.LinkedHashMap<>(Map.of(
                "model", properties.chatModel(),
                "messages", List.of(
                        Map.of("role", "system", "content", systemPrompt),
                        Map.of("role", "user", "content", userPrompt)
                ),
                "temperature", 0.2,
                "max_tokens", maxTokens,
                "stream", false
        ));
        if (schema!=null && "sarvam-105b".equals(properties.chatModel())) {
            payload.put("reasoning_effort", null);
            payload.put("response_format", schema.isEmpty()?Map.of("type","json_object"):Map.of("type","json_schema","json_schema",
                    Map.of("name","wastetrade_result","strict",true,"schema",schema)));
        }

        String raw = execute(() -> restClient.post()
                .uri("/v2/chat/completions")
                .header(API_KEY_HEADER, properties.key())
                .contentType(MediaType.APPLICATION_JSON)
                .body(payload)
                .retrieve()
                .body(String.class), "request");

        JsonNode root = parseJson(raw, "request");
        JsonNode choice = root.path("choices").path(0);
        String finishReason = choice.path("finish_reason").asString("");
        if ("length".equals(finishReason)) {
            log.warn("Truncated Sarvam response (limit={}, completionTokens={}, reasoningTokens={})",maxTokens,
                    root.path("usage").path("completion_tokens").asInt(-1),
                    root.path("usage").path("completion_tokens_details").path("reasoning_tokens").asInt(-1));
            throw new DomainException(HttpStatus.BAD_GATEWAY,"AI_TRUNCATED_RESPONSE",
                    "The response was incomplete. Please retry or continue manually.");
        }
        JsonNode contentNode = choice.path("message").path("content");
        if ((schema!=null && !"stop".equals(finishReason)) || !contentNode.isString() || contentNode.asString("").isBlank()) {
            log.warn("Sarvam chat completion returned empty content (finishReason={}, completionTokens={})",
                    finishReason,
                    root.path("usage").path("completion_tokens").asInt(-1));
            throw new DomainException(
                    HttpStatus.BAD_GATEWAY,
                    "AI_MALFORMED_RESPONSE",
                    "AI service returned an unexpected response. Please continue manually."
            );
        }
        return contentNode.asString("").trim();
    }

    private void ensureConfigured() {
        if (!properties.isConfigured()) {
            throw new DomainException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "AI_UNAVAILABLE",
                    "AI assistance is not configured right now. You can continue using the manual form."
            );
        }
    }

    private String execute(java.util.function.Supplier<String> call, String operation) {
        try {
            String response = call.get();
            if (response == null || response.isBlank()) {
                throw new DomainException(
                        HttpStatus.BAD_GATEWAY,
                        "AI_MALFORMED_RESPONSE",
                        "Empty response received from " + operation + " service. Please continue manually."
                );
            }
            return response;
        } catch (HttpStatusCodeException ex) {
            int code = ex.getStatusCode().value();
            log.warn("Sarvam {} call returned HTTP {}", operation, code);
            if (code == 429) {
                throw new DomainException(
                        HttpStatus.TOO_MANY_REQUESTS,
                        "AI_RATE_LIMITED",
                        "AI assistance is temporarily rate-limited. Please wait a moment or continue manually."
                );
            }
            if ((code==400 || code==422 || code==413) && "dictation".equals(operation))
                throw new DomainException(HttpStatus.BAD_REQUEST,"AI_AUDIO_INVALID",
                        "Check the spelling hint and use a playable recording up to 30 seconds, or switch to ordinary transcription.");
            if (code==400 && "transcription".equals(operation))
                throw new DomainException(HttpStatus.BAD_REQUEST,"AI_AUDIO_INVALID",
                        "Could not read the audio. Choose a playable clip up to 30 seconds or record again.");
            if (code == 401 || code == 403) {
                throw new DomainException(
                        HttpStatus.SERVICE_UNAVAILABLE,
                        "AI_UNAVAILABLE",
                        "AI assistance is unavailable due to provider configuration. Please continue manually."
                );
            }
            throw new DomainException(
                    HttpStatus.BAD_GATEWAY,
                    "AI_PROVIDER_ERROR",
                    "AI " + operation + " could not be completed right now. Please continue manually."
            );
        } catch (ResourceAccessException ex) {
            boolean timeout = hasTimeoutCause(ex);
            log.warn("Sarvam {} call failed (timeout={})", operation, timeout);
            if (timeout) {
                throw new DomainException(
                        HttpStatus.GATEWAY_TIMEOUT,
                        "AI_TIMEOUT",
                        "AI " + operation + " timed out. Please try again or continue manually."
                );
            }
            throw new DomainException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "AI_UNAVAILABLE",
                    "AI " + operation + " service is temporarily unreachable. Please continue manually."
            );
        } catch (RestClientException ex) {
            boolean timeout = hasTimeoutCause(ex);
            log.warn("Sarvam {} call failed with RestClientException (timeout={})", operation, timeout);
            if (timeout) {
                throw new DomainException(
                        HttpStatus.GATEWAY_TIMEOUT,
                        "AI_TIMEOUT",
                        "AI " + operation + " timed out. Please try again or continue manually."
                );
            }
            throw new DomainException(
                    HttpStatus.BAD_GATEWAY,
                    "AI_PROVIDER_ERROR",
                    "AI " + operation + " could not be completed right now. Please continue manually."
            );
        }
    }

    private boolean hasTimeoutCause(Throwable ex) {
        Throwable current = ex;
        while (current != null) {
            if (current instanceof SocketTimeoutException) {
                return true;
            }
            current = current.getCause();
        }
        return false;
    }

    private JsonNode parseJson(String raw, String operation) {
        try {
            return objectMapper.readTree(raw);
        } catch (Exception ex) {
            log.warn("Failed to parse JSON from Sarvam {} response", operation);
            throw new DomainException(
                    HttpStatus.BAD_GATEWAY,
                    "AI_MALFORMED_RESPONSE",
                    "AI " + operation + " returned an unreadable response. Please continue manually."
            );
        }
    }
}
