package vn.codegym.smartcafe.news;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.http.server.ServletServerHttpResponse;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.adapter.standard.StandardWebSocketSession;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;
import vn.codegym.smartcafe.config.BearerTokenAuthenticator;

/** First frame carries bearer; admission counts both HTTP upgrades and established sockets. */
@Configuration
@EnableWebSocket
class NewsSocket extends TextWebSocketHandler implements WebSocketConfigurer, HandshakeInterceptor {
    private static final String ADMISSION = NewsSocket.class.getName() + ".admission";
    static final long DEFAULT_HEARTBEAT_INTERVAL_MS = 25_000L;
    static final long MIN_HEARTBEAT_INTERVAL_MS = 5_000L;
    static final long MAX_HEARTBEAT_INTERVAL_MS = 300_000L;
    private final BearerTokenAuthenticator authenticator;
    private final MeterRegistry meters;
    private final Clock clock;
    private final int maxConnections, maxPending, maxPerSource, maxPerAccount;
    private final long heartbeatIntervalMs;
    private final ConcurrentHashMap<String, Client> clients = new ConcurrentHashMap<>();
    private final ThreadPoolExecutor delivery;
    private final ThreadPoolExecutor heartbeat;
    private volatile boolean stopping;
    private final ScheduledExecutorService expiry = Executors.newScheduledThreadPool(3, task -> {
        var thread = new Thread(task, "news-socket-maintenance");
        thread.setDaemon(true);
        return thread;
    });

    NewsSocket(BearerTokenAuthenticator authenticator, MeterRegistry meters, Clock clock,
            int maxConnections, int maxPending, int maxPerSource, int maxPerAccount) {
        this(authenticator, meters, clock, maxConnections, maxPending, maxPerSource, maxPerAccount,
                DEFAULT_HEARTBEAT_INTERVAL_MS);
    }

    @Autowired
    NewsSocket(BearerTokenAuthenticator authenticator, MeterRegistry meters, Clock clock,
            @Value("${smartcafe.news.socket.max-connections:256}") int maxConnections,
            @Value("${smartcafe.news.socket.max-pending:64}") int maxPending,
            @Value("${smartcafe.news.socket.max-per-source:16}") int maxPerSource,
            @Value("${smartcafe.news.socket.max-per-account:4}") int maxPerAccount,
            @Value("${smartcafe.news.socket.heartbeat-interval-ms:25000}") long heartbeatIntervalMs) {
        if (maxConnections < 1 || maxConnections > 4096 || maxPending < 1 || maxPending > maxConnections
                || maxPerSource < 1 || maxPerSource > maxConnections
                || maxPerAccount < 1 || maxPerAccount > maxConnections) {
            throw new IllegalArgumentException("Invalid News WebSocket connection budgets.");
        }
        if (heartbeatIntervalMs != 0
                && (heartbeatIntervalMs < MIN_HEARTBEAT_INTERVAL_MS || heartbeatIntervalMs > MAX_HEARTBEAT_INTERVAL_MS)) {
            throw new IllegalArgumentException("Invalid News WebSocket heartbeat interval.");
        }
        this.authenticator = authenticator;
        this.meters = meters;
        this.clock = clock;
        this.maxConnections = maxConnections;
        this.maxPending = maxPending;
        this.maxPerSource = maxPerSource;
        this.maxPerAccount = maxPerAccount;
        this.heartbeatIntervalMs = heartbeatIntervalMs;
        delivery = new ThreadPoolExecutor(4, 4, 0, TimeUnit.SECONDS,
                new ArrayBlockingQueue<>(maxConnections), task -> {
                    var thread = new Thread(task, "news-socket-delivery");
                    thread.setDaemon(true);
                    return thread;
                }, new ThreadPoolExecutor.AbortPolicy());
        // A blocked heartbeat occupies its own slot, never a shared FIFO ahead of healthy clients.
        heartbeat = new ThreadPoolExecutor(0, maxConnections, 30, TimeUnit.SECONDS,
                new SynchronousQueue<>(), Thread.ofVirtual().name("news-socket-heartbeat-", 0).factory(),
                new ThreadPoolExecutor.AbortPolicy());
        Gauge.builder("news.websocket.connections", clients, Map::size).register(meters);
        Gauge.builder("news.websocket.pending", clients,
                map -> map.values().stream().filter(client -> client.authentication() == null).count()).register(meters);
        Gauge.builder("news.websocket.delivery.queued", delivery, pool -> pool.getQueue().size()).register(meters);
        Gauge.builder("news.websocket.delivery.active", delivery, ThreadPoolExecutor::getActiveCount).register(meters);
        Gauge.builder("news.websocket.heartbeat.active", heartbeat, ThreadPoolExecutor::getActiveCount).register(meters);
    }

    @PostConstruct
    void startExpiry() {
        // Expiry and heartbeat scheduling must keep running while revalidation waits for JDBC.
        expiry.scheduleWithFixedDelay(this::expirePendingClients, 1, 1, TimeUnit.SECONDS);
        expiry.scheduleWithFixedDelay(this::revalidateClients, 5, 5, TimeUnit.SECONDS);
        if (heartbeatIntervalMs > 0) expiry.scheduleWithFixedDelay(this::scheduleHeartbeats, 1, 1, TimeUnit.SECONDS);
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        // Keep Spring's same-origin check; do not trust forwarded IP headers from the browser.
        registry.addHandler(this, "/api/v1/news/events").addInterceptors(this);
    }

    @Override
    public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response,
            WebSocketHandler handler, Map<String, Object> attributes) {
        String source = source(request.getRemoteAddress());
        String refused;
        synchronized (clients) {
            refused = admissionRefusal(source);
            if (refused == null) {
                String id = UUID.randomUUID().toString();
                Instant now = clock.instant();
                clients.put(id, new Client(null, null, source, now.plusSeconds(10), now));
                attributes.put(ADMISSION, id);
                if (request instanceof ServletServerHttpRequest servlet) {
                    servlet.getServletRequest().setAttribute(ADMISSION, id);
                }
                return true;
            }
        }
        rejected(refused);
        response.setStatusCode(stopping ? HttpStatus.SERVICE_UNAVAILABLE : HttpStatus.TOO_MANY_REQUESTS);
        response.getHeaders().set("Retry-After", "10");
        return false;
    }

    private String admissionRefusal(String source) {
        if (stopping) return "stopping";
        if (source == null) return "unknown_source";
        if (clients.size() >= maxConnections) return "total";
        if (clients.values().stream().filter(client -> client.authentication() == null).count() >= maxPending) return "pending";
        if (clients.values().stream().filter(client -> source.equals(client.source())).count() >= maxPerSource) return "source";
        return null;
    }

    private String source(InetSocketAddress address) {
        return address == null || address.getAddress() == null ? null : address.getAddress().getHostAddress();
    }

    @Override
    public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response,
            WebSocketHandler handler, Exception exception) {
        boolean failedResponse = response instanceof ServletServerHttpResponse servletResponse
                && servletResponse.getServletResponse().getStatus() >= 400;
        if ((exception != null || failedResponse) && request instanceof ServletServerHttpRequest servlet) {
            Object id = servlet.getServletRequest().getAttribute(ADMISSION);
            if (id instanceof String admission) close(admission, null, CloseStatus.SERVER_ERROR);
        }
        // A failed upgrade without an exception is still reclaimed by the pending deadline.
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws IOException {
        String id = admission(session);
        synchronized (clients) {
            var client = id == null ? null : clients.get(id);
            if (client != null && client.session() == null && client.deadline().isAfter(clock.instant())) {
                session.setTextMessageSizeLimit(4096);
                session.setBinaryMessageSizeLimit(1);
                if (session instanceof StandardWebSocketSession standard) {
                    // The decorator's send limit alone cannot interrupt a single blocked native send.
                    standard.getNativeSession().getUserProperties()
                            .put("org.apache.tomcat.websocket.BLOCKING_SEND_TIMEOUT", 5000L);
                }
                clients.put(id, new Client(new ConcurrentWebSocketSessionDecorator(session, 5000, 65536),
                        null, client.source(), client.deadline(), clock.instant()));
                return;
            }
        }
        if (id != null) close(id, null, CloseStatus.POLICY_VIOLATION);
        session.close(CloseStatus.POLICY_VIOLATION);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws IOException {
        String id = admission(session);
        var client = id == null ? null : clients.get(id);
        if (client == null) { session.close(CloseStatus.POLICY_VIOLATION); return; }
        if (client.authentication() != null || !client.deadline().isAfter(clock.instant())) {
            close(id, client, CloseStatus.POLICY_VIOLATION);
            return;
        }
        try {
            var authentication = authenticator.authenticate(message.getPayload());
            if (!authenticator.isCurrentStaff(authentication)) {
                close(id, client, CloseStatus.POLICY_VIOLATION);
                return;
            }
            Client authenticated = null;
            String refusal = "timeout";
            synchronized (clients) {
                if (clients.get(id) != client) return;
                Instant authenticatedAt = clock.instant();
                if (client.deadline().isAfter(authenticatedAt)) {
                    long sameAccount = clients.values().stream().filter(other -> other.authentication() != null
                            && authentication.getName().equals(other.authentication().getName())).count();
                    if (sameAccount < maxPerAccount) {
                        authenticated = new Client(client.session(), authentication, client.source(), client.deadline(),
                                authenticatedAt);
                        clients.put(id, authenticated);
                    } else refusal = "account";
                }
            }
            if (authenticated == null) {
                rejected(refusal);
                close(id, client, refusal.equals("account") ? CloseStatus.SERVICE_OVERLOAD : CloseStatus.POLICY_VIOLATION);
                return;
            }
            String readyPayload = heartbeatIntervalMs > 0
                    ? "{\"type\":\"READY\",\"heartbeatIntervalMs\":" + heartbeatIntervalMs + "}"
                    : "{\"type\":\"READY\"}";
            authenticated.session().sendMessage(new TextMessage(readyPayload));
            authenticated.lastActivity().set(clock.instant());
        } catch (IOException | RuntimeException failure) {
            close(id, null, CloseStatus.SERVER_ERROR);
        }
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void changed(NewsChanged event) {
        if (!event.staffFeedChanged()) return;
        // The commit thread only offers work. It never validates DB state, sends or closes sockets.
        clients.forEach((id, client) -> {
            if (client.authentication() == null || client.lagging().get()) return;
            try { delivery.execute(() -> deliver(id, client)); }
            catch (RejectedExecutionException full) {
                client.lagging().set(true);
                meters.counter("news.websocket.delivery.dropped").increment();
            }
        });
    }

    private void deliver(String id, Client client) {
        if (clients.get(id) != client || client.lagging().get()) return;
        var message = new TextMessage("{\"type\":\"NEWS_CHANGED\"}");
        meters.timer("news.websocket.delivery.duration").record(() -> {
            try {
                if (!authenticator.isCurrentStaff(client.authentication())) {
                    close(id, client, CloseStatus.POLICY_VIOLATION);
                    return;
                }
                client.session().sendMessage(message);
                client.lastActivity().set(clock.instant());
            } catch (IOException | RuntimeException failure) {
                close(id, client, CloseStatus.SERVER_ERROR);
            }
        });
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        String id = admission(session);
        if (id != null) { synchronized (clients) { clients.remove(id); } }
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        String id = admission(session);
        if (id != null) close(id, null, CloseStatus.SERVER_ERROR);
    }

    void expirePendingClients() {
        Instant now = clock.instant();
        clients.forEach((id, client) -> {
            if (client.lagging().get()) {
                close(id, client, CloseStatus.SERVICE_OVERLOAD);
            } else if (client.authentication() == null && !client.deadline().isAfter(now)) {
                close(id, client, CloseStatus.POLICY_VIOLATION);
            }
        });
    }

    void revalidateClients() {
        clients.forEach((id, client) -> {
            if (client.authentication() == null) return;
            try {
                if (!authenticator.isCurrentStaff(client.authentication())) {
                    close(id, client, CloseStatus.POLICY_VIOLATION);
                    return;
                }
            } catch (RuntimeException failure) {
                close(id, client, CloseStatus.SERVER_ERROR);
                return;
            }
        });
    }

    void scheduleHeartbeats() {
        if (heartbeatIntervalMs > 0) clients.forEach(this::maybeScheduleHeartbeat);
    }

    private void maybeScheduleHeartbeat(String id, Client client) {
        if (client.authentication() == null || client.lagging().get()) return;
        if (clock.instant().isBefore(client.lastActivity().get().plusMillis(heartbeatIntervalMs))) return;
        if (!client.heartbeatQueued().compareAndSet(false, true)) return;
        try {
            heartbeat.execute(() -> sendHeartbeat(id, client));
        } catch (RejectedExecutionException full) {
            client.heartbeatQueued().set(false);
            if (!stopping) meters.counter("news.websocket.heartbeat.rejected").increment();
        }
    }

    private void sendHeartbeat(String id, Client client) {
        try {
            if (clients.get(id) != client || client.lagging().get()) return;
            if (clock.instant().isBefore(client.lastActivity().get().plusMillis(heartbeatIntervalMs))) return;
            if (!authenticator.isCurrentStaff(client.authentication())) {
                close(id, client, CloseStatus.POLICY_VIOLATION);
                return;
            }
            if (clients.get(id) != client || client.lagging().get()) return;
            client.session().sendMessage(new TextMessage("{\"type\":\"HEARTBEAT\"}"));
            client.lastActivity().set(clock.instant());
        } catch (IOException | RuntimeException failure) {
            close(id, client, CloseStatus.SERVER_ERROR);
        } finally {
            client.heartbeatQueued().set(false);
        }
    }

    private String admission(WebSocketSession session) {
        Object id = session.getAttributes().get(ADMISSION);
        return id instanceof String value ? value : null;
    }

    private void rejected(String reason) {
        meters.counter("news.websocket.rejected", "reason", reason).increment();
    }

    private void close(String id, Client expected, CloseStatus status) {
        Client removed;
        synchronized (clients) {
            removed = expected == null ? clients.remove(id) : clients.remove(id, expected) ? expected : null;
        }
        if (removed != null && removed.session() != null) {
            try { removed.session().close(status); } catch (IOException | RuntimeException ignored) { /* Already disconnected; budget is released. */ }
        }
    }

    @PreDestroy
    void shutdown() {
        stopping = true;
        expiry.shutdownNow();
        heartbeat.shutdownNow();
        delivery.shutdownNow();
        clients.forEach((id, client) -> close(id, client, CloseStatus.GOING_AWAY));
    }

    private record Client(WebSocketSession session, Authentication authentication, String source, Instant deadline,
            AtomicBoolean lagging, AtomicReference<Instant> lastActivity, AtomicBoolean heartbeatQueued) {
        Client(WebSocketSession session, Authentication authentication, String source, Instant deadline, Instant activity) {
            this(session, authentication, source, deadline, new AtomicBoolean(), new AtomicReference<>(activity),
                    new AtomicBoolean());
        }
    }
}
