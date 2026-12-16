package vn.codegym.smartcafe.customerfeedback;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import vn.codegym.smartcafe.auth.TokenService;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {"spring.datasource.url=${TEST_DB_URL}", "spring.datasource.username=${TEST_DB_USERNAME}",
        "spring.datasource.password=${TEST_DB_PASSWORD:}", "spring.flyway.enabled=false",
        "smartcafe.news.firebase.emulator-host=${NEWS_FIREBASE_EMULATOR_HOST}"})
@AutoConfigureMockMvc
@ActiveProfiles("firebase-emulator")
@EnabledIfEnvironmentVariable(named = "NEWS_FIREBASE_EMULATOR_HOST", matches = "http://127[.]0[.]0[.]1:[0-9]+/?")
@EnabledIfEnvironmentVariable(named = "TEST_DB_URL", matches = "jdbc:mysql://[^/]+/[A-Za-z0-9_]+_test(?:\\?.*)?")
class FeedbackPrivateImageEmulatorTest {
    private static final String CUSTOMER_API = "/api/v1/customer/feedback";
    private static final String ADMIN_API = "/api/v1/admin/feedbacks";
    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;
    @Autowired TokenService tokens;
    @Autowired FirebaseFeedbackStorage storage;

    @Test void customerUploadIsPrivateAndOnlyAdminCanReadItsLinkedImage() throws Exception {
        assertThat(jdbc.queryForObject("SELECT DATABASE()", String.class)).endsWith("_test");
        String run = UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        String email = "feedback-" + run + "@example.invalid";
        String prefix = "dt25-" + run;
        String json = "{\"name\":\"QA Feedback\",\"email\":\"" + email + "\",\"content\":\"Private attachment QA\",\"rating\":5}";
        var file = new MockMultipartFile("images", "feedback.png", "image/png", FeedbackImagesTest.png());
        byte[] expected = new FeedbackImages().validate(List.of(file)).getFirst().bytes();

        try {
            String admin = user(prefix + "-a", "ADMIN");
            String staff = user(prefix + "-s", "STAFF");
            String customer = user(prefix + "-c", "CUSTOMER");
            mvc.perform(multipart(CUSTOMER_API)
                    .file(new MockMultipartFile("feedback", "", "application/json", json.getBytes(StandardCharsets.UTF_8)))
                    .file(file).with(csrf())).andExpect(status().isCreated());

            var row = jdbc.queryForMap("""
                    SELECT f.id AS feedback_id, m.id AS media_id, m.provider_asset_id
                    FROM feedback f JOIN feedback_images i ON i.feedback_id=f.id
                    JOIN media_assets m ON m.id=i.media_id WHERE f.author_email=?
                    """, email);
            var feedbackId = row.get("feedback_id").toString();
            var mediaId = row.get("media_id").toString();
            var objectName = row.get("provider_asset_id").toString();
            var path = ADMIN_API + "/" + feedbackId + "/images/" + mediaId + "/content";
            mvc.perform(get(ADMIN_API + "/" + feedbackId).header(HttpHeaders.AUTHORIZATION, admin))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.images[0].id").value(mediaId));
            mvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, admin)).andExpect(status().isOk())
                    .andExpect(content().contentType("image/png")).andExpect(content().bytes(expected))
                    .andExpect(header().string("Cache-Control", "no-store"));
            mvc.perform(get(path)).andExpect(status().isUnauthorized());
            for (String bearer : List.of(staff, customer)) {
                mvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, bearer)).andExpect(status().isForbidden());
            }

            var host = URI.create(System.getenv("NEWS_FIREBASE_EMULATOR_HOST"));
            var unsigned = host.resolve("/v0/b/" + FeedbackEmulatorStorage.BUCKET + "/o/"
                    + URLEncoder.encode(objectName, StandardCharsets.UTF_8) + "?alt=media");
            try (var client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build()) {
                var response = client.send(HttpRequest.newBuilder(unsigned).timeout(Duration.ofSeconds(10)).GET().build(),
                        HttpResponse.BodyHandlers.discarding());
                assertThat(response.statusCode()).isIn(401, 403);
            }

            jdbc.update("UPDATE media_assets SET deleted_at=CURRENT_TIMESTAMP WHERE id=?", mediaId);
            mvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, admin)).andExpect(status().isNotFound());
        } finally {
            cleanup(email, prefix);
        }
    }

    private void cleanup(String email, String prefix) {
        var assets = jdbc.queryForList("""
                SELECT m.id, m.provider_asset_id FROM feedback f JOIN feedback_images i ON i.feedback_id=f.id
                JOIN media_assets m ON m.id=i.media_id WHERE f.author_email=?
                """, email);
        try {
            for (var asset : assets) {
                storage.delete(new FirebaseFeedbackStorage.Uploaded(asset.get("provider_asset_id").toString(),
                        "", "image/png", 0, 0, 0));
            }
        } finally {
            jdbc.update("DELETE i FROM feedback_images i JOIN feedback f ON f.id=i.feedback_id WHERE f.author_email=?", email);
            jdbc.update("DELETE FROM feedback WHERE author_email=?", email);
            for (var asset : assets) jdbc.update("DELETE FROM media_assets WHERE id=?", asset.get("id"));
            jdbc.update("DELETE FROM users WHERE username IN (?,?,?)", prefix + "-a", prefix + "-s", prefix + "-c");
        }
    }

    private String user(String username, String role) {
        jdbc.update("INSERT INTO users(username,password_hash,full_name,email,role,status) VALUES(?,?,?,?,?,?)",
                username, "test-only", "Feedback QA", username + "@example.invalid", role, "ACTIVE");
        long id = jdbc.queryForObject("SELECT id FROM users WHERE username=?", Long.class, username);
        return "Bearer " + tokens.generateToken(id, username, role, 0);
    }
}
