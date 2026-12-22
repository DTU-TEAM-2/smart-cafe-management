package vn.codegym.smartcafe.common;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "smartcafe.shortcodes.normalize-legacy", havingValue = "true")
public class ShortCodeLegacyNormalizer implements ApplicationRunner {
    private final JdbcTemplate jdbc;

    public ShortCodeLegacyNormalizer(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void run(ApplicationArguments args) {
        normalizeTable("bills", "bill_code", "created_at", "HD");
        normalizeTable("table_sessions", "session_code", "started_at", "PH");
        normalizeTable("order_batches", "order_code", "submitted_at", "OD");
    }

    private void normalizeTable(String table, String codeCol, String timeCol, String prefix) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, " + codeCol + " AS code, " + timeCol + " AS ts FROM " + table + " WHERE CHAR_LENGTH(" + codeCol + ") >= 24");
        for (Map<String, Object> row : rows) {
            Object id = row.get("id");
            Object rawTs = row.get("ts");
            Instant instant;
            if (rawTs instanceof LocalDateTime ldt) {
                instant = ldt.toInstant(ZoneOffset.UTC);
            } else if (rawTs instanceof Timestamp ts) {
                instant = ts.toInstant();
            } else {
                instant = Instant.now();
            }
            String shortCode = switch (prefix) {
                case "HD" -> ShortCodes.billCode(instant);
                case "PH" -> ShortCodes.sessionCode(instant);
                default -> ShortCodes.orderCode(instant);
            };
            jdbc.update("UPDATE " + table + " SET " + codeCol + "=? WHERE id=?", shortCode, id);
        }
    }
}
