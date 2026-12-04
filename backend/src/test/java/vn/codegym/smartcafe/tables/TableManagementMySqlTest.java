package vn.codegym.smartcafe.tables;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import vn.codegym.smartcafe.sales.SalesService;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@EnabledIfEnvironmentVariable(named = "TEST_DB_URL", matches = "jdbc:mysql:.*")
@Transactional
class TableManagementMySqlTest {
    @Autowired TableManagementService service;
    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;
    @Autowired SalesService sales;
    @Autowired vn.codegym.smartcafe.auth.TokenService tokens;

    @BeforeEach void guard() {
        assertThat(jdbc.queryForObject("SELECT DATABASE()", String.class)).endsWith("_test");
    }

    private TableManagementService.Table create(String code) {
        return service.create(new TableManagementService.Create(code, "Tốt"));
    }

    @Test void createsCanonicalCodeGeneratedNameAndQrForExistingConsumers() throws Exception {
        mvc.perform(post("/api/v1/admin/tables").with(user("admin").roles("ADMIN"))
                .contentType("application/json").content("{\"code\":\"tb001\",\"state\":\"Tốt\"}"))
                .andExpect(status().isCreated()).andExpect(header().exists("Location"))
                .andExpect(jsonPath("$.code").value("TB001")).andExpect(jsonPath("$.name").value("Bàn TB001"))
                .andExpect(jsonPath("$.empty").value(true));
        String qr = jdbc.queryForObject("SELECT qr_public_id FROM cafe_tables WHERE code='TB001'",String.class);
        mvc.perform(get("/api/v1/customer/tables/qr/" + qr)).andExpect(status().isOk())
                .andExpect(jsonPath("$.tableCode").value("TB001"));
        assertThat(sales.tables()).anyMatch(t -> t.code().equals("TB001"));
    }

    @Test void missingAndInvalidFieldsAndArchivedCodesCannotBeReused() {
        for (String code : new String[]{"", "TB01", "TB0001", "TB00_", "x".repeat(100)}) {
            assertThatThrownBy(() -> create(code)).hasMessageContaining("400");
        }
        assertThatThrownBy(() -> service.create(new TableManagementService.Create("TB001", "ARCHIVED"))).hasMessageContaining("400");
        var table = create("TB001");
        service.archive(Long.parseLong(table.id()), table.version());
        assertThatThrownBy(() -> create("tb001")).hasMessageContaining("409");
    }

    @Test void searchPaginationAndShowListAreLiteralAndExcludeArchived() {
        var one = create("TB001"); create("TB002");
        service.edit(Long.parseLong(one.id()), new TableManagementService.Edit("Lỗi", 0L));
        assertThat(service.list("code", "tb00", 0, 1).total()).isEqualTo(2);
        assertThat(service.list("code", "%", 0, 10).items()).isEmpty();
        assertThat(service.list("state", "unknown", 0, 10).items()).isEmpty();
        assertThat(service.list("state", "lỗi", 0, 10).items()).extracting(TableManagementService.Table::code).containsExactly("TB001");
        assertThat(service.list(null, null, 0, 10).items()).hasSize(2);
        assertThatThrownBy(() -> service.list("code", " ", 0, 10)).hasMessageContaining("Please enter a keyword!");
        assertThatThrownBy(() -> service.list("sql", "a", 0, 10)).hasMessageContaining("400");
        assertThatThrownBy(() -> service.list(null, null, -1, 10)).hasMessageContaining("400");
        assertThatThrownBy(() -> service.list(null, null, 0, 101)).hasMessageContaining("400");
    }

    @Test void editUsesVersionAndNeverChangesCodeOrName() {
        var table = create("TB003"); long id = Long.parseLong(table.id());
        var updated = service.edit(id, new TableManagementService.Edit("Lỗi", 0L));
        assertThat(updated.code()).isEqualTo(table.code());
        assertThat(updated.name()).isEqualTo(table.name());
        assertThat(updated.status()).isEqualTo("OUT_OF_SERVICE");
        assertThat(updated.version()).isEqualTo(1);
        assertThatThrownBy(() -> service.edit(id, new TableManagementService.Edit("Tốt", 0L))).hasMessageContaining("409");
        assertThatThrownBy(() -> service.archive(id, 0L)).hasMessageContaining("409");
        assertThatThrownBy(() -> service.archive(id, null)).hasMessageContaining("400");
    }

    @Test void openAndCheckoutSessionsBlockWritesAndDetermineOccupancy() {
        var table = create("TB004"); long id = Long.parseLong(table.id());
        jdbc.update("INSERT INTO users(id,username,password_hash,full_name,email,role,status) VALUES(91101,'table-test','test-only','Synthetic','table-test@example.invalid','ADMIN','ACTIVE')");
        jdbc.update("INSERT INTO table_sessions(id,table_id,session_code,opened_by_user_id) VALUES(91101,?,'TABLE-TEST',91101)",id);
        for (String state : new String[]{"OPEN", "CHECKOUT"}) {
            jdbc.update("UPDATE table_sessions SET status=? WHERE id=91101",state);
            assertThat(service.get(id).empty()).isFalse();
            assertThatThrownBy(() -> service.edit(id,new TableManagementService.Edit("Lỗi",0L))).hasMessageContaining("409");
            assertThatThrownBy(() -> service.archive(id,0L)).hasMessageContaining("409");
        }
        jdbc.update("UPDATE table_sessions SET status='CLOSED',ended_at=CURRENT_TIMESTAMP(6),closed_by_user_id=91101 WHERE id=91101");
        assertThat(service.get(id).empty()).isTrue();
        service.archive(id,0L);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM table_sessions WHERE table_id=?",Integer.class,id)).isEqualTo(1);
        assertThat(service.list(null,null,0,10).items()).isEmpty();
        assertThat(sales.tables()).noneMatch(t -> t.id().equals(table.id()));
        assertThatThrownBy(() -> service.get(id)).hasMessageContaining("404");
    }

    @Test void requiresRealAdminAuthorityAndDoesNotTrustCookies() throws Exception {
        mvc.perform(get("/api/v1/admin/tables")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/admin/tables").with(user("staff").roles("STAFF"))).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/admin/tables").with(user("staff").roles("STAFF"))
                .contentType("application/json").content("{\"code\":\"TB001\",\"state\":\"Tốt\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(patch("/api/v1/admin/tables/1").with(user("customer").roles("CUSTOMER"))
                .contentType("application/json").content("{\"state\":\"Lỗi\",\"expectedVersion\":0}"))
                .andExpect(status().isForbidden());
        mvc.perform(delete("/api/v1/admin/tables/1?expectedVersion=0").with(user("staff").roles("STAFF")))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/tables?field=code&keyword=").with(user("admin").roles("ADMIN")))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Please enter a keyword!"));
    }

    @Test void realBearerIsVerifiedAgainstCurrentDatabaseAuthority() throws Exception {
        jdbc.update("INSERT INTO users(id,username,password_hash,full_name,email,role,status) VALUES(91102,'table-admin','test-only','Synthetic','table-admin@example.invalid','ADMIN','ACTIVE')");
        String token = tokens.generateToken(91102L,"table-admin","ADMIN",0);
        mvc.perform(post("/api/v1/admin/tables").header("Authorization","Bearer " + token)
                .contentType("application/json").content("{\"code\":\"TB009\",\"state\":\"Tốt\"}"))
                .andExpect(status().isCreated());
        jdbc.update("UPDATE users SET role='STAFF',auth_version=auth_version+1 WHERE id=91102");
        mvc.perform(get("/api/v1/admin/tables").header("Authorization","Bearer " + token))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/admin/tables").cookie(new jakarta.servlet.http.Cookie("token",token)))
                .andExpect(status().isUnauthorized());
        String staffToken = tokens.generateToken(91102L,"table-admin","STAFF",1);
        mvc.perform(delete("/api/v1/admin/tables/1?expectedVersion=0")
                .header("Authorization","Bearer " + staffToken)).andExpect(status().isForbidden());
    }

    @Test void malformedCommandsAndMissingIdsNeverChangeSavedTables() throws Exception {
        var table = create("TB010");
        String path = "/api/v1/admin/tables/" + table.id();
        for (String body : new String[]{"{}", "{\"state\":\"Lỗi\"}",
                "{\"state\":\"Lỗi\",\"expectedVersion\":-1}",
                "{\"state\":\"ARCHIVED\",\"expectedVersion\":0}"}) {
            mvc.perform(patch(path).with(user("admin").roles("ADMIN"))
                    .contentType("application/json").content(body)).andExpect(status().isBadRequest());
        }
        mvc.perform(delete(path).with(user("admin").roles("ADMIN"))).andExpect(status().isBadRequest());
        mvc.perform(patch("/api/v1/admin/tables/0").with(user("admin").roles("ADMIN"))
                .contentType("application/json").content("{\"state\":\"Lỗi\",\"expectedVersion\":0}"))
                .andExpect(status().isNotFound());
        mvc.perform(delete("/api/v1/admin/tables/0?expectedVersion=0").with(user("admin").roles("ADMIN")))
                .andExpect(status().isNotFound());
        assertThat(service.get(Long.parseLong(table.id()))).isEqualTo(table);
    }

    @Test void versionBeyondJavaScriptSafeIntegerRemainsExactAndWrongTypesAreRejected() throws Exception {
        var table = create("TB011");
        String path = "/api/v1/admin/tables/" + table.id();
        jdbc.update("UPDATE cafe_tables SET version=9007199254740993 WHERE id=?",table.id());
        mvc.perform(get(path).with(user("admin").roles("ADMIN"))).andExpect(status().isOk())
                .andExpect(content().string(org.hamcrest.Matchers.containsString("\"version\":9007199254740993")));
        for (String invalid : new String[]{"0.9", "1e0", "\"9007199254740993\"", "true", "[]", "9223372036854775808", "-1"}) {
            mvc.perform(patch(path).with(user("admin").roles("ADMIN")).contentType("application/json")
                    .content("{\"state\":\"Lỗi\",\"expectedVersion\":" + invalid + "}"))
                    .andExpect(status().isBadRequest());
        }
        mvc.perform(patch(path).with(user("admin").roles("ADMIN")).contentType("application/json")
                .content("{\"state\":\"Lỗi\",\"expectedVersion\":9007199254740993}"))
                .andExpect(status().isOk()).andExpect(content().string(org.hamcrest.Matchers.containsString("\"version\":9007199254740994")));
        for (String invalid : new String[]{"01", "1.0", "9223372036854775808", "-1"}) {
            mvc.perform(delete(path).param("expectedVersion",invalid).with(user("admin").roles("ADMIN")))
                    .andExpect(status().isBadRequest());
        }
        mvc.perform(delete(path).param("expectedVersion","9007199254740994").with(user("admin").roles("ADMIN")))
                .andExpect(status().isNoContent());
        assertThat(jdbc.queryForObject("SELECT version FROM cafe_tables WHERE id=?",Long.class,table.id()))
                .isEqualTo(9007199254740995L);
    }

    @Test void sessionCommittedDuringEditIsSeenByTheCurrentLockingRead() throws Exception {
        org.springframework.test.context.transaction.TestTransaction.end();
        var table = create("TB997");
        long id = Long.parseLong(table.id());
        jdbc.update("INSERT INTO users(id,username,password_hash,full_name,email,role,status) VALUES(91103,'table-race','test-only','Synthetic','table-race@example.invalid','ADMIN','ACTIVE')");
        var attempted = new java.util.concurrent.CountDownLatch(1);
        try (var connection = jdbc.getDataSource().getConnection();
                var executor = java.util.concurrent.Executors.newSingleThreadExecutor()) {
            connection.setAutoCommit(false);
            try (var statement = connection.prepareStatement("SELECT id FROM cafe_tables WHERE id=? FOR UPDATE")) {
                statement.setLong(1,id);
                try (var result = statement.executeQuery()) { assertThat(result.next()).isTrue(); }
            }
            try (var statement = connection.prepareStatement("INSERT INTO table_sessions(table_id,session_code,opened_by_user_id) VALUES(?,'TABLE-RACE',91103)")) {
                statement.setLong(1,id); statement.executeUpdate();
            }
            var edit = executor.submit(() -> {
                attempted.countDown();
                assertThatThrownBy(() -> service.edit(id,new TableManagementService.Edit("Lỗi",0L)))
                        .hasMessageContaining("409").hasMessageContaining("phiên mở");
            });
            assertThat(attempted.await(5,java.util.concurrent.TimeUnit.SECONDS)).isTrue();
            connection.commit();
            edit.get(10,java.util.concurrent.TimeUnit.SECONDS);
            assertThat(service.get(id).status()).isEqualTo("ACTIVE");
            assertThat(service.get(id).version()).isZero();
            assertThat(service.get(id).empty()).isFalse();
        } finally {
            jdbc.update("DELETE FROM table_sessions WHERE table_id=?",id);
            jdbc.update("DELETE FROM cafe_tables WHERE id=?",id);
            jdbc.update("DELETE FROM users WHERE id=91103");
        }
    }

    @Test void concurrentEditsHaveOnlyOneWinner() throws Exception {
        org.springframework.test.context.transaction.TestTransaction.end();
        var table = create("TB998");
        long id = Long.parseLong(table.id());
        try (var executor = java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var start = new java.util.concurrent.CountDownLatch(1);
            java.util.concurrent.Callable<Boolean> edit = () -> {
                start.await();
                try { service.edit(id,new TableManagementService.Edit("Lỗi",0L)); return true; }
                catch (org.springframework.web.server.ResponseStatusException conflict) {
                    assertThat(conflict.getStatusCode().value()).isEqualTo(409); return false;
                }
            };
            var first=executor.submit(edit); var second=executor.submit(edit); start.countDown();
            assertThat(java.util.List.of(first.get(10,java.util.concurrent.TimeUnit.SECONDS),
                    second.get(10,java.util.concurrent.TimeUnit.SECONDS))).containsExactlyInAnyOrder(true,false);
            assertThat(service.get(id).version()).isEqualTo(1);
        } finally { jdbc.update("DELETE FROM cafe_tables WHERE id=?",id); }
    }
}
