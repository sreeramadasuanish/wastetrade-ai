package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.exception.*;
import com.example.SARVAM_AI_HACK.security.AuthenticatedUser;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import java.util.function.Supplier;

@Service
@RequiredArgsConstructor
public class EditorRecovery {
    private final JdbcTemplate db;
    private final ObjectMapper mapper;
    private static final String OWNER = " user_id=? AND business_id=? AND kind=? AND slot=? ";
    private static final String ACTIVE = " AND result_id IS NULL AND expires_at>now()";
    private static final Set<String> COMMON = Set.of("category","material","unit","quantity","location",
            "latitude","longitude","description","start","end");
    public record Preview(String kind,String text,String language) {
        boolean valid() {
            return ("translation".equals(kind) || "transcript".equals(kind))
                    && text!=null && text.length()<=16000 && language!=null && language.length()<=10;
        }
    }
    public record Content(Map<String,String> fields, String notes, Preview notePreview, Preview draftPreview) {}
    public record Write(UUID previous, UUID version, String baseline, Content content) {}
    public record Copy(UUID version, String baseline, Content content, Instant expiresAt, boolean stale) {}
    private record Receipt(UUID result, String fingerprint, String baseline, String notes) {}

    @Scheduled(fixedDelay=60000)
    public void purge() {
        db.update("DELETE FROM editor_recovery WHERE expires_at<=now()");
    }

    private ConflictException conflict() {
        return new ConflictException("This working copy changed or expired. Check your other tab and reopen the editor before saving.");
    }

    private String baseline(AuthenticatedUser user, String kind, String slot, boolean lock) {
        boolean listing = "listing".equals(kind);
        if (!listing && !"requirement".equals(kind)) throw new BadRequestException("Invalid editor.");
        if ("new".equals(slot)) return "new";
        UUID id;
        try { id = UUID.fromString(slot); }
        catch (IllegalArgumentException ex) { throw new BadRequestException("Invalid editor ID."); }
        if (!id.toString().equals(slot)) throw new BadRequestException("Invalid editor ID.");
        String query = listing ? "SELECT revision FROM listings" : "SELECT updated_at FROM requirements";
        return db.query(query+" WHERE id=? AND business_id=?"+(lock ? " FOR UPDATE" : ""),
                (rs,n) -> listing ? rs.getString(1) : rs.getTimestamp(1).toInstant().toString(),
                id,user.businessId()).stream().findFirst()
                .orElseThrow(() -> new ForbiddenException("This editor is unavailable."));
    }

    @Transactional(readOnly=true)
    public Optional<Copy> read(AuthenticatedUser user, String kind, String slot) {
        String current = baseline(user,kind,slot,false);
        return db.query("SELECT version,baseline,content,expires_at FROM editor_recovery WHERE "+OWNER+ACTIVE,
                (rs,n) -> new Copy(rs.getObject(1,UUID.class), rs.getString(2),
                        mapper.readValue(rs.getString(3),Content.class), rs.getTimestamp(4).toInstant(),
                        !current.equals(rs.getString(2))), user.id(),user.businessId(),kind,slot).stream().findFirst();
    }

    @Transactional
    public Copy write(AuthenticatedUser user, String kind, String slot, Write input) {
        String current = baseline(user,kind,slot,false);
        if (!current.equals(input.baseline())) throw new ConflictException("This record changed. Review the latest version first.");
        Content content = input.content();
        var keys = new HashSet<>(COMMON);
        keys.addAll("listing".equals(kind) ? Set.of("quality","pricePerUnit") : Set.of("minimumQuality","minPrice","maxPrice"));
        if (input.version()==null || input.version().equals(input.previous()) || content==null ||
                content.fields()==null || !keys.equals(content.fields().keySet()) ||
                content.fields().values().stream().anyMatch(v -> v==null || v.length()>16000) ||
                content.notes()==null || content.notes().length()>16000 ||
                (content.notePreview()!=null && !content.notePreview().valid()) ||
                (content.draftPreview()!=null && !content.draftPreview().valid()))
            throw new BadRequestException("Invalid working copy fields.");
        String json = mapper.writeValueAsString(content);
        if (json.length()>48000) throw new BadRequestException("Working copy is too large.");
        if (input.previous()==null) {
            db.update("DELETE FROM editor_recovery WHERE "+OWNER+" AND expires_at<=now()",user.id(),user.businessId(),kind,slot);
            db.update("""
                    INSERT INTO editor_recovery(version,user_id,business_id,kind,slot,baseline,content)
                    VALUES(?,?,?,?,?,?,?::jsonb) ON CONFLICT DO NOTHING
                    """,input.version(),user.id(),user.businessId(),kind,slot,current,json);
        } else {
            db.update("UPDATE editor_recovery SET version=?,baseline=?,content=?::jsonb,expires_at=now()+interval '24 hours' WHERE "+
                    OWNER+ACTIVE+" AND version=?",input.version(),current,json,user.id(),user.businessId(),kind,slot,input.previous());
        }
        // A retried PUT with the exact same version and content is also successful.
        return read(user,kind,slot).filter(c -> c.version().equals(input.version()) && c.content().equals(content))
                .orElseThrow(this::conflict);
    }

    @Transactional
    public void discard(AuthenticatedUser user, String kind, String slot, UUID version) {
        db.update("DELETE FROM editor_recovery WHERE "+OWNER+" AND result_id IS NULL AND version=?",
                user.id(),user.businessId(),kind,slot,version);
    }

    // Lock and consume the private version in the same transaction as the existing
    // validated business write. No publish, import, trade or profile path uses this.
    @Transactional
    public <T> T save(AuthenticatedUser user, String kind, UUID id, UUID version, boolean leaving, Object request,
                      Supplier<T> write, Function<T,UUID> identifier, Function<UUID,T> reload) {
        if (version==null) {
            if (leaving) throw conflict();
            return write.get();
        }
        String slot = id==null ? "new" : id.toString();
        var receipt = db.query("SELECT result_id,fingerprint,baseline,content->>'notes' FROM editor_recovery WHERE "+OWNER+
                        " AND version=? AND expires_at>now() FOR UPDATE",
                (rs,n)->new Receipt(rs.getObject(1,UUID.class),rs.getString(2),rs.getString(3),rs.getString(4)),
                user.id(),user.businessId(),kind,slot,version).stream().findFirst().orElseThrow(this::conflict);
        String hash;
        try {
            hash = HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(mapper.writeValueAsBytes(request)));
        } catch (java.security.NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
        if (receipt.result()!=null) {
            if (!hash.equals(receipt.fingerprint())) throw conflict();
            baseline(user,kind,receipt.result().toString(),false);
            return reload.apply(receipt.result());
        }
        if (!receipt.baseline().equals(baseline(user,kind,slot,true)))
            throw new ConflictException("This record changed. Review the latest version first.");
        if (leaving && id!=null) {
            String table = kind.equals("listing") ? "listings" : "requirements";
            if (!"DRAFT".equals(db.queryForObject("SELECT status FROM "+table+" WHERE id=?", String.class,id)))
                throw new ConflictException("Only draft records can be saved on exit.");
        }
        T saved = write.get();
        db.update("UPDATE editor_recovery SET content=NULL,result_id=?,fingerprint=?,expires_at=now()+interval '24 hours' WHERE version=?",
                identifier.apply(saved),hash,version);
        // Scratch is never part of a business record. On exit move only this
        // unsaved input to the resulting editor, without retaining the form.
        if (leaving && !receipt.notes().isBlank()) {
            String target = identifier.apply(saved).toString();
            db.update("""
                    INSERT INTO editor_recovery(version,user_id,business_id,kind,slot,baseline,content)
                    VALUES(?,?,?,?,?,?,?::jsonb)
                    """,UUID.randomUUID(),user.id(),user.businessId(),kind,target,baseline(user,kind,target,false),
                    mapper.writeValueAsString(new Content(Map.of(),receipt.notes(),null,null)));
        }
        return saved;
    }
}
