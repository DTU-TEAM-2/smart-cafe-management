import { fetchCsrfToken } from "./customerApi.js";

export const customerJoinHash = "#join-table";
const qrId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const proofFormat = /^[1-9]\d{0,11}\.[1-9]\d{0,18}\.[A-Za-z0-9_-]{43}$/;
const identifier = value => typeof value === "string" && /^[1-9]\d{0,18}$/.test(value)
  && (value.length < 19 || value <= "9223372036854775807");
const expiry = value => typeof value === "string" && Number.isFinite(Date.parse(value));
const tableLabel = value => typeof value === "string" && !!value.trim() && value.length <= 50;
const invalid = () => new Error("Phản hồi phiên phục vụ chưa hợp lệ. Vui lòng thử lại.");

export function isCustomerJoinRoute(hash) {
  return hash === customerJoinHash || hash.startsWith(customerJoinHash + "?");
}

export function parseGuestInvitation(hash) {
  if (!hash.startsWith(customerJoinHash + "?") || hash.length > 640) return null;
  const query = new URLSearchParams(hash.slice(customerJoinHash.length + 1));
  const qrPublicId = query.get("qr");
  const joinProof = query.get("proof");
  if (query.size !== 2 || !qrId.test(qrPublicId ?? "") || !proofFormat.test(joinProof ?? "")) return null;
  return { qrPublicId, joinProof };
}

export function guestInvitationBase(current = window.location.href, publicOrigin = import.meta.env?.VITE_GUEST_PUBLIC_ORIGIN) {
  const url = new URL(current);
  if (!publicOrigin?.trim()) return url;
  let configured;
  try {
    configured = new URL(publicOrigin.trim());
  } catch {
    throw invalidGuestOrigin();
  }
  if (!configured || !["http:", "https:"].includes(configured.protocol) || configured.username || configured.password ||
      configured.pathname !== "/" || configured.search || configured.hash || !canShareGuestInvitation(configured)) {
    throw invalidGuestOrigin();
  }
  return new URL(url.pathname, configured.origin);
}

function invalidGuestOrigin() {
  return new Error("Địa chỉ web dành cho khách chưa hợp lệ. Hãy đặt VITE_GUEST_PUBLIC_ORIGIN thành địa chỉ truy cập được từ điện thoại.");
}

export function canShareGuestInvitation(url) {
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  return host !== "localhost" && !host.endsWith(".localhost") && !/^127(?:\.\d{1,3}){3}$/.test(host) &&
    host !== "0.0.0.0" && host !== "[::]" && host !== "[::1]" && !host.startsWith("[::ffff:7f");
}

export function guestInvitationUrl({ qrPublicId, joinProof }, base = guestInvitationBase()) {
  const url = new URL(base);
  url.search = "";
  url.hash = customerJoinHash + "?" + new URLSearchParams({ qr: qrPublicId, proof: joinProof });
  return url.href;
}

async function responseBody(request) {
  const response = await request;
  if (!response.ok) throw Object.assign(new Error("Không xử lý được yêu cầu phiên phục vụ."), { status: response.status });
  if (response.status !== 200) throw invalid();
  return response.json().catch(() => { throw invalid(); });
}

export async function resolveGuestTable(qrPublicId, signal) {
  if (typeof qrPublicId !== "string" || !qrId.test(qrPublicId)) throw invalid();
  const data = await responseBody(fetch("/api/v1/customer/tables/qr/" + encodeURIComponent(qrPublicId), {
    method: "GET", credentials: "omit", cache: "no-store", headers: { Accept: "application/json" },
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  }));
  if (!identifier(data?.tableId) || typeof data.tableCode !== "string" || !/^[\x21-\x7e]{1,32}$/.test(data.tableCode)
    || !tableLabel(data.tableName)) throw invalid();
  return { code: data.tableCode, name: data.tableName };
}

export async function openGuestSession(authorization, table, signal) {
  if (!identifier(table.id)) throw invalid();
  const data = await responseBody(fetch("/api/v1/admin/tables/" + table.id + "/guest-session", {
    method: "POST", headers: { Authorization: authorization, Accept: "application/json" }, credentials: "omit",
    cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  }));
  if (data?.tableId !== table.id || !identifier(data.sessionId) || data.tableCode !== table.code
    || data.tableName !== table.name || typeof data.qrPublicId !== "string" || !qrId.test(data.qrPublicId)
    || typeof data.joinProof !== "string" || !proofFormat.test(data.joinProof)
    || !expiry(data.joinExpiresAt)) throw invalid();
  return data;
}

export function createGuestJoinAttemptId() {
  // getRandomValues is also available on local-network HTTP origins; do not use
  // predictable values as the replay key or persist it in URL/storage.
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

export async function joinGuestSession({ qrPublicId, joinProof }, attemptId, signal) {
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(15000)]);
  const csrf = await fetchCsrfToken("/api/v1/customer/csrf", requestSignal);
  if (!csrf || typeof csrf.headerName !== "string" || !csrf.headerName
    || typeof csrf.token !== "string" || !csrf.token) {
    throw new Error("Không thể xác minh yêu cầu. Vui lòng thử lại.");
  }
  const data = await responseBody(fetch("/api/v1/customer/tables/qr/" + encodeURIComponent(qrPublicId) + "/join", {
    method: "POST", credentials: "same-origin", cache: "no-store", signal: requestSignal,
    headers: { Accept: "application/json", "Content-Type": "application/json", [csrf.headerName]: csrf.token },
    body: JSON.stringify({ joinProof, attemptId }),
  }));
  if (!identifier(data?.sessionId) || typeof data.token !== "string" || !/^[A-Za-z0-9_-]{43,256}$/.test(data.token)
    || !tableLabel(data.tableNumber) || !tableLabel(data.tableName) || !expiry(data.expiresAt)) throw invalid();
  return data;
}
