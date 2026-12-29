package com.example.SARVAM_AI_HACK.ai;

import com.example.SARVAM_AI_HACK.exception.DomainException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Supplier;

@Component
@Slf4j
public class EditorSettings {
    private final SarvamProperties properties;
    public EditorSettings(SarvamProperties properties) { this.properties=properties; }
    @Value("${ai.check.enabled:false}") private boolean check;
    @Value("${ai.documents.enabled:false}") private boolean upload;
    @Value("${sarvam.prism.model:sarvam-prism}") String prism;
    @Value("${ai.documents.max-bytes:5242880}") int bytes;
    @Value("${ai.documents.max-pages:10}") int pages;
    @Value("${ai.documents.max-rows:20}") int rows;
    @Value("${ai.documents.ttl:PT1H}") Duration ttl;
    @Value("${ai.dictate.enabled:false}") private boolean dictate;
    public boolean dictation() { return dictate && properties.isConfigured(); }
    public boolean checks() { return check && properties.isConfigured() && "sarvam-prism".equals(prism); }
    public boolean documents() {
        return upload && properties.isConfigured() && bytes>0 && bytes<=5242880 && pages>0 && pages<=10
                && rows>0 && rows<=20 && ttl.toMinutes()>=1 && ttl.toMinutes()<=1440;
    }
    static void require(boolean enabled) {
        if (!enabled) throw new DomainException(HttpStatus.SERVICE_UNAVAILABLE,"AI_UNAVAILABLE",
                "This assistant is unavailable. You can continue manually.");
    }
    static DomainException invalid() {
        return new DomainException(HttpStatus.BAD_GATEWAY,"AI_INVALID_RESULT","Could not verify the provider result. Continue manually.");
    }
    private final Semaphore slots=new Semaphore(4);
    private record Key(UUID business, String action) {}
    private record Usage(long minute,int count) {}
    private final Map<Key,Usage> usage=new ConcurrentHashMap<>();
    private final Set<List<?>> pending=ConcurrentHashMap.newKeySet();
    @Scheduled(fixedDelay=60000)
    void clean() { usage.values().removeIf(u->u.minute()<System.currentTimeMillis()/60000); }

    <T> T limited(ReadingService.Session session, String action, Object input, int limit, Supplier<T> work) {
        var key=new Key(session.user().businessId(),action);
        var request=List.of(key,session.user().id(),input);
        var busy=new DomainException(HttpStatus.TOO_MANY_REQUESTS,"AI_BUSY","Please wait before trying again.");
        if (!slots.tryAcquire()) throw busy;
        if (!pending.add(request)) { slots.release(); throw busy; }
        long start=System.nanoTime();
        String result="success";
        try {
            long minute=System.currentTimeMillis()/60000;
            var use=usage.compute(key,(k,v)->new Usage(minute,v==null || v.minute()!=minute ? 1 : v.count()+1));
            if (use.count()>limit) throw busy;
            return work.get();
        } catch (RuntimeException e) {
            result=e instanceof DomainException d ? d.getCode() : "failure";
            throw e;
        } finally {
            pending.remove(request);
            slots.release();
            log.debug("AI operation={} result={} elapsedMs={}",action,result,(System.nanoTime()-start)/1000000);
        }
    }
}
