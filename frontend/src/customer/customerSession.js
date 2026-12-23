const SESSION_STORAGE_KEY = "lecker_customer_session";
const CART_STORAGE_PREFIX = "lecker_customer_cart";
const ORDERS_STORAGE_PREFIX = "lecker_customer_orders";
const ATTEMPT_STORAGE_PREFIX = "lecker_customer_attempt";

export function createStorageId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function validSession(value) {
  return Boolean(value && value.sessionId && value.token);
}

export function saveCustomerSession(value) {
  if (!validSession(value)) {
    throw new Error("Phiên khách hàng phải có sessionId và token do máy chủ cấp.");
  }

  const session = {
    sessionId: String(value.sessionId),
    token: String(value.token),
    tableNumber: String(value.tableNumber || ""),
    ...(typeof value.expiresAt === "string" && Number.isFinite(Date.parse(value.expiresAt))
      ? { expiresAt: value.expiresAt } : {}),
    ...(value.ended === true ? { ended: true } : {}),
    clientStorageId: String(value.clientStorageId || createStorageId()),
  };
  sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  return session;
}

export function readCustomerSession() {
  try {
    stripLegacyCredentialUrl();
    const saved = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!saved) return null;
    const parsed = JSON.parse(saved);
    if (!validSession(parsed)) return null;

    // Older handoffs did not include a non-secret client storage namespace.
    // Add one once so data from another token/client can never share cart state.
    if (!parsed.clientStorageId) {
      return saveCustomerSession(parsed);
    }
    return parsed;
  } catch {
    return null;
  }
}

function stripLegacyCredentialUrl() {
  const hash = window.location.hash;
  if (!hash.startsWith("#customer?") || !/(?:^|[?&])(?:token|access_token)=/i.test(hash)) return;
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#customer`);
}

export function guestSessionClosedReason(session, now = Date.now()) {
  if (session?.ended === true) return "ended";
  if (typeof session?.expiresAt === "string" && Date.parse(session.expiresAt) <= now) return "expired";
  return null;
}

export function markCustomerSessionEnded(session) {
  const current = readCustomerSession();
  if (current && current.sessionId === session?.sessionId && current?.token === session?.token
      && current?.clientStorageId === session?.clientStorageId) saveCustomerSession({ ...current, ended: true });
}

export function clearCustomerSession() {
  sessionStorage.removeItem(SESSION_STORAGE_KEY);
}

function sessionScope(session) {
  if (!validSession(session) || !session.clientStorageId) return null;
  return `${encodeURIComponent(session.sessionId)}:${encodeURIComponent(session.clientStorageId)}`;
}

function scopedKey(prefix, session) {
  const scope = sessionScope(session);
  return scope ? `${prefix}:${scope}` : null;
}

export function readSessionCart(session) {
  return readCheckout(session).cart;
}

export function readSessionOrders(session) {
  return readCheckout(session).orders;
}

function readCheckout(session) {
  const key = scopedKey("lecker_customer_checkout", session);
  const stored = key ? sessionStorage.getItem(key) : null;
  if (stored !== null) {
    const state = JSON.parse(stored);
    if (!Array.isArray(state?.cart) || !Array.isArray(state?.orders) || !Object.hasOwn(state, "attempt")) {
      throw new Error("Dữ liệu giỏ hàng đã lưu không hợp lệ.");
    }
    return state;
  }
  const legacyAttempt = scopedKey(`${ATTEMPT_STORAGE_PREFIX}:order`, session);
  return {
    cart: readJson(scopedKey(CART_STORAGE_PREFIX, session), []),
    orders: readJson(scopedKey(ORDERS_STORAGE_PREFIX, session), []),
    attempt: legacyAttempt ? JSON.parse(sessionStorage.getItem(legacyAttempt)) : null,
  };
}

function writeCheckout(session, state) {
  const key = scopedKey("lecker_customer_checkout", session);
  if (!key) throw new Error("Chưa có phiên khách hàng hợp lệ.");
  sessionStorage.setItem(key, JSON.stringify(state));
}

export function saveCheckoutDraft(session, cart, orders) {
  if (session) writeCheckout(session, { cart, orders, attempt: readOrderAttempt(session) });
}

export function getOrCreateOrderAttempt(session, newPayload, cart, orders) {
  const saved = readOrderAttempt(session);
  // If an unresolved attempt already exists (e.g. from a prior network drop/failure),
  // reuse the EXACT immutable payload & idempotencyKey so retries never duplicate or mix new items!
  if (saved) {
    return {
      idempotencyKey: saved.idempotencyKey,
      payload: saved.payload,
      isRetry: true,
    };
  }

  const idempotencyKey = createStorageId();
  const attempt = { idempotencyKey, payload: newPayload };
  try {
    writeCheckout(session, { cart, orders, attempt });
  } catch {
    throw new Error("Không thể lưu mã gửi đơn an toàn. Giỏ hàng vẫn còn, vui lòng bật bộ nhớ phiên hoặc giải phóng dung lượng rồi thử lại.");
  }
  return {
    idempotencyKey,
    payload: newPayload,
    isRetry: false,
  };
}

export function readOrderAttempt(session) {
  const saved = readCheckout(session).attempt;
  if (saved == null) return null;
  if (typeof saved.idempotencyKey !== "string" || !saved.idempotencyKey
      || !Array.isArray(saved.payload) || !saved.payload.length) {
    throw new Error("Không thể đọc mã gửi đơn đã lưu. Vui lòng nhờ nhân viên kiểm tra đơn.");
  }
  return saved;
}

export function finishOrderAttempt(session, attempt, cart, orders) {
  if (readOrderAttempt(session)?.idempotencyKey !== attempt.idempotencyKey) {
    throw new Error("Lần gửi đơn đã thay đổi. Vui lòng tải lại trang.");
  }
  // The cart, placed orders and removal of the active attempt commit together.
  writeCheckout(session, { cart, orders, attempt: null });
}

export function getOrCreateAttempt(session, operation, payload = null) {
  const key = scopedKey(`${ATTEMPT_STORAGE_PREFIX}:${operation}`, session);
  if (!key) throw new Error("Chưa có phiên khách hàng hợp lệ.");

  const saved = readJson(key, null);
  if (saved?.idempotencyKey) {
    return saved.idempotencyKey;
  }

  const idempotencyKey = createStorageId();
  writeJson(key, { idempotencyKey, payload });
  return idempotencyKey;
}

const memoryFallback = new Map();

function readJson(key, fallback) {
  if (!key) return fallback;
  if (memoryFallback.has(key)) return memoryFallback.get(key) ?? fallback;
  try {
    const value = sessionStorage.getItem(key);
    if (value) return JSON.parse(value);
  } catch {
    // Fall back to in-memory store
  }
  return memoryFallback.has(key) ? memoryFallback.get(key) : fallback;
}

function writeJson(key, value) {
  if (!key) return;
  memoryFallback.set(key, value);
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable in privacy mode or fail on quota;
    // in-memory fallback guarantees attempt idempotency persists across retries in the current session.
  }
}

export function clearAttempt(session, operation) {
  const key = scopedKey(`${ATTEMPT_STORAGE_PREFIX}:${operation}`, session);
  if (key) {
    memoryFallback.set(key, null);
    try {
      sessionStorage.removeItem(key);
    } catch {
      // ignore
    }
  }
}
