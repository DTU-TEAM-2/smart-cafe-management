package vn.codegym.smartcafe.customerfeedback;

import com.google.cloud.NoCredentials;
import com.google.cloud.storage.BlobId;
import com.google.cloud.storage.BlobInfo;
import com.google.cloud.storage.Storage;
import com.google.cloud.storage.StorageOptions;
import java.io.IOException;
import java.net.URI;
import java.nio.ByteBuffer;

/** The checked-in local Storage project, never a cloud project or an ADC client. */
final class FeedbackEmulatorStorage {
    private static final String PROJECT = "demo-smart-cafe-news";
    static final String BUCKET = PROJECT + ".appspot.com";
    private final Storage storage;

    FeedbackEmulatorStorage(String host, String databaseUrl) {
        URI endpoint = URI.create(host);
        if (!"http".equals(endpoint.getScheme()) || !"127.0.0.1".equals(endpoint.getHost())
                || endpoint.getPort() < 1 || endpoint.getPort() > 65535 || endpoint.getRawUserInfo() != null
                || endpoint.getRawQuery() != null || endpoint.getRawFragment() != null
                || !(endpoint.getPath().isEmpty() || "/".equals(endpoint.getPath()))
                || !databaseUrl.matches("^jdbc:mysql://[^/]+/[A-Za-z0-9_]+_test(?:\\?.*)?$")) {
            throw new IllegalArgumentException("Feedback Storage emulator requires loopback HTTP and a MySQL _test database.");
        }
        storage = StorageOptions.newBuilder().setHost(endpoint.resolve("/").toString()).setProjectId(PROJECT)
                .setCredentials(NoCredentials.getInstance()).build().getService();
    }

    void upload(String name, byte[] bytes, String contentType) throws IOException {
        // Use the same resumable endpoint as the News adapter; the emulator does not
        // accept multipart metadata in the GCS Java client's default create request.
        try (var writer = storage.writer(BlobInfo.newBuilder(BUCKET, name).setContentType(contentType).build())) {
            var buffer = ByteBuffer.wrap(bytes);
            while (buffer.hasRemaining()) writer.write(buffer);
        }
    }

    byte[] read(String name) {
        var blob = storage.get(BlobId.of(BUCKET, name));
        return blob == null ? null : blob.getContent();
    }

    void delete(String name) {
        storage.delete(BlobId.of(BUCKET, name));
    }
}
