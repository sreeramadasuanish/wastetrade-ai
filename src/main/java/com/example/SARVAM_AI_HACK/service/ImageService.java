package com.example.SARVAM_AI_HACK.service;

import com.example.SARVAM_AI_HACK.exception.BadRequestException;
import com.example.SARVAM_AI_HACK.exception.ResourceNotFoundException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.StandardOpenOption;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
public class ImageService {

    public static final long MAX_IMAGE_BYTES = 5L * 1024L * 1024L; // 5 MB

    private static final Map<String, String> ALLOWED_CONTENT_TYPES = Map.of(
            "image/jpeg", ".jpg",
            "image/png", ".png",
            "image/webp", ".webp"
    );
    private static final Pattern GENERATED_IMAGE = Pattern.compile(
            "(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|png|webp)(\\.upload)?$");

    private final Path storageRoot;
    private final Set<String> inFlight = ConcurrentHashMap.newKeySet();

    public ImageService(@Value("${file.storage.local-root:./storage}") String localRoot) {
        this.storageRoot = Paths.get(localRoot).toAbsolutePath().normalize();
    }

    public record StoredImage(String imageKey, String contentType, long sizeBytes) {
    }

    public record LoadedImage(byte[] bytes, String contentType) {
    }

    public StoredImage storeListingImage(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BadRequestException("Please choose an image file to upload.");
        }
        if (file.getSize() > MAX_IMAGE_BYTES) {
            throw new BadRequestException("Image file must be 5 MB or smaller.");
        }

        String declaredType = file.getContentType() == null
                ? ""
                : file.getContentType().trim().toLowerCase(Locale.ROOT);
        String extension = ALLOWED_CONTENT_TYPES.get(declaredType);
        if (extension == null) {
            throw new BadRequestException("Only JPEG, PNG, and WebP images are supported.");
        }

        try {
            byte[] header = readHeader(file, 12);
            if (!matchesMagicBytes(declaredType, header)) {
                throw new BadRequestException("The uploaded file is not a valid JPEG, PNG, or WebP image.");
            }

            Path directory = storageRoot.resolve("listings").normalize();
            ensureInsideRoot(directory);
            Files.createDirectories(directory);

            String fileName = UUID.randomUUID() + extension;
            Path target = directory.resolve(fileName).normalize();
            ensureInsideRoot(target);
            Path temporary = directory.resolve(fileName + ".upload").normalize();
            ensureInsideRoot(temporary);
            String imageKey = "listings/" + fileName;
            inFlight.add(imageKey);
            try {
                try (InputStream in = file.getInputStream()) {
                    Files.copy(in, temporary, StandardCopyOption.REPLACE_EXISTING);
                }
                try (FileChannel channel = FileChannel.open(temporary, StandardOpenOption.WRITE)) {
                    channel.force(true);
                }
                try {
                    Files.move(temporary, target, StandardCopyOption.ATOMIC_MOVE);
                } catch (AtomicMoveNotSupportedException ignored) {
                    Files.move(temporary, target);
                }
            } catch (IOException ex) {
                try { Files.deleteIfExists(temporary); } catch (IOException ignored) {}
                try { Files.deleteIfExists(target); } catch (IOException ignored) {}
                finally { inFlight.remove(imageKey); }
                throw ex;
            }

            return new StoredImage(imageKey, declaredType, file.getSize());
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to store listing image.", ex);
        }
    }

    public LoadedImage loadImage(String imageKey) {
        if (imageKey == null || imageKey.isBlank()) {
            throw new ResourceNotFoundException("No image is available for this listing.");
        }
        Path path = resolveKey(imageKey);
        if (!Files.exists(path) || !Files.isRegularFile(path)) {
            throw new ResourceNotFoundException("Listing image could not be found.");
        }
        try {
            byte[] bytes = Files.readAllBytes(path);
            return new LoadedImage(bytes, detectContentType(imageKey));
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to read listing image.", ex);
        }
    }

    public void deleteQuietly(String imageKey) {
        if (imageKey == null || imageKey.isBlank()) {
            return;
        }
        try {
            Path path = resolveKey(imageKey);
            Files.deleteIfExists(path);
        } catch (Exception ignored) {
            // Best-effort cleanup of replaced or deleted listing images
        }
    }

    public void deleteImage(String imageKey) throws IOException {
        if (imageKey == null || imageKey.isBlank()) return;
        Files.deleteIfExists(resolveKey(imageKey));
    }

    public void finishUpload(String imageKey) {
        if (imageKey != null) inFlight.remove(imageKey);
    }

    public boolean isUploadInFlight(String imageKey) {
        return inFlight.contains(imageKey);
    }

    public java.util.List<String> imageKeysOlderThan(Instant cutoff) {
        Path directory = storageRoot.resolve("listings");
        if (!Files.isDirectory(directory)) return java.util.List.of();
        try (var paths = Files.list(directory)) {
            return paths.filter(Files::isRegularFile)
                    .filter(path -> GENERATED_IMAGE.matcher(path.getFileName().toString()).matches())
                    .filter(path -> {
                        String key = storageRoot.relativize(path).toString().replace('\\', '/');
                        String finalKey = key.endsWith(".upload") ? key.substring(0, key.length() - 7) : key;
                        return !inFlight.contains(finalKey);
                    })
                    .filter(path -> {
                        try { return Files.getLastModifiedTime(path).toInstant().isBefore(cutoff); }
                        catch (IOException ignored) { return false; }
                    })
                    .map(path -> storageRoot.relativize(path).toString().replace('\\', '/'))
                    .toList();
        } catch (IOException ex) {
            return java.util.List.of();
        }
    }

    private Path resolveKey(String imageKey) {
        Path resolved = storageRoot.resolve(imageKey).normalize();
        ensureInsideRoot(resolved);
        return resolved;
    }

    private void ensureInsideRoot(Path candidate) {
        if (!candidate.startsWith(storageRoot)) {
            throw new BadRequestException("Invalid image reference.");
        }
    }

    private byte[] readHeader(MultipartFile file, int length) throws IOException {
        try (InputStream in = file.getInputStream()) {
            return in.readNBytes(length);
        }
    }

    private boolean matchesMagicBytes(String contentType, byte[] h) {
        return switch (contentType) {
            case "image/jpeg" -> h.length >= 3
                    && (h[0] & 0xFF) == 0xFF
                    && (h[1] & 0xFF) == 0xD8
                    && (h[2] & 0xFF) == 0xFF;
            case "image/png" -> h.length >= 8
                    && (h[0] & 0xFF) == 0x89
                    && h[1] == 'P' && h[2] == 'N' && h[3] == 'G'
                    && (h[4] & 0xFF) == 0x0D && (h[5] & 0xFF) == 0x0A
                    && (h[6] & 0xFF) == 0x1A && (h[7] & 0xFF) == 0x0A;
            case "image/webp" -> h.length >= 12
                    && h[0] == 'R' && h[1] == 'I' && h[2] == 'F' && h[3] == 'F'
                    && h[8] == 'W' && h[9] == 'E' && h[10] == 'B' && h[11] == 'P';
            default -> false;
        };
    }

    private String detectContentType(String imageKey) {
        String lower = imageKey.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".webp")) return "image/webp";
        return "image/jpeg";
    }
}
