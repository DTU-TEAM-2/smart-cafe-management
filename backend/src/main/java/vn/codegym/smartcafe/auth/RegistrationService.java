package vn.codegym.smartcafe.auth;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

@Service
public class RegistrationService {

    private static final String PURPOSE = "REGISTER";
    private static final int MAX_ATTEMPTS = 5;
    private static final Duration EMAIL_LOCK = Duration.ofDays(1);
    private static final long SEND_COOLDOWN_SECONDS = 60;
    private static final Pattern EMAIL = Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");
    private static final Pattern USERNAME = Pattern.compile("[A-Za-z0-9._-]{1,64}");
    private static final Pattern UPPERCASE = Pattern.compile("\\p{Lu}");
    private static final Pattern DIGIT = Pattern.compile("\\p{Nd}");
    private static final Pattern SPECIAL = Pattern.compile("[\\p{P}\\p{S}]");

    private final AuthRepository repository;
    private final TokenService tokens;
    private final EmailService mail;
    private final PasswordEncoder passwords;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();
    private final long otpValiditySeconds;
    private final long registrationValiditySeconds;
    private final TransactionTemplate transaction;

    public RegistrationService(AuthRepository repository, TokenService tokens, EmailService mail,
                               PasswordEncoder passwords, Clock clock, PlatformTransactionManager manager,
                               @Value("${smartcafe.auth.otp-validity-seconds:600}") long otpValiditySeconds,
                               @Value("${smartcafe.auth.pending-registration-validity-seconds:86400}") long registrationValiditySeconds) {
        this.repository = repository;
        this.tokens = tokens;
        this.mail = mail;
        this.passwords = passwords;
        this.clock = clock;
        this.otpValiditySeconds = otpValiditySeconds;
        this.registrationValiditySeconds = registrationValiditySeconds;
        this.transaction = new TransactionTemplate(manager);
    }

    record Details(String username, String email, String password, String confirmPassword) {}

    record StartResponse(String registrationToken, long expiresInSeconds, long retryAfterSeconds) {}

    private record Delivery(OtpChallengeRecord generation, String otp) {}

    StartResponse start(Details input) {
        return send(validate(input), null);
    }

    StartResponse resend(Details input, String registrationToken) {
        if (registrationToken == null || !registrationToken.matches("[0-9a-f]{64}")) throw expired();
        return send(validate(input), registrationToken);
    }

    private StartResponse send(Details details, String registrationToken) {
        String id = challengeId(details.email());
        boolean resend = registrationToken != null;
        Delivery delivery = transaction.execute(status -> {
            Instant requestedAt = now();
            Instant nextSendAt = requestedAt.plusSeconds(SEND_COOLDOWN_SECONDS);
            boolean allowed = repository.checkAndIncrementLimit(id, PURPOSE, requestedAt, requestedAt, nextSendAt);
            OtpChallengeRecord previous = repository.findOtpChallengeByIdForUpdate(id).orElse(null);
            Instant now = now();
            if (resend && (previous == null || previous.sentAt() == null
                    || !matches(registrationToken, ownerToken(previous, details)))) throw expired();
            if (previous != null && isLocked(previous, now)) {
                throw locked(previous.usedAt(), now, resend ? "otp" : "email");
            }
            if (resend && (previous.usedAt() != null
                    || !now.isBefore(previous.createdAt().plusSeconds(registrationValiditySeconds)))) throw expired();
            if (!allowed) {
                long retryAfter = previous == null ? 0 : secondsUntil(requestedAt, previous.nextSendAt());
                throw new Failure(HttpStatus.TOO_MANY_REQUESTS, "REGISTRATION_SEND_LIMIT",
                        "Bạn đã yêu cầu gửi mã quá nhanh hoặc quá số lần cho phép. Vui lòng thử lại sau.",
                        Map.of(), retryAfter > 0 ? retryAfter : null);
            }
            int attempts = previous == null || previous.usedAt() != null ? 0 : previous.attempts();
            String otp;
            String hash;
            do {
                otp = String.format(Locale.ROOT, "%06d", random.nextInt(1_000_000));
                hash = otpHash(id, otp);
            } while (previous != null && matches(hash, previous.codeHash()));
            OtpChallengeRecord generation = new OtpChallengeRecord(id, null, details.email(), PURPOSE, hash, attempts, 1,
                    now.plusSeconds(otpValiditySeconds), nextSendAt, null,
                    "PENDING", now, null, null);
            if (previous == null) repository.saveOtpChallenge(generation);
            else if (resend) repository.reserveRegistrationResend(id, nextSendAt);
            else repository.replaceRegistrationChallenge(generation);
            return new Delivery(generation, otp);
        });

        // SMTP may block or fail. Finalize only the generation that reserved this send.
        OtpChallengeRecord generation = delivery.generation();
        try {
            mail.sendOtpEmail(details.email(), delivery.otp(), PURPOSE, otpValiditySeconds);
        } catch (RuntimeException failure) {
            Instant failedAt = now();
            repository.recordRegistrationDelivery(generation, failedAt, false, resend);
            throw new Failure(HttpStatus.SERVICE_UNAVAILABLE, "REGISTRATION_MAIL_FAILED",
                    resend ? "Không thể gửi mã OTP mới. Bạn vẫn có thể dùng mã trước nếu còn hạn."
                            : "Không thể gửi mã OTP. Vui lòng thử lại sau.",
                    Map.of(), secondsUntil(failedAt, generation.nextSendAt()));
        }
        Instant sentAt = now();
        if (!sentAt.isBefore(generation.expiresAt())
                || repository.recordRegistrationDelivery(generation, sentAt, true, resend) != 1) {
            throw expired();
        }
        return new StartResponse(ownerToken(generation, details), secondsUntil(sentAt, generation.expiresAt()),
                secondsUntil(sentAt, generation.nextSendAt()));
    }

    void verify(Details input, String registrationToken, String otp) {
        Details details = validate(input);
        if (registrationToken == null || !registrationToken.matches("[0-9a-f]{64}")) throw expired();
        if (otp == null || !otp.matches("[0-9]{6}")) {
            throw invalid(Map.of("otp", "Nhập mã OTP gồm đúng 6 chữ số."));
        }

        Failure failure;
        try {
            failure = transaction.execute(status -> verifyCurrent(details, registrationToken, otp));
        } catch (DuplicateKeyException conflict) {
            throw new Failure(HttpStatus.CONFLICT, "REGISTRATION_CONFLICT",
                    "Tên đăng nhập hoặc email đã được sử dụng.", Map.of(), null);
        }
        // Return failures from the transaction so wrong attempts and the lock are committed.
        if (failure != null) throw failure;
    }

    private Failure verifyCurrent(Details details, String registrationToken, String otp) {
        String id = challengeId(details.email());
        OtpChallengeRecord challenge = repository.findOtpChallengeByIdForUpdate(id).orElse(null);
        if (challenge == null || !"SENT".equals(challenge.deliveryStatus())
                || !matches(registrationToken, ownerToken(challenge, details))) return expired();

        Instant now = now();
        if (isLocked(challenge, now)) return locked(challenge.usedAt(), now, "otp");
        if (!now.isBefore(challenge.expiresAt()) || challenge.attempts() >= MAX_ATTEMPTS) return expired();
        boolean correct = matches(otpHash(id, otp), challenge.codeHash());
        if (challenge.usedAt() != null) return correct ? null : expired();
        if (!correct) {
            int attempts = challenge.attempts() + 1;
            repository.recordRegistrationAttempt(id, attempts, attempts == MAX_ATTEMPTS ? now : null);
            if (attempts == MAX_ATTEMPTS) return locked(now, now, "otp");
            String message = "Mã OTP không đúng. Bạn còn " + (MAX_ATTEMPTS - attempts) + " lần thử.";
            return new Failure(HttpStatus.BAD_REQUEST, "REGISTRATION_OTP_INVALID", message, Map.of("otp", message), null);
        }

        repository.createRegisteredCustomer(details.username(), details.email(), passwords.encode(details.password()), now);
        repository.recordRegistrationAttempt(id, challenge.attempts(), now);
        return null;
    }

    static boolean ownsChallenge(OtpChallengeRecord challenge) {
        return PURPOSE.equals(challenge.purpose()) && challenge.id().equals(challengeId(challenge.email()));
    }

    private static String challengeId(String email) {
        // Stable per address across restarts so changing the signing key cannot reset an email lock.
        try {
            byte[] key = MessageDigest.getInstance("SHA-256")
                    .digest(("REGISTRATION:" + email).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(key);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    private String ownerToken(OtpChallengeRecord challenge, Details details) {
        return tokens.hmacSha256("REGISTER_OWNER|" + challenge.id() + "|" + challenge.createdAt()
                + "|" + challenge.codeHash() + "|" + details.username() + "|" + details.password());
    }

    private String otpHash(String id, String otp) {
        return tokens.hmacSha256(id + "|" + PURPOSE + "|" + otp);
    }

    private static boolean matches(String left, String right) {
        return MessageDigest.isEqual(left.getBytes(StandardCharsets.US_ASCII), right.getBytes(StandardCharsets.US_ASCII));
    }

    private Instant now() {
        return clock.instant().truncatedTo(ChronoUnit.MICROS);
    }

    private static boolean isLocked(OtpChallengeRecord challenge, Instant now) {
        return challenge.attempts() >= MAX_ATTEMPTS && challenge.usedAt() != null
                && now.isBefore(challenge.usedAt().plus(EMAIL_LOCK));
    }

    private static Failure locked(Instant lockedAt, Instant now, String field) {
        String message = "Email bị khóa đăng ký trong 24 giờ kể từ lần nhập sai thứ 5.";
        return new Failure(HttpStatus.TOO_MANY_REQUESTS, "REGISTRATION_LOCKED", message, Map.of(field, message),
                secondsUntil(now, lockedAt.plus(EMAIL_LOCK)));
    }

    private static long secondsUntil(Instant now, Instant deadline) {
        Duration remaining = Duration.between(now, deadline);
        return Math.max(0L, remaining.toSeconds() + (remaining.getNano() == 0 ? 0 : 1));
    }

    private static Failure expired() {
        return new Failure(HttpStatus.BAD_REQUEST, "REGISTRATION_EXPIRED",
                "Phiên xác minh đã hết hạn hoặc đã có mã mới. Vui lòng yêu cầu lại mã OTP.", Map.of(), null);
    }

    private static Failure invalid(Map<String, String> fields) {
        return new Failure(HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", "Vui lòng kiểm tra lại các ô nhập.", fields, null);
    }

    private static Details validate(Details input) {
        if (input == null) throw invalid(Map.of());
        String username = input.username() == null ? "" : input.username().strip();
        String email = input.email() == null ? "" : input.email().strip();
        String password = input.password() == null ? "" : input.password();
        Map<String, String> errors = new HashMap<>();
        if (username.isEmpty()) errors.put("username", "Vui lòng nhập tên đăng nhập.");
        else if (!USERNAME.matcher(username).matches()) {
            errors.put("username", "Dùng tối đa 64 ký tự gồm chữ cái không dấu, số, dấu chấm, gạch dưới hoặc gạch ngang.");
        }
        if (email.isEmpty()) errors.put("email", "Vui lòng nhập email.");
        else if (email.length() > 254 || !EMAIL.matcher(email).matches()) errors.put("email", "Email không hợp lệ.");
        if (password.isBlank()) errors.put("password", "Vui lòng nhập mật khẩu.");
        else if (password.length() < PasswordPolicy.MIN_LENGTH || password.length() > PasswordPolicy.MAX_LENGTH
                || password.getBytes(StandardCharsets.UTF_8).length > PasswordPolicy.MAX_UTF8_BYTES
                || !UPPERCASE.matcher(password).find() || !DIGIT.matcher(password).find() || !SPECIAL.matcher(password).find()) {
            errors.put("password", "Dùng từ 8 đến 64 ký tự, tối đa 72 byte, có chữ hoa, số và ký tự đặc biệt.");
        }
        if (input.confirmPassword() == null || input.confirmPassword().isBlank()) {
            errors.put("confirmPassword", "Vui lòng xác nhận mật khẩu.");
        } else if (!password.equals(input.confirmPassword())) errors.put("confirmPassword", "Mật khẩu xác nhận không khớp.");
        if (!errors.isEmpty()) throw invalid(errors);
        return new Details(username, email.toLowerCase(Locale.ROOT), password, input.confirmPassword());
    }

    static final class Failure extends RuntimeException {
        final HttpStatus status;
        final String code;
        final Map<String, String> fields;
        final Long retryAfterSeconds;

        Failure(HttpStatus status, String code, String message, Map<String, String> fields, Long retryAfterSeconds) {
            super(message);
            this.status = status;
            this.code = code;
            this.fields = fields;
            this.retryAfterSeconds = retryAfterSeconds;
        }
    }
}
