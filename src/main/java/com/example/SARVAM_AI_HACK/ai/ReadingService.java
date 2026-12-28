package com.example.SARVAM_AI_HACK.ai;

import com.example.SARVAM_AI_HACK.dto.ai.ReadingRequest;
import com.example.SARVAM_AI_HACK.entity.UserStatus;
import com.example.SARVAM_AI_HACK.exception.*;
import com.example.SARVAM_AI_HACK.repository.UserRepository;
import com.example.SARVAM_AI_HACK.security.*;
import com.example.SARVAM_AI_HACK.service.*;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;
import java.util.function.Supplier;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
@Slf4j
public class ReadingService {
    private final ReadingSettings settings;
    private final SarvamProperties properties;
    private final SarvamClient sarvam;
    private final ListingService listings;
    private final RequirementService requirements;
    private final MatchingService matches;
    private final OfferService offers;
    private final DealService deals;
    private final UserRepository users;

    public record Capabilities(boolean descriptions, boolean speech) {}
    public record Translation(UUID translationId, String translatedText, String sourceLanguageCode,
                              String targetLanguageCode, String version) {}
    public record Session(AuthenticatedUser user, Instant expires) {}
    private record Saved(Session session, ReadingRequest source, Translation result, Instant until) {}
    public record NoteInput(@NotBlank @Size(max=4000) String text, @NotBlank @Size(max=10) String sourceLanguageCode,
                            @NotBlank @Size(max=10) String targetLanguageCode, boolean viaEnglish) {}
    private record Operation(Session session, Object source, boolean speech) {}
    private record Usage(long minute, int count) {}
    private final Map<UUID, Saved> translations = new LinkedHashMap<>();
    private final Map<UUID, Usage> usage = new ConcurrentHashMap<>();
    private final Set<Operation> pending = ConcurrentHashMap.newKeySet();
    private final Semaphore slots = new Semaphore(6);
    private static final String ENGLISH = "en-IN";

    public Capabilities capabilities() {
        return new Capabilities(settings.descriptions() && properties.isConfigured(),
                settings.speech() && properties.isConfigured() && settings.voiceConfigured());
    }

    public Translation translate(ReadingRequest r, Session session) {
        if (!capabilities().descriptions()) throw unavailable();
        if (!r.description() || r.translationId()!=null || r.sourceLanguageCode().equals(r.targetLanguageCode()))
            throw new BadRequestException("Choose a different language for a description.");
        return run(session,r,false,()->{
            String original = source(r,session);
            String text = convert(original,r,session);
            verify(r,session,original);
            var result = new Translation(UUID.randomUUID(),text,r.sourceLanguageCode(),r.targetLanguageCode(),r.version());
            synchronized (translations) {
                if (translations.size()>=256) translations.remove(translations.keySet().iterator().next());
                translations.put(result.translationId(), new Saved(session,r,result,Instant.now().plusSeconds(600)));
            }
            return result;
        });
    }

    public byte[] speech(ReadingRequest r, Session session) {
        if (!capabilities().speech()) throw unavailable();
        return run(session,r,true,()->{
            String original = source(r,session);
            String script = original;
            if (r.translationId()!=null) {
                Saved saved;
                synchronized (translations) { saved = translations.get(r.translationId()); }
                if (!capabilities().descriptions() || saved==null || !saved.session().equals(session)
                        || !saved.until().isAfter(Instant.now()) || !saved.source().id().equals(r.id())
                        || saved.source().kind()!=r.kind() || !saved.source().version().equals(r.version())
                        || !saved.result().targetLanguageCode().equals(r.targetLanguageCode())
                        || !saved.result().sourceLanguageCode().equals(r.sourceLanguageCode()))
                    throw new ConflictException("Translation expired. Show the original and translate again.");
                script = saved.result().translatedText();
            } else if (!r.sourceLanguageCode().equals(r.targetLanguageCode())) {
                if (r.description()) throw new BadRequestException("Translate the description before listening.");
                script = convert(original,r,session);
            }
            var audio = render(script,r.targetLanguageCode(),session);
            verify(r,session,original);
            return audio;
        });
    }

    private byte[] render(String script, String language, Session session) {
        var audio = new SpeechAudio();
        for (String part : split(script,2500)) {
            charge(session);
            sarvam.synthesize(part,language,settings,audio);
        }
        return audio.finish();
    }

    // Unsaved text is supplied directly by the authenticated editor. It never resolves
    // a stored record and cannot create a translation ID for a saved description.
    public String translateNote(NoteInput note, Session session) {
        if (!capabilities().descriptions()) throw unavailable();
        return editor(note,session,false,()->convert(note.text(),note.sourceLanguageCode(),
                note.targetLanguageCode(),session,()->verifySession(session)));
    }

    public byte[] speakNote(NoteInput note, Session session) {
        if (!capabilities().speech()) throw unavailable();
        return editor(note,session,true,()->render(note.text(),note.sourceLanguageCode(),session));
    }

    private <T> T editor(NoteInput note, Session session, boolean speech, Supplier<T> work) {
        var languages=AiService.SUPPORTED_TRANSLATE_TARGET_CODES;
        if (!languages.contains(note.sourceLanguageCode()) || !languages.contains(note.targetLanguageCode())
                || speech != note.sourceLanguageCode().equals(note.targetLanguageCode()))
            throw new BadRequestException("Choose supported languages for this action.");
        return limited(new Operation(session,note,speech),()->{
            verifySession(session);
            T result=work.get();
            verifySession(session);
            return result;
        });
    }

    private <T> T run(Session session, ReadingRequest r, boolean speech, Supplier<T> work) {
        if (!AiService.SUPPORTED_TRANSLATE_TARGET_CODES.contains(r.sourceLanguageCode())
                || !AiService.SUPPORTED_TRANSLATE_TARGET_CODES.contains(r.targetLanguageCode())
                || (!r.description() && !ENGLISH.equals(r.sourceLanguageCode())))
            throw new BadRequestException("Unsupported language.");
        return limited(new Operation(session,r,speech),work);
    }

    private <T> T limited(Operation key, Supplier<T> work) {
        if (!slots.tryAcquire()) throw busy();
        if (!pending.add(key)) {
            slots.release();
            throw busy();
        }
        long start = System.nanoTime();
        try {
            return work.get();
        } finally {
            pending.remove(key);
            slots.release();
            log.debug("AI reading kind={} speech={} elapsedMs={}",key.source() instanceof ReadingRequest request ? request.kind() : "EDITOR",key.speech(),(System.nanoTime()-start)/1_000_000);
        }
    }

    private void charge(Session session) {
        if (!session.expires().isAfter(Instant.now())) throw new UnauthorizedException("Session expired.");
        long minute = Instant.now().getEpochSecond()/60;
        var use = usage.compute(session.user().businessId(),(id,old)->
                new Usage(minute,old==null || old.minute()!=minute ? 1 : old.count()+1));
        if (use.count()>settings.callsPerMinute()) throw busy();
    }

    @Scheduled(fixedDelay=60000)
    void clean() {
        var now=Instant.now();
        usage.values().removeIf(u->u.minute()<now.getEpochSecond()/60);
        synchronized (translations) {
            translations.values().removeIf(t->!t.until().isAfter(now) || !t.session().expires().isAfter(now));
        }
    }

    private static DomainException busy() {
        return new DomainException(HttpStatus.TOO_MANY_REQUESTS,"AI_BUSY","Reading limit reached. Please retry shortly.");
    }

    private static DomainException unavailable() {
        return new DomainException(HttpStatus.SERVICE_UNAVAILABLE,"AI_UNAVAILABLE","This reading option is unavailable.");
    }

    private static ConflictException changed() {
        return new ConflictException("The content has changed. Review the latest version.");
    }

    // A freshly returned write may still carry nanoseconds. PostgreSQL stores microseconds.
    static boolean sameVersion(Instant stored, String expected) {
        try {
            return stored.equals(Instant.parse(expected).plusNanos(500).truncatedTo(java.time.temporal.ChronoUnit.MICROS));
        } catch (java.time.DateTimeException e) {
            return false;
        }
    }

    private static boolean sameState(Instant stored, String status, String version) {
        int split=version.indexOf('|');
        return split>0 && status.equals(version.substring(split+1)) && sameVersion(stored,version.substring(0,split));
    }

    // Each domain service uses its normal read transaction. No database lock spans a provider call.
    private String source(ReadingRequest r, Session session) {
        var user = session.user();
        String text = switch (r.kind()) {
            case LISTING -> {
                var row = listings.getListing(r.id(),user,null);
                if (!sameVersion(row.updatedAt(),r.version())) throw changed();
                yield row.description();
            }
            case REQUIREMENT -> {
                var row = requirements.getRequirement(r.id(),user);
                if (!sameVersion(row.updatedAt(),r.version())) throw changed();
                yield row.description();
            }
            case OFFER -> {
                var row = offers.getOfferHistory(r.id(),user).revisions().stream()
                        .filter(o->r.id().equals(o.id())).findFirst().orElseThrow(ReadingService::changed);
                if (!sameState(row.createdAt(),row.status().name(),r.version())) throw changed();
                yield terms("Offer",row.status().name(),row.listingMaterial(),row.quantity(),row.listingUnit().name(),
                        row.pricePerUnit(),row.totalValue());
            }
            case DEAL -> {
                var row = deals.getDeal(r.id(),user);
                if (!sameState(row.updatedAt(),row.status().name(),r.version())) throw changed();
                yield terms("Deal",row.status().name(),row.listingMaterial(),row.quantity(),row.listingUnit().name(),
                        row.pricePerUnit(),row.totalValue());
            }
            case MATCH -> {
                if (r.requirementId()==null || r.explanation()==null) throw new BadRequestException("Explain this match first.");
                var row = matches.findPair(r.requirementId(),r.id(),user);
                if (!(row.listing().updatedAt()+"|"+row.requirementUpdatedAt()).equals(r.version())) throw changed();
                // Accept only an exact server-renderable ordering of the current verified facts.
                yield row.factors().stream().map(f->AiService.explanation(row,f.key()))
                        .filter(r.explanation()::equals).findFirst().orElseThrow(ReadingService::changed);
            }
        };
        if (text==null || text.isBlank()) throw new BadRequestException("There is no text to read.");
        if (text.length()>4000) throw new BadRequestException("Text is too long to read.");
        return text;
    }

    public void verifySession(Session session) {
        var user=session.user();
        var account=users.findWithBusinessById(user.id());
        if (!session.expires().isAfter(Instant.now()) || account.isEmpty()
                || account.get().getStatus()!=UserStatus.ACTIVE
                || !account.get().getBusiness().getId().equals(user.businessId()))
            throw new UnauthorizedException("Session expired.");
    }

    private void verify(ReadingRequest r, Session session, String before) {
        verifySession(session);
        if (!source(r,session).equals(before)) throw changed();
    }

    private static String terms(String kind, String status, String material, String qty, String unit,
                                String price, String total) {
        return kind+" "+status.toLowerCase(Locale.ROOT)+". "+material+". "+qty+" "+unit+
                " at "+price+" INR per "+unit+". Total "+total+" INR.";
    }

    private String convert(String original, ReadingRequest r, Session session) {
        return convert(original,r.sourceLanguageCode(),r.targetLanguageCode(),
                session,()->verify(r,session,original));
    }

    private String convert(String original, String from, String to, Session session, Runnable recheck) {
        if (!from.equals(ENGLISH) && !to.equals(ENGLISH)) {
            String intermediate = translateParts(original,from,ENGLISH,session);
            recheck.run();
            original = intermediate;
            from = ENGLISH;
        }
        return translateParts(original,from,to,session);
    }

    // Preserve dates, exact decimals, amounts, grades and units verbatim across both legs.
    private static final Pattern FACT = Pattern.compile(
            "(?i)(?:₹\\s*|\\bINR\\s*)?\\p{Nd}+(?:[.,/:-]\\p{Nd}+)*(?:\\s*(?:KG|TONNES?|PIECES?|KM|INR|%)(?![a-z]))?"
            +"|\\b(?:grade\\s+[ABC]|KG|TONNES?|PIECES?|INR)\\b");

    private String translateParts(String value, String from, String to, Session session) {
        var facts = FACT.matcher(value);
        var out = new StringBuilder();
        int cursor=0, calls=0;
        do {
            boolean found=facts.find();
            String prose=value.substring(cursor,found ? facts.start() : value.length());
            if (!prose.codePoints().anyMatch(Character::isLetter)) out.append(prose);
            else {
                out.append(prose,0,prose.length()-prose.stripLeading().length());
                var rendered = new StringJoiner(" ");
                for (String part : split(prose,1000)) {
                    if (++calls>16) throw new BadRequestException("Too many separate passages. Read the original instead.");
                    charge(session);
                    var result = sarvam.translate(part,from,to);
                    String text=result.translatedText();
                    if (!from.equals(result.sourceLanguageCode()) || text.isBlank() || text.length()>4000
                            || text.codePoints().anyMatch(Character::isDigit))
                        throw new DomainException(HttpStatus.BAD_GATEWAY,"AI_INVALID_TRANSLATION",
                                "Could not preserve the original facts. Read the original or retry.");
                    rendered.add(text);
                }
                out.append(rendered).append(prose.substring(prose.stripTrailing().length()));
            }
            if (!found) break;
            out.append(facts.group());
            cursor=facts.end();
        } while (cursor<value.length());
        if (out.length()>8000) throw new BadRequestException("Translation exceeds the reading limit.");
        return out.toString();
    }

    static List<String> split(String text, int limit) {
        var parts=new ArrayList<String>();
        String rest=text.strip();
        while (rest.length()>limit) {
            int cut=limit;
            while (cut>0 && !Character.isWhitespace(rest.charAt(cut))) cut--;
            if (cut==0) throw new BadRequestException("A single word exceeds the provider limit.");
            parts.add(rest.substring(0,cut).stripTrailing());
            rest=rest.substring(cut).stripLeading();
        }
        if (!rest.isEmpty()) parts.add(rest);
        return parts;
    }
}
