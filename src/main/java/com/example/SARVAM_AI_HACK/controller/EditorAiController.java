package com.example.SARVAM_AI_HACK.controller;

import com.example.SARVAM_AI_HACK.ai.*;
import com.example.SARVAM_AI_HACK.ai.ReadingService.Session;
import com.example.SARVAM_AI_HACK.security.*;
import com.example.SARVAM_AI_HACK.exception.BadRequestException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import java.util.*;

@RestController
@RequestMapping("/api/v1/ai")
@RequiredArgsConstructor
public class EditorAiController {
    private final ConsistencyService checker;
    private final DocumentService documents;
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
    @GetMapping("/documents/limits")
    Map<String,Long> limits() { return documents.limits(); }

    @PostMapping(path="/documents",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    ResponseEntity<DocumentService.Status> upload(@RequestPart("file") List<MultipartFile> files,
            @RequestParam ConsistencyService.Target target,@RequestParam UUID requestId,
            @ModelAttribute(value="editorSession",binding=false) Session session) {
        if (files.size()!=1) throw new BadRequestException("Upload one PDF at a time.");
        return response(documents.submit(files.getFirst(),target,requestId,session),HttpStatus.ACCEPTED);
    }
    @GetMapping("/documents")
    ResponseEntity<DocumentService.Status> resume(@RequestParam UUID requestId,
            @ModelAttribute(value="editorSession",binding=false) Session session) {
        return response(documents.read(requestId,session,true),HttpStatus.OK);
    }
    @GetMapping("/documents/{id}")
    ResponseEntity<DocumentService.Status> status(@PathVariable UUID id,
            @ModelAttribute(value="editorSession",binding=false) Session session) {
        return response(documents.read(id,session,false),HttpStatus.OK);
    }
    @DeleteMapping("/documents/{id}")
    ResponseEntity<Void> abandon(@PathVariable UUID id,@ModelAttribute(value="editorSession",binding=false) Session session) {
        documents.abandon(id,session);
        return ResponseEntity.noContent().build();
    }
    @PostMapping("/documents/{id}/drafts")
    ResponseEntity<List<DocumentService.Receipt>> save(@PathVariable UUID id,
            @Valid @RequestBody DocumentService.Confirmation request,
            @ModelAttribute(value="editorSession",binding=false) Session session) {
        return response(documents.save(id,request,session),HttpStatus.OK);
    }
}
