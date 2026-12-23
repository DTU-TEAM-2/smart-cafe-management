package vn.codegym.smartcafe.customersession;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.UUID;
import java.util.regex.Pattern;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import vn.codegym.smartcafe.auth.UserRecord;
import vn.codegym.smartcafe.common.ShortCodes;
import vn.codegym.smartcafe.customeractions.CustomerAccess;

@Service
public class GuestTableSessionService {
    private static final byte[] PURPOSE = "smartcafe.table-guest-join.v1".getBytes(StandardCharsets.UTF_8);
    private static final byte[] RETRY_PURPOSE = "smartcafe.table-guest-bearer.v1".getBytes(StandardCharsets.UTF_8);
    private static final Pattern RETRY_ID = Pattern.compile(
            "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}");
    private static final Base64.Encoder BASE64 = Base64.getUrlEncoder().withoutPadding();
    private final JdbcClient jdbc;
    private final Clock clock;
    private final SecretKeySpec signingKey;
    private final SecretKeySpec retryKey;
    private final SecureRandom random = new SecureRandom();
    private final int proofSeconds;
    private final int guestSeconds;

    public GuestTableSessionService(JdbcClient jdbc, Clock clock,
            @Value("${smartcafe.auth.token-secret:}") String secret,
            @Value("${smartcafe.guest.join-proof-seconds:300}") int proofSeconds,
            @Value("${smartcafe.guest.validity-seconds:14400}") int guestSeconds) {
        this.jdbc = jdbc;
        this.clock = clock;
        byte[] key = secret.getBytes(StandardCharsets.UTF_8);
        // No local/test fallback: all instances agree only with a configured 256-bit key.
        this.signingKey = key.length >= 32 ? new SecretKeySpec(sign(key, PURPOSE), "HmacSHA256") : null;
        this.retryKey = key.length >= 32 ? new SecretKeySpec(sign(key, RETRY_PURPOSE), "HmacSHA256") : null;
        if (proofSeconds < 1 || proofSeconds > 900 || guestSeconds < 1 || guestSeconds > 86400) {
            throw new IllegalArgumentException("Guest session expiration settings out of bounds");
        }
        this.proofSeconds = proofSeconds;
        this.guestSeconds = guestSeconds;
    }

    public record Opened(String tableId, String sessionId, String qrPublicId, String joinProof,
                         Instant joinExpiresAt, String tableCode, String tableName) {}
    public record Joined(String sessionId, String token, String tableNumber, String tableName, Instant expiresAt) {}
    private record Table(long id, String code, Integer number, String name, String status, String qrPublicId) {}
    private record Session(long id, String status) {}
    private record GuestCredential(LocalDateTime expiresAt, LocalDateTime revokedAt) {}

    @Transactional
    public Opened open(long tableId, UserRecord actor) {
        requireConfigured();
        if (actor == null || !jdbc.sql("""
                SELECT id FROM users WHERE id=? AND role='ADMIN' AND status='ACTIVE' AND auth_version=? FOR SHARE
                """).param(actor.id()).param(actor.authVersion()).query(Long.class).optional().isPresent()) {
            throw failure(HttpStatus.FORBIDDEN, "Chỉ quản lý được mở phiên bàn.");
        }
        var table = lockTable("id", tableId);
        var current = activeSession(table.id());
        if (current != null) requireOpen(current);
        else {
            var code = ShortCodes.sessionCode(clock.instant());
            jdbc.sql("""
                    INSERT INTO table_sessions(table_id, session_code, status, opened_by_user_id, started_at)
                    VALUES (?, ?, 'OPEN', ?, ?)
                    """).param(table.id()).param(code).param(actor.id()).param(utc(clock.instant())).update();
            current = jdbc.sql("SELECT id, status FROM table_sessions WHERE session_code=?").param(code)
                    .query((row, index) -> new Session(row.getLong("id"), row.getString("status"))).single();
        }
        long expiry = clock.instant().getEpochSecond() + proofSeconds;
        var proof = expiry + "." + current.id() + "." + proofSignature(table.qrPublicId(), current.id(), expiry);
        return new Opened(String.valueOf(table.id()), String.valueOf(current.id()), table.qrPublicId(), proof,
                Instant.ofEpochSecond(expiry), table.code(), table.name());
    }

    @Transactional
    public Joined join(String qrPublicId, String proof, String attemptId) {
        requireConfigured();
        if (!CustomerTableService.validQr(qrPublicId)) {
            throw failure(HttpStatus.BAD_REQUEST, "Mã QR không hợp lệ.");
        }
        if (proof == null || !proof.matches("[1-9][0-9]{0,11}\\.[1-9][0-9]{0,18}\\.[A-Za-z0-9_-]{43}")) {
            throw failure(HttpStatus.BAD_REQUEST, "Thiếu hoặc sai định dạng mã tham gia.");
        }
        if (attemptId != null && !RETRY_ID.matcher(attemptId).matches()) {
            throw failure(HttpStatus.BAD_REQUEST, "Mã thử lại không hợp lệ.");
        }
        int separator = proof.indexOf('.');
        long expires = Long.parseLong(proof.substring(0, separator));
        int signatureStart = proof.indexOf('.', separator + 1);
        long claimedSession;
        try {
            claimedSession = Long.parseLong(proof.substring(separator + 1, signatureStart));
        } catch (NumberFormatException invalid) {
            throw deniedProof();
        }
        // Verify the proof before locking or querying the database.
        if (expires <= clock.instant().getEpochSecond() || !MessageDigest.isEqual(
                proofSignature(qrPublicId, claimedSession, expires).getBytes(StandardCharsets.US_ASCII),
                proof.substring(signatureStart + 1).getBytes(StandardCharsets.US_ASCII))) throw deniedProof();
        var table = lockTable("qr_public_id", qrPublicId);
        var session = activeSession(table.id());
        requireOpen(session);
        if (session.id() != claimedSession) throw deniedProof();
        var now = clock.instant();
        // Recheck expiry after waiting for the table/session lock.
        if (expires <= now.getEpochSecond()) throw deniedProof();
        // A lost response can be retried without allocating a second device. The database stores
        // only the hash; the token can be reproduced with the separately derived server key.
        String bearer = attemptId == null ? randomBearer() : BASE64.encodeToString(sign(retryKey,
                (table.id() + ":" + session.id() + ":" + attemptId).getBytes(StandardCharsets.UTF_8)));
        String hash = CustomerAccess.hash(bearer);
        if (attemptId != null) {
            var existing = jdbc.sql("""
                    SELECT expires_at, revoked_at FROM session_clients
                    WHERE session_id=? AND access_token_hash=? FOR UPDATE
                    """).param(session.id()).param(hash).query((row, index) -> new GuestCredential(
                    row.getObject("expires_at", LocalDateTime.class), row.getObject("revoked_at", LocalDateTime.class)))
                    .optional();
            if (existing.isPresent()) {
                var credential = existing.get();
                if (credential.revokedAt() != null || !credential.expiresAt().isAfter(utc(now))) {
                    throw failure(HttpStatus.FORBIDDEN, "Lần tham gia đã hết hiệu lực. Vui lòng quét lại mã tại bàn.");
                }
                return joined(table, session, bearer, credential.expiresAt().toInstant(ZoneOffset.UTC));
            }
        }
        var liveClients = jdbc.sql("""
                SELECT COUNT(*) FROM session_clients WHERE session_id=? AND revoked_at IS NULL AND expires_at>?
                """).param(session.id()).param(utc(now)).query(Long.class).single();
        if (liveClients >= 32) throw failure(HttpStatus.CONFLICT, "Bàn đã đạt giới hạn thiết bị. Vui lòng liên hệ nhân viên.");
        // Match MySQL DATETIME(6) precision so a replay returns exactly the first expiry.
        now = now.truncatedTo(java.time.temporal.ChronoUnit.MICROS);
        var validUntil = now.plusSeconds(guestSeconds);
        jdbc.sql("""
                INSERT INTO session_clients(session_id, access_token_hash, joined_at, expires_at)
                VALUES (?, ?, ?, ?)
                """).param(session.id()).param(hash).param(utc(now)).param(utc(validUntil)).update();
        return joined(table, session, bearer, validUntil);
    }

    private String randomBearer() {
        byte[] deviceSecret = new byte[32];
        random.nextBytes(deviceSecret);
        return BASE64.encodeToString(deviceSecret);
    }

    private static Joined joined(Table table, Session session, String bearer, Instant validUntil) {
        String number = table.number() == null ? table.code() : String.valueOf(table.number());
        return new Joined(String.valueOf(session.id()), bearer, number, table.name(), validUntil);
    }

    private Table lockTable(String key, Object value) {
        // Call sites supply only fixed column names; value is always bound.
        var table = jdbc.sql("""
                SELECT id, code, table_number, name, status, qr_public_id FROM cafe_tables WHERE %s=? FOR UPDATE
                """.formatted(key)).param(value)
                .query((row, index) -> new Table(row.getLong("id"), row.getString("code"),
                        row.getObject("table_number", Integer.class), row.getString("name"), row.getString("status"),
                        row.getString("qr_public_id"))).optional();
        if (table.isEmpty() || "ARCHIVED".equals(table.get().status())) {
            throw failure(HttpStatus.NOT_FOUND, "Không tìm thấy bàn.");
        }
        if (!"ACTIVE".equals(table.get().status())) throw failure(HttpStatus.CONFLICT, "Bàn hiện không phục vụ.");
        return table.get();
    }

    private Session activeSession(long tableId) {
        // Table first, session second: the same lock order as order and reset.
        return jdbc.sql("""
                SELECT id, status FROM table_sessions
                WHERE table_id=? AND status IN ('OPEN', 'CHECKOUT') AND ended_at IS NULL FOR UPDATE
                """).param(tableId).query((row, index) -> new Session(row.getLong("id"), row.getString("status")))
                .optional().orElse(null);
    }

    private void requireOpen(Session session) {
        if (session == null) throw failure(HttpStatus.CONFLICT, "Bàn chưa mở phiên phục vụ.");
        // Sales can create a pending bill before the session status changes.
        if (!"OPEN".equals(session.status()) || jdbc.sql("""
                SELECT COUNT(*) FROM bills WHERE session_id=? AND status<>'VOID'
                """).param(session.id()).query(Long.class).single() != 0) {
            throw failure(HttpStatus.CONFLICT, "Bàn đang thanh toán, chưa thể tiếp nhận khách mới.");
        }
    }

    private void requireConfigured() {
        if (signingKey == null) throw failure(HttpStatus.SERVICE_UNAVAILABLE, "Chức năng phiên khách chưa được cấu hình.");
    }

    private String proofSignature(String qrPublicId, long sessionId, long expiry) {
        String payload = qrPublicId + ":" + sessionId + ":" + expiry;
        return BASE64.encodeToString(sign(signingKey, payload.getBytes(StandardCharsets.UTF_8)));
    }

    private static byte[] sign(byte[] key, byte[] payload) {
        return sign(new SecretKeySpec(key, "HmacSHA256"), payload);
    }

    private static byte[] sign(SecretKeySpec key, byte[] payload) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(key);
            return mac.doFinal(payload);
        } catch (java.security.GeneralSecurityException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static LocalDateTime utc(Instant time) { return LocalDateTime.ofInstant(time, ZoneOffset.UTC); }
    private static CustomerTableException deniedProof() {
        return failure(HttpStatus.FORBIDDEN, "Mã tham gia không hợp lệ hoặc đã hết hạn. Vui lòng liên hệ nhân viên.");
    }
    private static CustomerTableException failure(HttpStatus status, String detail) {
        return new CustomerTableException(status, detail);
    }
}
