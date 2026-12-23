package vn.codegym.smartcafe.auth;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import vn.codegym.smartcafe.auth.dto.LoginRequest;
import vn.codegym.smartcafe.auth.dto.LoginResponse;
import vn.codegym.smartcafe.auth.dto.UserDto;

@Service
public class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);
    private static final int MAX_LOGIN_FAILURES = 10;
    private static final Duration LOGIN_WINDOW = Duration.ofMinutes(5);

    private final AuthRepository authRepository;
    private final TokenService tokenService;
    private final PasswordEncoder passwordEncoder;
    private final java.time.Clock clock;
    private final ConcurrentHashMap<String, Deque<Instant>> failedAttempts = new ConcurrentHashMap<>();

    public AuthService(AuthRepository authRepository, TokenService tokenService, PasswordEncoder passwordEncoder,
            java.time.Clock clock) {
        this.authRepository = authRepository;
        this.tokenService = tokenService;
        this.passwordEncoder = passwordEncoder;
        this.clock = clock;
    }

    private void checkRateLimit(String key, Instant now) {
        Deque<Instant> timestamps = failedAttempts.get(key);
        if (timestamps == null) return;
        synchronized (timestamps) {
            Instant cutoff = now.minus(LOGIN_WINDOW);
            while (!timestamps.isEmpty() && timestamps.peekFirst().isBefore(cutoff)) {
                timestamps.pollFirst();
            }
            if (timestamps.size() >= MAX_LOGIN_FAILURES) {
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                        "Bạn đã thử đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 5 phút.");
            }
        }
    }

    private void recordFailure(String key, Instant now) {
        Deque<Instant> timestamps = failedAttempts.computeIfAbsent(key, ignored -> new ArrayDeque<>());
        synchronized (timestamps) {
            Instant cutoff = now.minus(LOGIN_WINDOW);
            while (!timestamps.isEmpty() && timestamps.peekFirst().isBefore(cutoff)) {
                timestamps.pollFirst();
            }
            timestamps.addLast(now);
        }
    }

    public LoginResponse login(LoginRequest request) {
        String username = request.username().trim();
        String rateKey = username.toLowerCase(Locale.ROOT);
        Instant now = clock.instant();
        checkRateLimit(rateKey, now);

        UserRecord user = authRepository.findUserByUsername(username)
                .or(() -> authRepository.findUserByEmail(username))
                .orElseThrow(() -> {
                    recordFailure(rateKey, now);
                    return new InvalidCredentialsException("Tài khoản hoặc mật khẩu không chính xác.");
                });

        if (!"ACTIVE".equalsIgnoreCase(user.status())) {
            log.warn("Login attempt for non-active user: {}", username);
            recordFailure(rateKey, now);
            throw new InvalidCredentialsException("Tài khoản hoặc mật khẩu không chính xác.");
        }

        if (!passwordEncoder.matches(request.password(), user.passwordHash())) {
            log.warn("Password mismatch for user: {}", username);
            recordFailure(rateKey, now);
            throw new InvalidCredentialsException("Tài khoản hoặc mật khẩu không chính xác.");
        }

        failedAttempts.remove(rateKey);
        String token = tokenService.generateToken(user.id(), user.username(), user.role(), user.authVersion());
        UserDto userDto = new UserDto(
                user.id(),
                user.username(),
                user.fullName(),
                user.email(),
                user.phone(),
                user.role()
        );
        log.info("Successful login for user '{}' with role '{}'", user.username(), user.role());
        var expiration = PasswordExpiration.at(user.passwordChangedAt(), user.mustChangePassword(), now);
        return new LoginResponse(token, userDto, expiration.passwordChangedAt(), expiration.passwordExpiresAt(),
                expiration.mustChangePassword());
    }

    public void logout(UserRecord principal) {
        if (principal == null) return;
        authRepository.incrementAuthVersion(principal.id(), principal.authVersion());
        log.info("Revoked bearer session for user '{}'", principal.username());
    }

    public UserDto getCurrentUser(Long userId) {
        UserRecord user = authRepository.findUserById(userId)
                .orElseThrow(() -> new InvalidCredentialsException("Tài khoản không tồn tại hoặc đã bị khóa."));

        if (!"ACTIVE".equalsIgnoreCase(user.status())) {
            throw new InvalidCredentialsException("Tài khoản không tồn tại hoặc đã bị khóa.");
        }

        return new UserDto(
                user.id(),
                user.username(),
                user.fullName(),
                user.email(),
                user.phone(),
                user.role()
        );
    }
}
