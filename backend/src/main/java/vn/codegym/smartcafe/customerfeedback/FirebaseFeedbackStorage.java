package vn.codegym.smartcafe.customerfeedback;

import com.google.auth.oauth2.GoogleCredentials;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.cloud.StorageClient;
import java.io.IOException;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
public class FirebaseFeedbackStorage {
    private final String bucketName;
    private final boolean enabled;
    private final FeedbackEmulatorStorage emulator;
    private FirebaseApp app;
    @Autowired
    public FirebaseFeedbackStorage(@Value("${feedback.firebase.bucket:}") String bucketName,
            @Value("${feedback.firebase.enabled:false}") boolean enabled,
            @Value("${smartcafe.news.firebase.emulator-host:}") String emulatorHost,
            @Value("${spring.datasource.url:}") String databaseUrl, Environment environment) {
        this(bucketName, enabled, environment.acceptsProfiles(Profiles.of("firebase-emulator"))
                ? new FeedbackEmulatorStorage(emulatorHost, databaseUrl) : null);
    }

    FirebaseFeedbackStorage(String bucketName, boolean enabled) {
        this(bucketName, enabled, null);
    }

    FirebaseFeedbackStorage(String bucketName, boolean enabled, FeedbackEmulatorStorage emulator) {
        this.bucketName = emulator == null ? bucketName : FeedbackEmulatorStorage.BUCKET;
        this.enabled = enabled;
        this.emulator = emulator;
    }

    public record Uploaded(String name, String url, String mimeType, long size, int width, int height) { }

    public Uploaded upload(FeedbackImages.Image image) {
        String name = "feedback/" + UUID.randomUUID() + "." + image.extension();
        try {
            if (emulator == null) {
                StorageClient.getInstance(app()).bucket(bucketName).create(name, image.bytes(), image.contentType());
            } else {
                emulator.upload(name, image.bytes(), image.contentType());
            }
            // Persist the same private metadata shape; browsers use the authorized proxy.
            return new Uploaded(name, "https://storage.googleapis.com/" + bucketName + "/" + name,
                    image.contentType(), image.bytes().length, image.width(), image.height());
        } catch (IOException | RuntimeException error) {
            if (emulator != null) {
                try { emulator.delete(name); } catch (RuntimeException ignored) { }
            }
            throw new IllegalStateException("Dịch vụ ảnh phản hồi chưa sẵn sàng.");
        }
    }

    public void delete(Uploaded image) {
        if (emulator != null) {
            emulator.delete(image.name());
            return;
        }
        var blob = StorageClient.getInstance(app()).bucket(bucketName).get(image.name());
        if (blob != null) blob.delete();
    }

    public byte[] read(String name) {
        if (name == null || name.isBlank() || name.contains("..")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Định danh ảnh không hợp lệ.");
        }
        try {
            if (emulator != null) {
                byte[] bytes = emulator.read(name);
                if (bytes == null) {
                    throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy ảnh trên bộ lưu trữ.");
                }
                return bytes;
            }
            var blob = StorageClient.getInstance(app()).bucket(bucketName).get(name);
            if (blob == null || !blob.exists()) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy ảnh trên bộ lưu trữ.");
            }
            return blob.getContent();
        } catch (ResponseStatusException error) {
            throw error;
        } catch (IllegalStateException error) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, error.getMessage());
        } catch (RuntimeException error) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Dịch vụ ảnh phản hồi chưa sẵn sàng.");
        }
    }

    private synchronized FirebaseApp app() {
        if (!enabled || bucketName.isBlank() || !bucketName.matches("[a-z0-9][a-z0-9._-]{2,220}"))
            throw new IllegalStateException("Dịch vụ ảnh phản hồi chưa được cấu hình.");
        if (app == null) {
            try {
                var options = FirebaseOptions.builder().setCredentials(GoogleCredentials.getApplicationDefault()).setStorageBucket(bucketName).build();
                app = FirebaseApp.initializeApp(options, "feedback-" + UUID.randomUUID());
            } catch (IOException error) { throw new IllegalStateException("Dịch vụ ảnh phản hồi chưa được cấu hình."); }
        }
        return app;
    }
}
