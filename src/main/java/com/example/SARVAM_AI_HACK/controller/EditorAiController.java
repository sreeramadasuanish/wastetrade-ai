package com.example.SARVAM_AI_HACK.controller;

import com.example.SARVAM_AI_HACK.ai.*;
import com.example.SARVAM_AI_HACK.ai.ReadingService.Session;
import com.example.SARVAM_AI_HACK.security.*;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/ai")
@RequiredArgsConstructor
public class EditorAiController {
    private final ConsistencyService checker;
    private final JwtService jwt;
    private final DictationService dictation;

    @PostMapping(path="/dictate",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    ResponseEntity<DictationService.Review> dictate(@RequestPart("audio") MultipartFile audio,
            @RequestParam(required=false) String languageCode,
            @RequestParam(defaultValue="") String spelling, @RequestParam(defaultValue="") String heardAs,
            @ModelAttribute(value="editorSession",binding=false) Session session) {
        return response(dictation.review(audio,languageCode,spelling.strip(),heardAs.strip(),session),HttpStatus.OK);
    }

    @ModelAttribute("editorSession")
    Session session(@AuthenticationPrincipal AuthenticatedUser user, HttpServletRequest http) {
        return new Session(user,jwt.expiration(http.getHeader(HttpHeaders.AUTHORIZATION).substring(7)));
    }
    private static <T> ResponseEntity<T> response(T value,HttpStatus status) {
        return ResponseEntity.status(status).header(HttpHeaders.CACHE_CONTROL,"private, no-store").body(value);
    }
    @PostMapping("/consistency")
    ResponseEntity<ConsistencyService.Report> check(@Valid @RequestBody ConsistencyService.Check input,
            @ModelAttribute(value="editorSession",binding=false) Session session) {
        return response(checker.check(input,session),HttpStatus.OK);
    }
}
