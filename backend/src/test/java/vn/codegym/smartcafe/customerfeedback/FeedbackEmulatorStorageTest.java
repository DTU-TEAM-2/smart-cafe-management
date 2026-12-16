package vn.codegym.smartcafe.customerfeedback;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.server.ResponseStatusException;
import static org.assertj.core.api.Assertions.*;

class FeedbackEmulatorStorageTest {
    private static final String TEST_DB = "jdbc:mysql://127.0.0.1/feedback_storage_test";

    @Test void onlyAcceptsLoopbackEmulatorAndTestDatabase() {
        for (String host : List.of("https://127.0.0.1:19199", "http://example.invalid:19199",
                "http://127.0.0.1", "http://127.0.0.1:19199/path", "http://127.0.0.1:19199/?debug=true")) {
            assertThatThrownBy(() -> new FeedbackEmulatorStorage(host, TEST_DB))
                    .isInstanceOf(IllegalArgumentException.class);
        }
        assertThatThrownBy(() -> new FeedbackEmulatorStorage("http://127.0.0.1:19199",
                "jdbc:mysql://127.0.0.1/smart_cafe")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @EnabledIfEnvironmentVariable(named = "NEWS_FIREBASE_EMULATOR_HOST", matches = "http://127[.]0[.]0[.]1:[0-9]+/?")
    void uploadsReadsAndRemovesRealEmulatorBytes() throws Exception {
        String host = System.getenv("NEWS_FIREBASE_EMULATOR_HOST");
        var adapter = new FirebaseFeedbackStorage("", false, new FeedbackEmulatorStorage(host, TEST_DB));
        var input = new MockMultipartFile("images", "feedback.png", "image/png", FeedbackImagesTest.png());
        var verified = new FeedbackImages().validate(List.of(input)).getFirst();
        var saved = adapter.upload(verified);
        try {
            assertThat(saved.name()).startsWith("feedback/").endsWith(".png");
            assertThat(saved.mimeType()).isEqualTo("image/png");
            assertThat(adapter.read(saved.name())).isEqualTo(verified.bytes());
        } finally {
            adapter.delete(saved);
        }
        assertThatThrownBy(() -> adapter.read(saved.name())).isInstanceOfSatisfying(ResponseStatusException.class,
                e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
    }
}
