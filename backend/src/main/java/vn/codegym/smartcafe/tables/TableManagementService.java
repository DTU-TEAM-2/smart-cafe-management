package vn.codegym.smartcafe.tables;

import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;
import tools.jackson.databind.annotation.JsonDeserialize;

@Service
public class TableManagementService {
    private final JdbcClient jdbc;

    public TableManagementService(JdbcClient jdbc) { this.jdbc = jdbc; }

    public record Table(String id, String code, String name, String status, String state,
            boolean empty, long version) { }
    public record Summary(long totalTables, long activeTables, long occupiedTables, long emptyTables,
            long maintenanceTables) { }
    public record Page(List<Table> items, long total, int page, int size, Summary summary) {
        public Page(List<Table> items, long total, int page, int size) {
            this(items, total, page, size, null);
        }
    }
    public record Create(String code, String state) { }
    public record Edit(String state, @JsonDeserialize(using = VersionDeserializer.class) Long expectedVersion) { }

    static final class VersionDeserializer extends ValueDeserializer<Long> {
        @Override public Long deserialize(JsonParser parser, DeserializationContext context) {
            if (parser.hasToken(JsonToken.VALUE_NUMBER_INT)) {
                try {
                    String value = parser.getString();
                    if (value.matches("0|[1-9][0-9]{0,18}")) return Long.parseLong(value);
                } catch (NumberFormatException ignored) { /* Outside signed BIGINT. */ }
            }
            return context.reportInputMismatch(this, "expectedVersion must be a nonnegative signed BIGINT integer");
        }
    }

    private static final String SELECT = """
            SELECT t.id,t.code,t.name,t.status,t.version,
                NOT EXISTS(SELECT 1 FROM table_sessions s WHERE s.table_id=t.id
                    AND s.status IN ('OPEN','CHECKOUT')) is_empty
            FROM cafe_tables t
            """;

    @Transactional(readOnly = true)
    public Page list(String field, String keyword, int page, int size) {
        if (page < 0 || size < 1 || size > 100) throw bad("Invalid page or size");
        String predicate = "t.status<>'ARCHIVED'";
        String term = null;
        if (field != null || keyword != null) {
            if (keyword == null || keyword.isBlank()) throw bad("Please enter a keyword!");
            if (keyword.length() > 100) throw bad("Some of fields are invalid!");
            if ("code".equals(field)) {
                // LOCATE treats %, _ and backslash literally, unlike LIKE.
                predicate += " AND LOCATE(LOWER(?),LOWER(t.code))>0";
                term = keyword.trim();
            } else if ("state".equals(field)) {
                predicate += " AND t.status=?";
                term = "Tốt".equalsIgnoreCase(keyword.trim()) ? "ACTIVE"
                        : "Lỗi".equalsIgnoreCase(keyword.trim()) ? "OUT_OF_SERVICE" : "";
            } else throw bad("Invalid search field");
        }
        var count = jdbc.sql("SELECT COUNT(*) FROM cafe_tables t WHERE " + predicate);
        var query = jdbc.sql(SELECT + " WHERE " + predicate + " ORDER BY t.code,t.id LIMIT ? OFFSET ?");
        if (term != null) { count.param(term); query.param(term); }
        Summary summary = jdbc.sql("""
                SELECT COUNT(*) AS total_tables,
                    COALESCE(SUM(CASE WHEN t.status='ACTIVE' THEN 1 ELSE 0 END), 0) AS active_tables,
                    COALESCE(SUM(CASE WHEN t.status='OUT_OF_SERVICE' THEN 1 ELSE 0 END), 0) AS maintenance_tables,
                    COALESCE(SUM(CASE WHEN t.status='ACTIVE' AND EXISTS(
                        SELECT 1 FROM table_sessions s WHERE s.table_id=t.id AND s.status IN ('OPEN','CHECKOUT')
                    ) THEN 1 ELSE 0 END), 0) AS occupied_tables
                FROM cafe_tables t
                WHERE t.status<>'ARCHIVED'
                """).query((r, n) -> {
                    long totalTables = r.getLong("total_tables");
                    long activeTables = r.getLong("active_tables");
                    long maintenanceTables = r.getLong("maintenance_tables");
                    long occupiedTables = r.getLong("occupied_tables");
                    long emptyTables = Math.max(0L, activeTables - occupiedTables);
                    return new Summary(totalTables, activeTables, occupiedTables, emptyTables, maintenanceTables);
                }).single();
        return new Page(query.param(size).param((long) page * size).query((r, n) -> new Table(
                r.getString("id"), r.getString("code"), r.getString("name"), r.getString("status"),
                state(r.getString("status")), r.getBoolean("is_empty"), r.getLong("version"))).list(),
                count.query(Long.class).single(), page, size, summary);
    }

    @Transactional(readOnly = true)
    public Table get(long id) {
        return jdbc.sql(SELECT + " WHERE t.id=? AND t.status<>'ARCHIVED'").param(id)
                .query((r, n) -> new Table(r.getString("id"), r.getString("code"), r.getString("name"),
                        r.getString("status"), state(r.getString("status")), r.getBoolean("is_empty"),
                        r.getLong("version"))).optional().orElseThrow(TableManagementService::missing);
    }

    @Transactional
    public Table create(Create command) {
        if (command == null || command.code() == null) throw bad("Some of fields are invalid!");
        String code = command.code().trim().toUpperCase(Locale.ROOT);
        if (!code.matches("TB[0-9]{3}")) throw bad("Some of fields are invalid!");
        String status = status(command.state());
        try {
            jdbc.sql("INSERT INTO cafe_tables(code,name,status,qr_public_id) VALUES(?,?,?,?)")
                    .param(code).param("Bàn " + code).param(status).param(UUID.randomUUID().toString()).update();
        } catch (DuplicateKeyException duplicate) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "The ID has existed!");
        }
        long id = jdbc.sql("SELECT id FROM cafe_tables WHERE code=?").param(code).query(Long.class).single();
        return get(id);
    }

    @Transactional
    public Table edit(long id, Edit command) {
        if (command == null) throw bad("Some of fields are invalid!");
        String status = status(command.state());
        lockEditable(id, command.expectedVersion());
        jdbc.sql("UPDATE cafe_tables SET status=?,version=version+1 WHERE id=?").param(status).param(id).update();
        return get(id);
    }

    @Transactional
    public void archive(long id, Long expectedVersion) {
        lockEditable(id, expectedVersion);
        jdbc.sql("UPDATE cafe_tables SET status='ARCHIVED',version=version+1 WHERE id=?").param(id).update();
    }

    private void lockEditable(long id, Long expectedVersion) {
        if (expectedVersion == null || expectedVersion < 0) throw bad("Some of fields are invalid!");
        var version = jdbc.sql("SELECT version FROM cafe_tables WHERE id=? AND status<>'ARCHIVED' FOR UPDATE")
                .param(id).query(Long.class).optional().orElseThrow(TableManagementService::missing);
        if (!version.equals(expectedVersion)) throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Thông tin bàn đã thay đổi. Vui lòng tải lại.");
        // Current locking read, not an older repeatable-read snapshot. The parent X lock
        // also serializes FK inserts by session creators while this transaction commits.
        var sessions = jdbc.sql("SELECT id FROM table_sessions WHERE table_id=? AND status IN ('OPEN','CHECKOUT') FOR UPDATE")
                .param(id).query(Long.class).list();
        if (!sessions.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Bàn còn phiên mở hoặc đang thanh toán.");
    }

    private static String status(String state) {
        if ("Tốt".equalsIgnoreCase(state)) return "ACTIVE";
        if ("Lỗi".equalsIgnoreCase(state)) return "OUT_OF_SERVICE";
        throw bad("Some of fields are invalid!");
    }

    private static String state(String status) { return "ACTIVE".equals(status) ? "Tốt" : "Lỗi"; }
    private static ResponseStatusException bad(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
    private static ResponseStatusException missing() { return new ResponseStatusException(HttpStatus.NOT_FOUND, "Not found!"); }
}
