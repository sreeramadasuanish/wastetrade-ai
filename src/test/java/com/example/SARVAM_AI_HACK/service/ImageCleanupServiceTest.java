package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.repository.ListingRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Instant;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ImageCleanupServiceTest {
    @TempDir Path root;
    private static final byte[] PNG = new byte[]{(byte)0x89,'P','N','G',13,10,26,10,0,0,0,13};

    @Test
    void retriesTransientDeleteFailureAndKeepsReferencedImage() throws Exception {
        ImageService real = new ImageService(root.toString());
        ImageService images = spy(real);
        ListingRepository listings = mock(ListingRepository.class);
        ImageCleanupService cleanup = new ImageCleanupService(images, listings);
        var stored = images.storeListingImage(new MockMultipartFile("file", "a.png", "image/png", PNG));
        when(listings.existsByImageKey(stored.imageKey())).thenReturn(false, false, true);
        doThrow(new IOException("fixture cleanup interruption")).doCallRealMethod()
                .when(images).deleteImage(stored.imageKey());

        cleanup.deleteWhenUnreferenced(stored.imageKey());
        assertArrayEquals(PNG, images.loadImage(stored.imageKey()).bytes());
        cleanup.retryFailedCleanup();
        assertThrows(com.example.SARVAM_AI_HACK.exception.ResourceNotFoundException.class,
                () -> images.loadImage(stored.imageKey()));

        var referenced = images.storeListingImage(new MockMultipartFile("file", "b.png", "image/png", PNG));
        when(listings.existsByImageKey(referenced.imageKey())).thenReturn(true);
        cleanup.deleteWhenUnreferenced(referenced.imageKey());
        assertTrue(Files.exists(root.resolve(referenced.imageKey())));
    }

    @Test
    void reconciliationKeepsReferencedKeysAndIgnoresNestedBackupFiles() throws Exception {
        ImageService images = new ImageService(root.toString());
        ListingRepository listings = mock(ListingRepository.class);
        ImageCleanupService cleanup = new ImageCleanupService(images, listings);
        ReflectionTestUtils.setField(cleanup, "orphanReconciliationEnabled", true);
        var stored = images.storeListingImage(new MockMultipartFile("file", "old.png", "image/png", PNG));
        images.finishUpload(stored.imageKey());
        Path storedPath = root.resolve(stored.imageKey());
        Files.setLastModifiedTime(storedPath, FileTime.from(Instant.now().minusSeconds(90_000)));
        Path nested = root.resolve("listings/archive/" + UUID.randomUUID() + ".png");
        Files.createDirectories(nested.getParent());
        Files.write(nested, PNG);
        Files.setLastModifiedTime(nested, FileTime.from(Instant.now().minusSeconds(90_000)));

        assertFalse(images.imageKeysOlderThan(Instant.now().minusSeconds(86_400)).contains(
                root.relativize(nested).toString().replace('\\', '/')));
        assertTrue(images.imageKeysOlderThan(Instant.now().minusSeconds(86_400)).contains(stored.imageKey()));
        when(listings.existsByImageKey(stored.imageKey())).thenReturn(true);
        cleanup.reconcileOldOrphans();
        assertTrue(Files.exists(storedPath), "referenced images are never reconciled away");
        assertTrue(Files.exists(nested), "nested storage files are outside orphan cleanup scope");
        when(listings.existsByImageKey(stored.imageKey())).thenReturn(false);
        cleanup.reconcileOldOrphans();
        assertFalse(Files.exists(storedPath), "unreferenced old generated images can be reconciled");
    }
}
