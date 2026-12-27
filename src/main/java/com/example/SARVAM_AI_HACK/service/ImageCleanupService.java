package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.repository.ListingRepository;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Value;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;

@Service
@RequiredArgsConstructor
public class ImageCleanupService {
    private static final Logger log = LoggerFactory.getLogger(ImageCleanupService.class);
    private static final int MAX_RETRIES = 3;
    private static final Duration ORPHAN_AGE = Duration.ofHours(24);

    private final ImageService images;
    private final ListingRepository listings;
    @Value("${file.storage.orphan-reconciliation.enabled:false}")
    private boolean orphanReconciliationEnabled;
    private final ConcurrentHashMap<String, Integer> retryCounts = new ConcurrentHashMap<>();

    public void deleteWhenUnreferenced(String imageKey) {
        if (imageKey == null || imageKey.isBlank()) return;
        images.finishUpload(imageKey);
        if (!tryDelete(imageKey)) {
            retryCounts.putIfAbsent(imageKey, 0);
            log.warn("Image cleanup deferred for unreferenced key {}", imageKey);
        }
    }

    @Scheduled(fixedDelayString = "${file.storage.cleanup-retry-delay-ms:60000}", initialDelayString = "${file.storage.cleanup-retry-delay-ms:60000}")
    public void retryFailedCleanup() {
        retryCounts.forEach((key, attempts) -> {
            if (tryDelete(key)) {
                retryCounts.remove(key);
            } else if (attempts + 1 >= MAX_RETRIES) {
                retryCounts.remove(key);
                log.warn("Image cleanup retries exhausted for {}; retained for orphan reconciliation", key);
            } else {
                retryCounts.replace(key, attempts, attempts + 1);
            }
        });
    }

    @Scheduled(fixedDelayString = "${file.storage.orphan-scan-delay-ms:21600000}", initialDelayString = "${file.storage.orphan-scan-initial-delay-ms:600000}")
    public void reconcileOldOrphans() {
        if (!orphanReconciliationEnabled) return;
        Instant cutoff = Instant.now().minus(ORPHAN_AGE);
        for (String key : images.imageKeysOlderThan(cutoff)) {
            if (!tryDelete(key)) retryCounts.putIfAbsent(key, 0);
        }
    }

    private boolean tryDelete(String imageKey) {
        try {
            if (listings.existsByImageKey(imageKey)) return true;
            images.deleteImage(imageKey);
            return true;
        } catch (IOException | RuntimeException ex) {
            return false;
        }
    }
}
