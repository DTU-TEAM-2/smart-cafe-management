package vn.codegym.smartcafe.news;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/** Local disk storage for news images when running in free/local verified-db mode without Firebase cloud. */
@Component
@Primary
@Profile("!firebase-emulator")
@ConditionalOnProperty(name = "smartcafe.news.local-storage.enabled", havingValue = "true")
class LocalNewsImageStorage implements NewsImageStorage {
    private final Path rootDir;

    LocalNewsImageStorage(@Value("${smartcafe.news.local-storage.dir:../.cache/news-images}") String dir) {
        this.rootDir = Path.of(dir).toAbsolutePath().normalize();
    }

    @Override
    public StoredImage upload(byte[] bytes, String mimeType) {
        String ext = "image/png".equals(mimeType) ? ".png" : ".jpg";
        String assetId = "news/" + UUID.randomUUID() + ext;
        Path target = resolveSafe(assetId);
        try {
            Files.createDirectories(target.getParent());
            Files.write(target, bytes);
            return new StoredImage(assetId, "https://storage.googleapis.com/local-smart-cafe/" + assetId);
        } catch (IOException failure) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Không thể lưu tệp ảnh tin tức.");
        }
    }

    @Override
    public byte[] read(String assetId) {
        Path target = resolveSafe(assetId);
        try {
            if (!Files.isRegularFile(target)) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy ảnh tin tức.");
            }
            return Files.readAllBytes(target);
        } catch (IOException failure) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Không thể đọc tệp ảnh tin tức.");
        }
    }

    @Override
    public void delete(String assetId) {
        Path target = resolveSafe(assetId);
        try {
            Files.deleteIfExists(target);
        } catch (IOException ignored) {
            // Best-effort cleanup.
        }
    }

    private Path resolveSafe(String assetId) {
        if (assetId == null || !assetId.matches("news/[a-f0-9-]{36}\\.(png|jpg)")) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy ảnh tin tức.");
        }
        Path resolved = rootDir.resolve(assetId).normalize();
        if (!resolved.startsWith(rootDir)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy ảnh tin tức.");
        }
        return resolved;
    }
}
