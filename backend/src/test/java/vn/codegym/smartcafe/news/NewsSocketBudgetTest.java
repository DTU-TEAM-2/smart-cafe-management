package vn.codegym.smartcafe.news;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.IntStream;
import org.junit.jupiter.api.*;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.http.server.ServletServerHttpResponse;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.web.socket.*;
import vn.codegym.smartcafe.config.BearerTokenAuthenticator;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class NewsSocketBudgetTest {
    final BearerTokenAuthenticator authenticator = mock(BearerTokenAuthenticator.class);
    final SimpleMeterRegistry meters = new SimpleMeterRegistry();
    final MutableClock clock = new MutableClock();
    NewsSocket socket;
    final Authentication staff = UsernamePasswordAuthenticationToken.authenticated("budget-staff", null,
            List.of(new SimpleGrantedAuthority("ROLE_STAFF")));

    @BeforeEach
    void setup() {
        socket = new NewsSocket(authenticator, meters, clock, 128, 64, 16, 4);
        when(authenticator.authenticate("Bearer staff")).thenReturn(staff);
        when(authenticator.isCurrentStaff(staff)).thenReturn(true);
    }
    @AfterEach
    void cleanup() { socket.shutdown(); meters.close(); }

    @Test
    void rejectsExcessSourceBeforeUpgradeWithoutTrustingForwardedHeaders() {
        for (int i = 0; i < 16; i++) assertThat(admit("192.0.2.1").accepted()).isTrue();
        var request = new MockHttpServletRequest("GET", "/api/v1/news/events");
        request.setRemoteAddr("192.0.2.1"); request.addHeader("X-Forwarded-For", "198.51.100.200");
        var response = new MockHttpServletResponse();
        assertThat(socket.beforeHandshake(new ServletServerHttpRequest(request), new ServletServerHttpResponse(response),
                socket, new HashMap<>())).isFalse();
        assertThat(response.getStatus()).isEqualTo(429);
        assertThat(response.getHeader("Retry-After")).isEqualTo("10");
        assertThat(connections()).isEqualTo(16);
        assertThat(rejections("source")).isEqualTo(1);
        verifyNoInteractions(authenticator);
    }

    @Test
    void totalBudgetIncludesAuthenticatedClientsAndTransportErrorsReleaseSlots() throws Exception {
        socket.shutdown(); meters.clear();
        socket = new NewsSocket(authenticator, meters, clock, 4, 4, 4, 4);
        var sessions = new ArrayList<WebSocketSession>();
        for (int i = 0; i < 4; i++) {
            var session = establish(admit("192.0.2.1")); sessions.add(session);
            socket.handleMessage(session, new TextMessage("Bearer staff"));
        }
        assertThat(admit("192.0.2.2").accepted()).isFalse();
        assertThat(rejections("total")).isEqualTo(1);
        socket.handleTransportError(sessions.getFirst(), new java.io.IOException("test disconnect"));
        assertThat(connections()).isEqualTo(3);
        assertThat(admit("192.0.2.2").accepted()).isTrue();
    }

    @Test
    void pendingBudgetIsGlobalAndFailedHandshakeReleasesReservation() {
        for (int i = 0; i < 63; i++) assertThat(admit(source(i)).accepted()).isTrue();
        var last = admit(source(63));
        assertThat(last.accepted()).isTrue();
        assertThat(admit(source(64)).accepted()).isFalse();
        assertThat(connections()).isEqualTo(64);
        socket.afterHandshake(last.request(), new ServletServerHttpResponse(last.response()), socket,
                new java.io.IOException("failed upgrade"));
        assertThat(connections()).isEqualTo(63);
        var deniedOrigin = admit(source(64));
        assertThat(deniedOrigin.accepted()).isTrue();
        deniedOrigin.response().setStatus(403);
        socket.afterHandshake(deniedOrigin.request(), new ServletServerHttpResponse(deniedOrigin.response()), socket, null);
        assertThat(connections()).isEqualTo(63);
        verifyNoInteractions(authenticator);
    }

    @Test
    void concurrentAuthenticationIsBoundedPerAccountAndDisconnectReclaimsSlot() throws Exception {
        var sessions = new ArrayList<WebSocketSession>();
        for (int i = 0; i < 12; i++) sessions.add(establish(admit(source(i))));
        try (var pool = Executors.newFixedThreadPool(12)) {
            var jobs = sessions.stream().map(session -> pool.submit(() -> {
                socket.handleMessage(session, new TextMessage("Bearer staff")); return null;
            })).toList();
            for (var job : jobs) job.get(10, TimeUnit.SECONDS);
        }
        assertThat(connections()).isEqualTo(4);
        assertThat(meters.get("news.websocket.pending").gauge().value()).isZero();
        assertThat(rejections("account")).isEqualTo(8);
        var rejected = sessions.stream().filter(this::wasClosed).toList();
        assertThat(rejected).hasSize(8);
        for (var session : rejected) verify(session).close(CloseStatus.SERVICE_OVERLOAD);
        socket.afterConnectionClosed(sessions.stream().filter(session -> !wasClosed(session)).findFirst().orElseThrow(), CloseStatus.NORMAL);
        var replacement = establish(admit(source(20)));
        socket.handleMessage(replacement, new TextMessage("Bearer staff"));
        verify(replacement).sendMessage(any(TextMessage.class));
        assertThat(connections()).isEqualTo(4);
        clearInvocations(authenticator);
        socket.revalidateClients();
        verify(authenticator, times(4)).isCurrentStaff(staff);
        verifyNoMoreInteractions(authenticator);
    }

    @Test
    void expiryReclaimsUnfinishedUpgradesAndSilentSocketsAndLateBearerNeverQueriesDatabase() throws Exception {
        var unfinished = admit(source(1));
        var silent = establish(admit(source(2)));
        var late = establish(admit(source(3)));
        clock.advance(Duration.ofSeconds(10));
        socket.handleMessage(late, new TextMessage("Bearer staff"));
        verify(late).close(CloseStatus.POLICY_VIOLATION);
        verifyNoInteractions(authenticator);
        socket.expirePendingClients();
        verify(silent).close(CloseStatus.POLICY_VIOLATION);
        assertThat(connections()).isZero();
        var orphan = mock(WebSocketSession.class);
        when(orphan.getAttributes()).thenReturn(unfinished.attributes());
        socket.afterConnectionEstablished(orphan);
        verify(orphan).close(CloseStatus.POLICY_VIOLATION);
        assertThat(connections()).isZero();
    }

    @Test
    void expiryContinuesWhileStaffRevalidationWaitsForDatabase() throws Exception {
        var active = establish(admit(source(1)));
        socket.handleMessage(active, new TextMessage("Bearer staff"));
        var pending = establish(admit(source(2)));
        var validating = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var expired = new CountDownLatch(1);
        when(authenticator.isCurrentStaff(staff)).thenAnswer(call -> {
            validating.countDown();
            return release.await(10, TimeUnit.SECONDS);
        });
        doAnswer(call -> { expired.countDown(); return null; }).when(pending).close(CloseStatus.POLICY_VIOLATION);
        socket.startExpiry();
        try {
            assertThat(validating.await(8, TimeUnit.SECONDS)).isTrue();
            clock.advance(Duration.ofSeconds(10));
            assertThat(expired.await(3, TimeUnit.SECONDS)).isTrue();
            assertThat(connections()).isEqualTo(1);
        } finally {
            release.countDown();
        }
    }

    @Test
    void twoBurstsOfOneThousandConcurrentAdmissionsStayBoundedAndRecover() throws Exception {
        for (int burst = 0; burst < 2; burst++) {
            var accepted = new ConcurrentLinkedQueue<WebSocketSession>();
            try (var pool = Executors.newFixedThreadPool(32)) {
                var jobs = IntStream.range(0, 1000).mapToObj(i -> pool.submit(() -> {
                    var admission = admit(source(i));
                    if (admission.accepted()) accepted.add(establish(admission));
                    return null;
                })).toList();
                for (var job : jobs) job.get(20, TimeUnit.SECONDS);
            }
            assertThat(accepted).hasSize(64);
            assertThat(connections()).isEqualTo(64);
            for (var session : accepted) socket.afterConnectionClosed(session, CloseStatus.NORMAL);
            assertThat(connections()).isZero();
        }
        assertThat(rejections("pending")).isEqualTo(1872);
        verifyNoInteractions(authenticator);
    }

    @Test
    void shutdownRefusesNewUpgradesAndInvalidLimitsFailClosed() {
        assertThat(admit(source(1)).accepted()).isTrue(); socket.shutdown();
        var refused = admit(source(2));
        assertThat(refused.accepted()).isFalse();
        assertThat(refused.response().getStatus()).isEqualTo(503);
        assertThat(connections()).isZero();
        assertThatIllegalArgumentException().isThrownBy(() -> new NewsSocket(authenticator, meters, clock, 0, 1, 1, 1));
        assertThatIllegalArgumentException().isThrownBy(() -> new NewsSocket(authenticator, meters, clock, 4, 5, 1, 1));
        assertThatIllegalArgumentException().isThrownBy(() -> new NewsSocket(authenticator, meters, clock, 4, 4, 4, 4, -1));
        assertThatIllegalArgumentException().isThrownBy(() -> new NewsSocket(authenticator, meters, clock, 4, 4, 4, 4, 4999));
        assertThatIllegalArgumentException().isThrownBy(() -> new NewsSocket(authenticator, meters, clock, 4, 4, 4, 4, 300001));
    }

    @Test
    void heartbeatAnnouncesIntervalSendsWhenIdleResetsOnChangeAndReclaimsDeadSocket() throws Exception {
        var session = establish(admit(source(1)));
        socket.handleMessage(session, new TextMessage("Bearer staff"));
        verify(session).sendMessage(new TextMessage("{\"type\":\"READY\",\"heartbeatIntervalMs\":25000}"));
        clearInvocations(session);

        clock.advance(Duration.ofSeconds(20));
        socket.scheduleHeartbeats();
        verify(session, after(150).never()).sendMessage(any());

        clock.advance(Duration.ofSeconds(5));
        socket.scheduleHeartbeats();
        verify(session, timeout(2000)).sendMessage(new TextMessage("{\"type\":\"HEARTBEAT\"}"));
        clearInvocations(session);

        // A NEWS_CHANGED delivery refreshes activity so an extra heartbeat is not sent prematurely.
        clock.advance(Duration.ofSeconds(15));
        socket.changed(new NewsChanged("1", "UPDATED", 1, true));
        verify(session, timeout(2000)).sendMessage(new TextMessage("{\"type\":\"NEWS_CHANGED\"}"));
        clearInvocations(session);

        clock.advance(Duration.ofSeconds(15));
        socket.scheduleHeartbeats();
        verify(session, after(150).never()).sendMessage(any());

        // When the transport fails on heartbeat, the dead socket is closed and its slot is released.
        doThrow(new java.io.IOException("half-open peer")).when(session).sendMessage(new TextMessage("{\"type\":\"HEARTBEAT\"}"));
        clock.advance(Duration.ofSeconds(10));
        socket.scheduleHeartbeats();
        verify(session, timeout(2000)).close(CloseStatus.SERVER_ERROR);
        assertThat(connections()).isZero();
    }

    @Test
    void disabledHeartbeatOmitsIntervalAndRevokedStaffNeverReceivesHeartbeat() throws Exception {
        socket.shutdown(); meters.clear();
        socket = new NewsSocket(authenticator, meters, clock, 8, 8, 8, 8, 0);
        var disabled = establish(admit(source(1)));
        socket.handleMessage(disabled, new TextMessage("Bearer staff"));
        verify(disabled).sendMessage(new TextMessage("{\"type\":\"READY\"}"));
        clearInvocations(disabled);
        clock.advance(Duration.ofMinutes(10));
        socket.scheduleHeartbeats();
        verify(disabled, after(150).never()).sendMessage(any());

        socket.shutdown(); meters.clear();
        socket = new NewsSocket(authenticator, meters, clock, 8, 8, 8, 8, 25_000L);
        var revoked = establish(admit(source(2)));
        socket.handleMessage(revoked, new TextMessage("Bearer staff"));
        clearInvocations(revoked);
        when(authenticator.isCurrentStaff(staff)).thenReturn(false);
        clock.advance(Duration.ofSeconds(25));
        socket.scheduleHeartbeats();
        verify(revoked, timeout(2000)).close(CloseStatus.POLICY_VIOLATION);
        verify(revoked, never()).sendMessage(new TextMessage("{\"type\":\"HEARTBEAT\"}"));
        assertThat(connections()).isZero();
    }

    @Test
    void stalledHeartbeatsNeverBlockOrDropNewsChangedDelivery() throws Exception {
        socket.shutdown(); meters.clear();
        socket = new NewsSocket(authenticator, meters, clock, 4, 4, 4, 4, 25_000L);
        var heartbeatEntered = new CountDownLatch(2);
        var releaseHeartbeats = new CountDownLatch(1);
        var heartbeatsExited = new CountDownLatch(2);
        var stalled = new ArrayList<WebSocketSession>();
        for (int i = 0; i < 2; i++) {
            var session = establish(admit(source(i)));
            socket.handleMessage(session, new TextMessage("Bearer staff"));
            doAnswer(call -> {
                heartbeatEntered.countDown();
                try {
                    releaseHeartbeats.await(10, TimeUnit.SECONDS);
                } finally {
                    heartbeatsExited.countDown();
                }
                return null;
            }).when(session).sendMessage(new TextMessage("{\"type\":\"HEARTBEAT\"}"));
            stalled.add(session);
        }
        var healthy = establish(admit(source(2)));
        socket.handleMessage(healthy, new TextMessage("Bearer staff"));
        clearInvocations(healthy);

        try {
            clock.advance(Duration.ofSeconds(25));
            socket.scheduleHeartbeats();
            assertThat(heartbeatEntered.await(5, TimeUnit.SECONDS)).isTrue();
            // Even while heartbeat workers are blocked, NEWS_CHANGED delivers on its isolated delivery pool with zero drops.
            socket.changed(new NewsChanged("1", "UPDATED", 1, true));
            verify(healthy, timeout(2000)).sendMessage(new TextMessage("{\"type\":\"NEWS_CHANGED\"}"));
            assertThat(meters.find("news.websocket.delivery.dropped").counter()).isNull();
        } finally {
            releaseHeartbeats.countDown();
            assertThat(heartbeatsExited.await(5, TimeUnit.SECONDS)).isTrue();
        }
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.CsvSource({"64,5000", "256,25000", "64,300000"})
    void healthyHeartbeatsProgressWhileSeveralTransportsRemainBlocked(int subscribers, long interval) throws Exception {
        socket.shutdown(); meters.clear();
        socket = new NewsSocket(authenticator, meters, clock, subscribers, subscribers, subscribers, subscribers, interval);
        var heartbeat = new TextMessage("{\"type\":\"HEARTBEAT\"}");
        var release = new CountDownLatch(1);
        var healthy = new CountDownLatch(subscribers - 6);
        var stalled = new CountDownLatch(6);
        var stalledExited = new CountDownLatch(6);
        for (int i = 0; i < subscribers; i++) {
            var session = establish(admit(source(i)));
            socket.handleMessage(session, new TextMessage("Bearer staff"));
            if (i < 6) {
                doAnswer(call -> {
                    stalled.countDown();
                    try {
                        release.await(20, TimeUnit.SECONDS);
                    } finally {
                        stalledExited.countDown();
                    }
                    return null;
                }).when(session).sendMessage(heartbeat);
            } else {
                doAnswer(call -> { healthy.countDown(); return null; }).when(session).sendMessage(heartbeat);
            }
        }
        try {
            clock.advance(Duration.ofMillis(interval));
            socket.scheduleHeartbeats();
            assertThat(healthy.await(3, TimeUnit.SECONDS)).as("healthy sends finish before blocked transports return").isTrue();
            assertThat(stalled.await(3, TimeUnit.SECONDS)).isTrue();
            assertThat(connections()).isEqualTo(subscribers);
        } finally {
            release.countDown();
            assertThat(stalledExited.await(5, TimeUnit.SECONDS)).isTrue();
        }
    }

    @Test
    void saturatedHeartbeatSlotsRejectWorkAndShutdownInterruptsChecks() throws Exception {
        socket.shutdown(); meters.clear();
        socket = new NewsSocket(authenticator, meters, clock, 1, 1, 1, 1, 5000);
        var retired = establish(admit(source(1)));
        socket.handleMessage(retired, new TextMessage("Bearer staff"));
        var validating = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var checkInterrupted = new CountDownLatch(1);
        when(authenticator.isCurrentStaff(staff)).thenAnswer(call -> {
            if (Thread.currentThread().getName().startsWith("news-socket-heartbeat-")) {
                validating.countDown();
                try {
                    release.await();
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    checkInterrupted.countDown();
                    return false;
                }
            }
            return true;
        });
        var heartbeat = new TextMessage("{\"type\":\"HEARTBEAT\"}");
        try {
            clock.advance(Duration.ofSeconds(5));
            socket.scheduleHeartbeats();
            assertThat(validating.await(3, TimeUnit.SECONDS)).isTrue();
            socket.afterConnectionClosed(retired, CloseStatus.NORMAL);
            var replacement = establish(admit(source(2)));
            socket.handleMessage(replacement, new TextMessage("Bearer staff"));
            clock.advance(Duration.ofSeconds(5));
            socket.scheduleHeartbeats();
            assertThat(meters.get("news.websocket.heartbeat.rejected").counter().count()).isEqualTo(1);
            assertThat(meters.get("news.websocket.heartbeat.active").gauge().value()).isEqualTo(1);
            verify(replacement, never()).sendMessage(heartbeat);

            socket.shutdown();
            assertThat(checkInterrupted.await(3, TimeUnit.SECONDS)).isTrue();
            verify(retired, never()).sendMessage(heartbeat);
            verify(replacement, never()).sendMessage(heartbeat);
            verify(replacement).close(CloseStatus.GOING_AWAY);
            assertThat(connections()).isZero();
        } finally { release.countDown(); }
    }

    @Test
    void blockedPeriodicStaffCheckDoesNotHoldTheHeartbeatScheduler() throws Exception {
        var session = establish(admit(source(1)));
        socket.handleMessage(session, new TextMessage("Bearer staff"));
        var checking = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        when(authenticator.isCurrentStaff(staff)).thenAnswer(call -> {
            if (!Thread.currentThread().getName().startsWith("news-socket-heartbeat-")) {
                checking.countDown();
                release.await();
            }
            return true;
        });
        try (var sweep = Executors.newSingleThreadExecutor()) {
            var periodicCheck = sweep.submit(socket::revalidateClients);
            try {
                assertThat(checking.await(3, TimeUnit.SECONDS)).isTrue();
                clock.advance(Duration.ofSeconds(25));
                socket.scheduleHeartbeats();
                verify(session, timeout(2000)).sendMessage(new TextMessage("{\"type\":\"HEARTBEAT\"}"));
                assertThat(periodicCheck.isDone()).isFalse();
            } finally { release.countDown(); }
            periodicCheck.get(3, TimeUnit.SECONDS);
        }
    }

    @Test
    void heartbeatAndNewsChangedSerializeOnTheSameTransport() throws Exception {
        var session = establish(admit(source(1)));
        socket.handleMessage(session, new TextMessage("Bearer staff"));
        var heartbeat = new TextMessage("{\"type\":\"HEARTBEAT\"}");
        var newsChanged = new TextMessage("{\"type\":\"NEWS_CHANGED\"}");
        var writing = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        doAnswer(call -> {
            writing.countDown();
            release.await();
            return null;
        }).when(session).sendMessage(heartbeat);
        try {
            clock.advance(Duration.ofSeconds(25));
            socket.scheduleHeartbeats();
            assertThat(writing.await(3, TimeUnit.SECONDS)).isTrue();
            socket.changed(new NewsChanged("1", "UPDATED", 1, true));
            // The decorator can accept the hint into its buffer while the native send is still held.
            verify(authenticator, timeout(2000).times(3)).isCurrentStaff(staff);
            verify(session, never()).sendMessage(newsChanged);
        } finally { release.countDown(); }
        verify(session, timeout(2000)).sendMessage(newsChanged);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(ints = {64, 256})
    void slowSubscribersDoNotBlockTheCommitThread(int subscribers) throws Exception {
        socket.shutdown(); meters.clear();
        socket = new NewsSocket(authenticator, meters, clock, 256, 256, 256, 256);
        var entered = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var delivered = new CountDownLatch(subscribers);
        for (int i = 0; i < subscribers; i++) {
            var session = establish(admit(source(i)));
            socket.handleMessage(session, new TextMessage("Bearer staff"));
            doAnswer(call -> {
                entered.countDown();
                if (!release.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("Slow socket timed out");
                delivered.countDown();
                return null;
            }).when(session).sendMessage(any(TextMessage.class));
        }
        try (var request = Executors.newSingleThreadExecutor()) {
            var commit = request.submit(() -> socket.changed(new NewsChanged("1", "UPDATED", 1, true)));
            try {
                assertThat(entered.await(5, TimeUnit.SECONDS)).isTrue();
                commit.get(1, TimeUnit.SECONDS);
                assertThat(delivered.getCount()).isEqualTo(subscribers);
            } finally { release.countDown(); }
            assertThat(delivered.await(5, TimeUnit.SECONDS)).isTrue();
        }
    }

    @Test
    void fullDeliveryQueueNeverRunsOnCallerAndReconnectCanRefreshMissedHints() throws Exception {
        socket.shutdown(); meters.clear();
        socket = new NewsSocket(authenticator, meters, clock, 4, 4, 4, 4);
        var entered = new CountDownLatch(4);
        var release = new CountDownLatch(1);
        var sessions = new ArrayList<WebSocketSession>();
        for (int i = 0; i < 4; i++) {
            var session = establish(admit(source(i))); sessions.add(session);
            socket.handleMessage(session, new TextMessage("Bearer staff"));
            doAnswer(call -> {
                entered.countDown();
                if (!release.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("Slow socket timed out");
                return null;
            }).when(session).sendMessage(any(TextMessage.class));
        }
        try {
            socket.changed(new NewsChanged("1", "UPDATED", 1, true));
            assertThat(entered.await(5, TimeUnit.SECONDS)).isTrue();
            socket.changed(new NewsChanged("1", "UPDATED", 2, true));
            assertThat(meters.get("news.websocket.delivery.queued").gauge().value()).isEqualTo(4);
            socket.changed(new NewsChanged("1", "UPDATED", 3, true));
            assertThat(meters.get("news.websocket.delivery.dropped").counter().count()).isEqualTo(4);
            assertThat(meters.get("news.websocket.delivery.queued").gauge().value()).isEqualTo(4);
            for (var session : sessions) verify(session, never()).close(any(CloseStatus.class));
            socket.expirePendingClients();
            for (var session : sessions) verify(session).close(CloseStatus.SERVICE_OVERLOAD);
            assertThat(connections()).isZero();
            var replacement = establish(admit(source(9)));
            socket.handleMessage(replacement, new TextMessage("Bearer staff"));
            verify(replacement).sendMessage(argThat(message -> message.getPayload().toString().contains("READY")));
        } finally { release.countDown(); }
    }

    @Test
    void queuedDeliveryRechecksRevocationAndNativeSendHasFiveSecondTimeout() throws Exception {
        var nativeSession = mock(jakarta.websocket.Session.class);
        var properties = new HashMap<String, Object>();
        when(nativeSession.getUserProperties()).thenReturn(properties);
        var standard = mock(org.springframework.web.socket.adapter.standard.StandardWebSocketSession.class);
        when(standard.getAttributes()).thenReturn(admit(source(1)).attributes());
        when(standard.getNativeSession()).thenReturn(nativeSession);
        when(standard.isOpen()).thenReturn(true);
        socket.afterConnectionEstablished(standard);
        assertThat(properties).containsEntry("org.apache.tomcat.websocket.BLOCKING_SEND_TIMEOUT", 5000L);
        socket.handleMessage(standard, new TextMessage("Bearer staff"));
        clearInvocations(standard);
        when(authenticator.isCurrentStaff(staff)).thenReturn(false);
        socket.changed(new NewsChanged("1", "UPDATED", 1, true));
        verify(standard, timeout(2000)).close(CloseStatus.POLICY_VIOLATION);
        verify(standard, never()).sendMessage(any());
    }

    private Admission admit(String address) {
        var request = new MockHttpServletRequest("GET", "/api/v1/news/events"); request.setRemoteAddr(address);
        var servlet = new ServletServerHttpRequest(request); var response = new MockHttpServletResponse();
        var attributes = new HashMap<String, Object>();
        boolean accepted = socket.beforeHandshake(servlet, new ServletServerHttpResponse(response), socket, attributes);
        return new Admission(servlet, response, attributes, accepted);
    }
    private WebSocketSession establish(Admission admission) throws Exception {
        assertThat(admission.accepted()).isTrue();
        var session = mock(WebSocketSession.class);
        when(session.getId()).thenReturn(UUID.randomUUID().toString());
        when(session.getAttributes()).thenReturn(admission.attributes()); when(session.isOpen()).thenReturn(true);
        socket.afterConnectionEstablished(session); return session;
    }
    private boolean wasClosed(WebSocketSession session) {
        return mockingDetails(session).getInvocations().stream().anyMatch(call -> call.getMethod().getName().equals("close"));
    }
    private String source(int i) { return "192.0." + (i / 250) + "." + (i % 250 + 1); }
    private double connections() { return meters.get("news.websocket.connections").gauge().value(); }
    private double rejections(String reason) { return meters.get("news.websocket.rejected").tag("reason", reason).counter().count(); }
    private record Admission(ServletServerHttpRequest request, MockHttpServletResponse response,
            Map<String, Object> attributes, boolean accepted) {}
    private static class MutableClock extends Clock {
        private final AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2030-01-01T00:00:00Z"));
        void advance(Duration duration) { now.updateAndGet(value -> value.plus(duration)); }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now.get(); }
    }
}
