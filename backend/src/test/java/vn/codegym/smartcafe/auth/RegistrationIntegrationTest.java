package vn.codegym.smartcafe.auth;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.time.Clock;
import java.time.Instant;
import java.util.Locale;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class RegistrationIntegrationTest {

    private static final String EMAIL = "registration-flow@example.test";
    private static final String USERNAME = "register_fixture";
    private static final String PASSWORD = "CAFE123!";

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @MockitoBean EmailService mail;
    @MockitoBean Clock clock;
    private Instant now;
    private String sentCode;

    @BeforeEach
    void setup() {
        assertThat(jdbc.queryForObject("SELECT DATABASE()", String.class)).endsWith("_test");
        cleanup();
        now = Instant.now();
        when(clock.instant()).thenAnswer(invocation -> now);
        doAnswer(invocation -> {
            sentCode = invocation.getArgument(1);
            return null;
        }).when(mail).sendOtpEmail(eq(EMAIL), anyString(), eq("REGISTER"), anyLong());
    }

    @AfterEach
    void cleanup() {
        jdbc.update("""
                DELETE FROM auth_otp_limits WHERE purpose = 'REGISTER'
                  AND email_key IN (SELECT id FROM auth_otp_challenges WHERE email = ? AND purpose = 'REGISTER')
                """, EMAIL);
        jdbc.update("DELETE FROM auth_otp_challenges WHERE email = ?", EMAIL);
        jdbc.update("DELETE FROM users WHERE email = ?", EMAIL);
    }

    @Test
    void createsOneCustomerOnlyAfterVerificationAndSupportsLogin() throws Exception {
        String token = start();
        assertThat(customerCount()).isZero();
        send("/login", "{\"username\":\"" + USERNAME + "\",\"password\":\"" + PASSWORD + "\"}")
                .andExpect(status().isUnauthorized());

        verify(token, sentCode, details("somebody_else", EMAIL, PASSWORD, PASSWORD))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("REGISTRATION_EXPIRED"));
        assertThat(customerCount()).isZero();

        try (var executor = Executors.newFixedThreadPool(2)) {
            var first = executor.submit(() -> verify(token, sentCode, validDetails()).andExpect(status().isCreated()));
            var second = executor.submit(() -> verify(token, sentCode, validDetails()).andExpect(status().isCreated()));
            first.get(10, TimeUnit.SECONDS);
            second.get(10, TimeUnit.SECONDS);
        }
        assertThat(customerCount()).isOne();
        assertThat(jdbc.queryForObject("SELECT role FROM users WHERE email = ?", String.class, EMAIL)).isEqualTo("CUSTOMER");
        assertThat(jdbc.queryForObject("SELECT email_verified_at IS NOT NULL FROM users WHERE email = ?", Boolean.class, EMAIL)).isTrue();
        send("/login", "{\"username\":\"" + USERNAME + "\",\"password\":\"" + PASSWORD + "\"}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.user.role").value("CUSTOMER"));
    }

    @Test
    void wrongAttemptsSurviveReplacementAndLockAddressForExactlyOneDay() throws Exception {
        String first = start();
        for (int attempt = 1; attempt <= 3; attempt++) {
            verify(first, wrongCode(), validDetails()).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.fieldErrors.otp").isString());
        }
        now = now.plusSeconds(601);
        verify(first, sentCode, validDetails()).andExpect(jsonPath("$.code").value("REGISTRATION_EXPIRED"));
        String second = JsonPath.read(resend(first, validDetails()).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(), "$.registrationToken");
        verify(second, wrongCode(), validDetails()).andExpect(jsonPath("$.fieldErrors.otp").value("Mã OTP không đúng. Bạn còn 1 lần thử."));
        verify(second, wrongCode(), validDetails()).andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "86400"));
        verify(second, sentCode, validDetails()).andExpect(status().isTooManyRequests());
        resend(second, validDetails()).andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "86400"));
        assertThat(customerCount()).isZero();
        now = now.plusSeconds(86399);
        send("/register", details("different_name", EMAIL.toUpperCase(Locale.ROOT), PASSWORD, PASSWORD))
                .andExpect(status().isTooManyRequests()).andExpect(header().string("Retry-After", "1"))
                .andExpect(jsonPath("$.fieldErrors.email").isString());
        now = now.plusSeconds(1);
        verify(start(), sentCode, validDetails()).andExpect(status().isCreated());
        assertThat(customerCount()).isOne();
    }

    @Test
    void resendChecksOwnershipAndCooldownThenReplacesTheCode() throws Exception {
        String first = start();
        String firstCode = sentCode;
        resend(first, validDetails()).andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "60"));
        now = now.plusSeconds(60);
        resend(first, details("different_user", EMAIL, PASSWORD, PASSWORD))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("REGISTRATION_EXPIRED"));
        String second = JsonPath.read(resend(first, validDetails()).andExpect(status().isOk())
                .andExpect(jsonPath("$.retryAfterSeconds").value(60)).andReturn().getResponse().getContentAsString(),
                "$.registrationToken");
        assertThat(sentCode).isNotEqualTo(firstCode);
        assertThat(second).isNotEqualTo(first);
        verify(first, firstCode, validDetails()).andExpect(jsonPath("$.code").value("REGISTRATION_EXPIRED"));
        assertThat(customerCount()).isZero();
        verify(second, sentCode, validDetails()).andExpect(status().isCreated());
        now = now.plusSeconds(60);
        resend(second, validDetails()).andExpect(status().isBadRequest());
        Mockito.verify(mail, times(2)).sendOtpEmail(eq(EMAIL), anyString(), eq("REGISTER"), anyLong());
    }

    @Test
    void failedResendPreservesThePreviousCodeAndTheSendCooldown() throws Exception {
        String first = start();
        now = now.plusSeconds(60);
        doThrow(new IllegalStateException("test SMTP rejection")).when(mail).sendOtpEmail(eq(EMAIL), anyString(), eq("REGISTER"), anyLong());
        resend(first, validDetails()).andExpect(status().isServiceUnavailable())
                .andExpect(header().string("Retry-After", "60"));
        resend(first, validDetails()).andExpect(status().isTooManyRequests());
        assertThat(customerCount()).isZero();
        verify(first, sentCode, validDetails()).andExpect(status().isCreated());
    }

    @Test
    void expiredRegistrationNeedsANewStart() throws Exception {
        String token = start();
        now = now.plusSeconds(86400);
        resend(token, validDetails()).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("REGISTRATION_EXPIRED"));
        Mockito.verify(mail, times(1)).sendOtpEmail(eq(EMAIL), anyString(), eq("REGISTER"), anyLong());
        assertThat(start()).isNotEqualTo(token);
    }

    @Test
    void rejectsInvalidFieldsAndKeepsFailedMailOutOfVerification() throws Exception {
        send("/register", details("", "not-an-email", "Cafe1234", "mismatch"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.username").isString()).andExpect(jsonPath("$.fieldErrors.email").isString())
                .andExpect(jsonPath("$.fieldErrors.password").isString()).andExpect(jsonPath("$.fieldErrors.confirmPassword").isString());
        verifyNoInteractions(mail);
        doThrow(new IllegalStateException("test SMTP rejection")).when(mail).sendOtpEmail(eq(EMAIL), anyString(), eq("REGISTER"), anyLong());
        send("/register", validDetails()).andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.registrationToken").doesNotExist());
        assertThat(customerCount()).isZero();
        String id = jdbc.queryForObject("SELECT id FROM auth_otp_challenges WHERE email = ?", String.class, EMAIL);
        send("/verify-otp", "{\"challengeId\":\"" + id + "\",\"otp\":\"000000\"}").andExpect(status().isBadRequest());
        send("/resend-otp", "{\"challengeId\":\"" + id + "\"}").andExpect(status().isBadRequest());
        assertThat(jdbc.queryForObject("SELECT attempts FROM auth_otp_challenges WHERE id = ?", Integer.class, id)).isZero();
    }

    private int customerCount() {
        return jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE email = ?", Integer.class, EMAIL);
    }

    private String start() throws Exception {
        String body = send("/register", validDetails()).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(sentCode).matches("[0-9]{6}");
        return JsonPath.read(body, "$.registrationToken");
    }

    private String wrongCode() { return "000000".equals(sentCode) ? "000001" : "000000"; }

    private ResultActions verify(String token, String code, String registration) throws Exception {
        return send("/register/verify", """
                {"registration":%s,"registrationToken":"%s","otp":"%s"}
                """.formatted(registration, token, code));
    }

    private ResultActions resend(String token, String registration) throws Exception {
        return send("/register/resend", """
                {"registration":%s,"registrationToken":"%s"}
                """.formatted(registration, token));
    }

    private ResultActions send(String path, String json) throws Exception {
        return mvc.perform(post("/api/v1/auth" + path).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private String validDetails() { return details(USERNAME, EMAIL, PASSWORD, PASSWORD); }

    private String details(String username, String email, String password, String confirmPassword) {
        return """
                {"username":"%s","email":"%s","password":"%s","confirmPassword":"%s","role":"ADMIN"}
                """.formatted(username, email, password, confirmPassword);
    }
}
