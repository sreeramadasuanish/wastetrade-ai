package com.example.SARVAM_AI_HACK.ai;

import com.example.SARVAM_AI_HACK.ai.ConsistencyService.Target;
import com.example.SARVAM_AI_HACK.ai.ReadingService.Session;
import com.example.SARVAM_AI_HACK.exception.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.JsonNode;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

@Service
@RequiredArgsConstructor
public class DocumentService {
    private final JdbcTemplate db;
    private final TransactionTemplate transaction;
    private final EditorSettings settings;
    private final SarvamClient provider;
    private final ReadingService reading;
    private final DocumentRows rows;

    private record Job(UUID id,Target target,String digest,int pages,String ref,String state,int count,
                       String result,long version,Instant expires) {}
    public record Receipt(int key,UUID draftId,String error) {}
    public record Status(UUID id, Target target, String state, Instant expiresAt, List<DocumentRows.Row> rows,
                         List<Receipt> receipts) {}
    public record Edit(@Positive int key,@NotNull @Size(max=12) Map<String,@Size(max=8192) String> fields) {}
    public record Confirmation(@NotNull UUID requestId,@NotNull @AssertTrue Boolean confirmed,
                               @NotEmpty @Size(max=20) List<@NotNull @Valid Edit> rows) {}

    private static String digest(byte[] input) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(input)); }
        catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }

    private Job find(UUID id,Session s,boolean byRequest,boolean lock) {
        var found=db.query("select * from ai_document_jobs where user_id=? and business_id=? and "+
                        (byRequest?"request_id":"id")+"=?"+(lock?" for update":""),
                (r,n)->new Job(r.getObject("id",UUID.class),Target.valueOf(r.getString("target")),
                        r.getString("file_digest"),r.getInt("pages"),r.getString("provider_ref"),r.getString("state"),
                        r.getInt("row_count"),r.getString("result_digest"),r.getLong("version"),
                        r.getTimestamp("expires_at").toInstant()),s.user().id(),s.user().businessId(),id);
        if (found.isEmpty()) throw new ResourceNotFoundException("Document review not found.");
        var job=found.getFirst();
        if (!job.expires().isAfter(Instant.now()) || job.state().equals("ABANDONED"))
            throw new DomainException(HttpStatus.GONE,"DOCUMENT_EXPIRED","This review has ended. Check your saved drafts.");
        return job;
    }

    private Status status(Job job,List<DocumentRows.Row> values) {
        var saved=db.query("select row_key,draft_id from ai_document_receipts where job_id=? order by row_key",
                (r,n)->new Receipt(r.getInt(1),r.getObject(2,UUID.class),null),job.id());
        return new Status(job.id(),job.target(),job.state(),job.expires(),values,saved);
    }

    public Map<String,Long> limits() {
        EditorSettings.require(settings.documents());
        return Map.of("bytes",(long)settings.bytes,"pages",(long)settings.pages,"rows",(long)settings.rows,
                "minutes",settings.ttl.toMinutes());
    }

    public Status submit(MultipartFile file, Target target, UUID requestId, Session s) {
        EditorSettings.require(settings.documents());
        return settings.limited(s,"upload",requestId,4,()->{
            var pdf=PdfReview.read(file,settings);
            var hash=digest(pdf.bytes());
            UUID id=UUID.randomUUID();
            int created=db.update("""
                    insert into ai_document_jobs(id,user_id,business_id,request_id,target,file_digest,pages,state,expires_at)
                    values (?,?,?,?,?,?,?,'SUBMITTING',?) on conflict(user_id,business_id,request_id) do nothing
                    """,id,s.user().id(),s.user().businessId(),requestId,target.name(),hash,pdf.pages(),
                    Timestamp.from(Instant.now().plus(settings.ttl)));
            if (created==0) {
                var existing=find(requestId,s,true,false);
                if (existing.target()!=target || !existing.digest().equals(hash)) throw new ConflictException("Upload ID already used.");
                return status(existing,List.of());
            }
            // Commit the claim before network I/O. A lost response must never trigger a second paid submission.
            try {
                var response=provider.extract(pdf.bytes(),rows.schema(target));
                if (!response.path("job_id").isString()) throw EditorSettings.invalid();
                var ref=response.path("job_id").asString("");
                if (!ref.matches("[a-zA-Z0-9_-]{1,160}")) throw EditorSettings.invalid();
                db.update("""
                        update ai_document_jobs set state='PROCESSING', provider_ref=?,updated_at=now(),version=version+1
                        where id=? and state='SUBMITTING'
                        """,ref,id);
            } catch (DomainException e) {
                String state=e.getCode().equals("AI_RATE_LIMITED") || e.getMessage().contains("provider configuration")
                        ? "FAILED" : "REVIEW";
                db.update("update ai_document_jobs set state=?,version=version+1,updated_at=now() where id=? and state='SUBMITTING'",state,id);
            }
            reading.verifySession(s);
            return status(find(id,s,false,false),List.of());
        });
    }

    private static String checkedState(JsonNode result,String ref) {
        if (!result.path("job_id").asString("").equals(ref)) throw EditorSettings.invalid();
        return result.path("status").asString("");
    }

    public Status read(UUID id,Session s,boolean byRequest) {
        EditorSettings.require(settings.documents());
        var job=find(id,s,byRequest,false);
        if (!Set.of("PROCESSING","READY").contains(job.state())) return status(job,List.of());
        return settings.limited(s,"document status",job.id(),120,()->{
            if (job.state().equals("PROCESSING")) {
                var check=provider.document(job.ref(),false);
                // Access or job state can change while the provider is polling.
                reading.verifySession(s);
                var latest=find(job.id(),s,false,false);
                if (latest.version()!=job.version())
                    throw new ConflictException("Document review changed. Refresh the review.");
                switch (checkedState(check,job.ref())) {
                    case "pending","queued","processing","running","in_progress" -> {
                        return status(latest,List.of());
                    }
                    case "failed","rejected","cancelled","expired" -> {
                        db.update("update ai_document_jobs set state='FAILED',updated_at=now(),version=version+1 where id=? and version=?",
                                job.id(),job.version());
                        return status(find(job.id(),s,false,false),List.of());
                    }
                    case "completed","partially_completed" -> { }
                    default -> throw EditorSettings.invalid();
                }
            }
            var output=provider.document(job.ref(),true);
            if (!Set.of("completed","partially_completed").contains(checkedState(output,job.ref()))) throw EditorSettings.invalid();
            var candidates=rows.decode(output,job.target(),job.pages());
            String signature=digest(output.path("result").toString().getBytes(StandardCharsets.UTF_8));
            reading.verifySession(s);
            if (job.state().equals("PROCESSING"))
                db.update("""
                        update ai_document_jobs set state='READY',row_count=?,result_digest=?,version=version+1,updated_at=now()
                        where id=? and version=? and expires_at>now()
                        """,candidates.size(),signature,job.id(),job.version());
            Job current=find(job.id(),s,false,false);
            if (!signature.equals(current.result())) throw new ConflictException("Extraction changed. Stop and review the original file.");
            return status(current,candidates);
        });
    }

    public void abandon(UUID id, Session s) {
        db.update("""
                update ai_document_jobs set state='ABANDONED',provider_ref=null,result_digest=null,
                file_digest='',updated_at=now(),version=version+1 where id=? and user_id=? and business_id=?
                """,id,s.user().id(),s.user().businessId());
    }

    public List<Receipt> save(UUID id, Confirmation request, Session s) {
        EditorSettings.require(settings.documents());
        Job initial=find(id,s,false,false);
        var unique=new HashSet<Integer>();
        for (var row:request.rows())
            if (!unique.add(row.key()) || row.key()>initial.count()) throw new BadRequestException("Invalid or repeated document row.");
        var result=new ArrayList<Receipt>();
        for (var edit:request.rows()) {
            try {
                // This transaction includes the normal draft write, receipt and after-commit event registration.
                result.add(transaction.execute(tx->{
                    var job=find(id,s,false,true);
                    if (!job.state().equals("READY") || edit.key()>job.count()) throw new ConflictException("Review the document first.");
                    reading.verifySession(s);
                    var existing=db.queryForList("select draft_id from ai_document_receipts where job_id=? and row_key=?",
                            UUID.class,id,edit.key());
                    if (!existing.isEmpty()) return new Receipt(edit.key(),existing.getFirst(),null);
                    UUID draft=rows.create(job.target(),s.user(),edit.fields());
                    db.update("insert into ai_document_receipts(job_id,row_key,confirmation_id,draft_id) values(?,?,?,?)",
                            id,edit.key(),request.requestId(),draft);
                    return new Receipt(edit.key(),draft,null);
                }));
            } catch (BadRequestException e) {
                result.add(new Receipt(edit.key(),null,e.getMessage()));
            }
        }
        return result;
    }

    @Scheduled(fixedDelay=60000)
    void cleanup() {
        db.update("delete from ai_document_jobs where expires_at<=now()");
        db.update("""
                update ai_document_jobs set state='REVIEW',updated_at=now(),version=version+1
                where state='SUBMITTING' and created_at<now()-interval '2 minutes'
                """);
    }
}
