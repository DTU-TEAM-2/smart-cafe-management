package vn.codegym.smartcafe.customersession;

import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import vn.codegym.smartcafe.auth.TokenService;
import vn.codegym.smartcafe.customeractions.CustomerAccess;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=${TEST_DB_URL}", "spring.datasource.username=${TEST_DB_USERNAME}",
        "spring.datasource.password=${TEST_DB_PASSWORD:}", "smartcafe.auth.token-secret=guest-qr-integration-local-only-test-secret"
})
@AutoConfigureMockMvc
@EnabledIfEnvironmentVariable(named = "TEST_DB_URL", matches = "jdbc:mysql:.*")
@Transactional
class GuestTableSessionMySqlTest {
    private static final long ADMIN = 81901;
    private static final long STAFF = 81902;
    private static final long TABLE = 81901;
    private static final String QR = "7d57e0b0-dfca-4ed3-846a-5b77e4451901";
    private static final String OTHER_QR = "7d57e0b0-dfca-4ed3-846a-5b77e4451902";
    private static final String ROOT = "/api/v1/customer/tables/qr/";
    private static final String OPEN = "/api/v1/admin/tables/" + TABLE + "/guest-session";
    private final JsonMapper json = JsonMapper.builder().build();

    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;
    @Autowired TokenService tokens;

    @Test
    void adminOpensOnceAndTwoDevicesJoinWithDistinctWorkingOrderCredentials() throws Exception {
        fixtures();
        var first = open();
        var reopened = open();
        String session = first.get("sessionId").asText();
        assertThat(reopened.get("sessionId").asText()).isEqualTo(session);
        assertThat(Instant.parse(first.get("joinExpiresAt").asText())).isAfter(Instant.now());
        assertThat(jdbc.queryForObject("SELECT opened_by_user_id FROM table_sessions WHERE id=?", Long.class, session))
                .isEqualTo(ADMIN);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM table_sessions WHERE table_id=?", Long.class, TABLE))
                .isEqualTo(1L);

        var deviceA = join(first.get("joinProof").asText());
        var deviceB = join(reopened.get("joinProof").asText());
        assertThat(deviceA.get("sessionId").asText()).isEqualTo(session);
        assertThat(deviceA.get("tableNumber").asText()).isEqualTo("QR-A");
        assertThat(Instant.parse(deviceA.get("expiresAt").asText())).isAfter(Instant.now());
        String token = deviceA.get("token").asText();
        assertThat(token).isNotEqualTo(deviceB.get("token").asText());
        assertThat(jdbc.queryForList("SELECT access_token_hash FROM session_clients WHERE session_id=?", String.class, session))
                .containsExactlyInAnyOrder(CustomerAccess.hash(token), CustomerAccess.hash(deviceB.get("token").asText()));

        mvc.perform(post("/api/v1/customer/sessions/" + session + "/orders").with(csrf())
                    .header("Authorization", "Bearer " + token).header("Idempotency-Key", "QR-smoke")
                    .contentType("application/json").content("""
                        {"items":[{"menuItemId":"81901","quantity":2,"expectedUnitPrice":"28000"}]}
                        """))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalAmount").value("56000"));
    }

    @Test
    void anonymousAndStaffCannotOpenAndJoinUsesCsrfAndTableScopedProof() throws Exception {
        fixtures();
        mvc.perform(post(OPEN)).andExpect(status().isUnauthorized());
        mvc.perform(post(OPEN).header("Authorization", bearer(STAFF, "qr-fixture-staff", "STAFF")))
                .andExpect(status().isForbidden());
        mvc.perform(post(OPEN).header("Authorization", bearer(ADMIN, "qr-fixture-admin", "ADMIN"))
                .header("Sec-Fetch-Site", "cross-site")).andExpect(status().isForbidden());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM table_sessions WHERE table_id=?", Long.class, TABLE)).isZero();
        var opened = open();
        String proof = opened.get("joinProof").asText();
        String payload = json.writeValueAsString(new CustomerTableController.Join(proof, null));
        mvc.perform(post(ROOT + QR + "/join").contentType("application/json").content(payload))
                .andExpect(status().isForbidden());
        mvc.perform(post(ROOT + OTHER_QR + "/join").with(csrf()).contentType("application/json").content(payload))
                .andExpect(status().isForbidden());
        mvc.perform(post(ROOT + QR + "/join").with(csrf()).contentType("application/json")
                .content(json.writeValueAsString(new CustomerTableController.Join("1" + proof.substring(proof.indexOf('.')), null))))
                .andExpect(status().isForbidden());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM session_clients WHERE session_id=?", Long.class,
                opened.get("sessionId").asText())).isZero();
    }

    @Test
    void paidOrCheckoutSessionRejectsJoinsAndAProofCannotJoinTheNextSession() throws Exception {
        fixtures();
        var opened = open();
        String session = opened.get("sessionId").asText();
        String oldProof = opened.get("joinProof").asText();
        String payload = json.writeValueAsString(new CustomerTableController.Join(oldProof, null));
        jdbc.update("UPDATE table_sessions SET status='CHECKOUT' WHERE id=?", session);
        mvc.perform(post(ROOT + QR + "/join").with(csrf()).contentType("application/json").content(payload))
                .andExpect(status().isConflict());
        mvc.perform(post(OPEN).header("Authorization", bearer(ADMIN, "qr-fixture-admin", "ADMIN")))
                .andExpect(status().isConflict());
        jdbc.update("UPDATE table_sessions SET status='CLOSED',closed_by_user_id=?,ended_at=GREATEST(started_at,UTC_TIMESTAMP(6)) WHERE id=?", ADMIN, session);
        mvc.perform(post(ROOT + QR + "/join").with(csrf()).contentType("application/json").content(payload))
                .andExpect(status().isConflict());
        var replacement = open();
        assertThat(replacement.get("sessionId").asText()).isNotEqualTo(session);
        mvc.perform(post(ROOT + QR + "/join").with(csrf()).contentType("application/json").content(payload))
                .andExpect(status().isForbidden());
        assertThat(join(replacement.get("joinProof").asText()).get("sessionId").asText())
                .isEqualTo(replacement.get("sessionId").asText());
    }

    @Test
    void retryAfterLostResponseReturnsTheOriginalBearerEvenAtDeviceCapacity() throws Exception {
        fixtures();
        var opened = open();
        String session = opened.get("sessionId").asText();
        String proof = opened.get("joinProof").asText();
        String attemptId = "7d57e0b0-dfca-4ed3-846a-5b77e4451999";
        var first = join(proof, attemptId);
        for (int i = 0; i < 31; i++) join(proof);
        var replayed = join(proof, attemptId);
        assertThat(replayed).isEqualTo(first);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM session_clients WHERE session_id=?", Long.class, session))
                .isEqualTo(32L);

        var payload = json.writeValueAsString(new CustomerTableController.Join(proof, attemptId));
        var expiredProof = "1" + proof.substring(proof.indexOf('.'));
        mvc.perform(post(ROOT + QR + "/join").with(csrf()).contentType("application/json")
                .content(json.writeValueAsString(new CustomerTableController.Join(expiredProof, attemptId))))
                .andExpect(status().isForbidden());
        jdbc.update("UPDATE session_clients SET revoked_at=UTC_TIMESTAMP(6) WHERE session_id=? AND access_token_hash=?",
                session, CustomerAccess.hash(first.get("token").asText()));
        mvc.perform(post(ROOT + QR + "/join").with(csrf()).contentType("application/json").content(payload))
                .andExpect(status().isForbidden());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM session_clients WHERE session_id=?", Long.class, session))
                .isEqualTo(32L);
    }

    private void fixtures() {
        assertThat(jdbc.queryForObject("SELECT DATABASE()", String.class)).endsWith("_test");
        jdbc.update("""
                INSERT INTO users(id,username,password_hash,full_name,email,role,status) VALUES
                (81901,'qr-fixture-admin','test-only','QA Admin','qr-admin@example.invalid','ADMIN','ACTIVE'),
                (81902,'qr-fixture-staff','test-only','QA Staff','qr-staff@example.invalid','STAFF','ACTIVE')
                """);
        jdbc.update("INSERT INTO cafe_tables(id,code,name,qr_public_id) VALUES(81901,'QR-A','QR A',?),(81902,'QR-B','QR B',?)", QR, OTHER_QR);
        jdbc.update("INSERT INTO menu_categories(id,code,name) VALUES (81901,'QR-QA-CAT','QA Category')");
        jdbc.update("INSERT INTO menu_items(id,category_id,code,name,price) VALUES (81901,81901,'QR-QA-ITEM','QA Coffee',28000)");
    }

    private String bearer(long id, String username, String role) {
        return "Bearer " + tokens.generateToken(id, username, role, 0);
    }

    private JsonNode open() throws Exception {
        var response = mvc.perform(post(OPEN).header("Authorization", bearer(ADMIN, "qr-fixture-admin", "ADMIN")))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.qrPublicId").value(QR)).andReturn().getResponse();
        return json.readTree(response.getContentAsString());
    }

    private JsonNode join(String proof) throws Exception {
        return join(proof, null);
    }

    private JsonNode join(String proof, String attemptId) throws Exception {
        var response = mvc.perform(post(ROOT + QR + "/join").with(csrf()).contentType("application/json")
                        .content(json.writeValueAsString(new CustomerTableController.Join(proof, attemptId))))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andReturn().getResponse();
        return json.readTree(response.getContentAsString());
    }
}
