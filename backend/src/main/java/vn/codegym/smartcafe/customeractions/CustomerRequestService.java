package vn.codegym.smartcafe.customeractions;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import static vn.codegym.smartcafe.customeractions.CustomerAccess.conflict;

@Service
public class CustomerRequestService {
    private static final long WAITER_COOLDOWN_SECONDS = 60L;
    private static final long BILL_COOLDOWN_SECONDS = 45L;

    private final JdbcTemplate jdbc;
    private final CustomerAccess access;
    private final Clock clock;
    public CustomerRequestService(JdbcTemplate jdbc, CustomerAccess access, Clock clock) {
        this.jdbc = jdbc; this.access = access; this.clock = clock;
    }
    public record Request(String id, String type, String status, String message) { }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Request submit(long sessionId, String authorization, String key, String type) {
        var client = access.lock(sessionId, authorization);
        CustomerOrderService.key(key);
        var previous = jdbc.queryForList("SELECT id,request_type,status FROM service_requests WHERE session_id=? AND idempotency_key=?", sessionId, key);
        if (!previous.isEmpty()) {
            if (!type.equals(previous.getFirst().get("request_type"))) throw conflict("Mã gửi lại đã được dùng cho loại yêu cầu khác.");
            return response(previous.getFirst());
        }
        boolean waiter = type.equals("WAITER");
        var active = jdbc.queryForList("""
                SELECT id,status FROM service_requests
                WHERE session_id=? AND request_type=? AND status IN ('PENDING','ACKNOWLEDGED')
                """, sessionId, type);
        Long acknowledgedId = null;
        if (!active.isEmpty()) {
            var request = active.getFirst();
            if (!waiter || !"ACKNOWLEDGED".equals(request.get("status"))) {
                throw conflict("Đã có yêu cầu cùng loại đang mở. Mã gửi lần này chưa được chấp nhận hoặc lưu.");
            }
            acknowledgedId = ((Number) request.get("id")).longValue();
        }
        var now = clock.instant();
        var latest = jdbc.queryForList("""
                SELECT created_at FROM service_requests
                WHERE session_id=? AND request_type=? ORDER BY created_at DESC,id DESC LIMIT 1
                """, sessionId, type);
        if (!latest.isEmpty()) {
            var lastSent = CustomerAccess.databaseInstant(latest.getFirst().get("created_at"));
            long cooldownSeconds = waiter ? WAITER_COOLDOWN_SECONDS : BILL_COOLDOWN_SECONDS;
            var remaining = Duration.between(now, lastSent.plusSeconds(cooldownSeconds));
            if (remaining.isPositive()) {
                long seconds = remaining.getSeconds() + (remaining.getNano() == 0 ? 0 : 1);
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                        (waiter ? "Bạn vừa gọi nhân viên rồi" : "Bạn vừa yêu cầu thanh toán rồi")
                                + ". Vui lòng đợi " + seconds + " giây trước khi gửi lại.");
            }
        }
        if (type.equals("BILL")) {
            access.requireWritable(client);
            if (jdbc.queryForObject("SELECT COUNT(*) FROM order_items WHERE session_id=? AND status<>'CANCELLED'", Long.class, sessionId) == 0)
                throw CustomerOrderService.bad("Chưa có món để yêu cầu thanh toán.");
        } else if (!client.sessionStatus().equals("OPEN")) throw conflict("Phiên đang thanh toán, vui lòng liên hệ nhân viên.");
        if (acknowledgedId != null) {
            // Release the generated active-request key while preserving the previous call and its staff attribution.
            jdbc.update("""
                    UPDATE service_requests
                    SET status='RESOLVED',resolved_at=?,resolved_by_user_id=acknowledged_by_user_id
                    WHERE id=? AND session_id=? AND status='ACKNOWLEDGED'
                    """, Timestamp.from(now), acknowledgedId, sessionId);
        }
        jdbc.update("INSERT INTO service_requests(session_id,requested_by_client_id,request_type,created_at,idempotency_key) VALUES(?,?,?,?,?)",
                sessionId, client.id(), type, Timestamp.from(now), key);
        return response(jdbc.queryForMap("SELECT id,request_type,status FROM service_requests WHERE session_id=? AND idempotency_key=?", sessionId, key));
    }

    private Request response(java.util.Map<String, Object> row) {
        String type = (String) row.get("request_type");
        return new Request(row.get("id").toString(), type, (String) row.get("status"),
                type.equals("WAITER") ? "Đã gửi yêu cầu phục vụ." : "Đã gửi yêu cầu thanh toán.");
    }
}
