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

export function guestInvitationUrl({ qrPublicId, joinProof }, current = window.location.href) {
  const url = new URL(current);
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

export async function joinGuestSession({ qrPublicId, joinProof }, signal) {
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(15000)]);
  const csrf = await fetchCsrfToken("/api/v1/customer/csrf", requestSignal);
  if (!csrf || typeof csrf.headerName !== "string" || !csrf.headerName
    || typeof csrf.token !== "string" || !csrf.token) {
    throw new Error("Không thể xác minh yêu cầu. Vui lòng thử lại.");
  }
  const data = await responseBody(fetch("/api/v1/customer/tables/qr/" + encodeURIComponent(qrPublicId) + "/join", {
    method: "POST", credentials: "same-origin", cache: "no-store", signal: requestSignal,
    headers: { Accept: "application/json", "Content-Type": "application/json", [csrf.headerName]: csrf.token },
    body: JSON.stringify({ joinProof }),
  }));
  if (!identifier(data?.sessionId) || typeof data.token !== "string" || !/^[A-Za-z0-9_-]{43,256}$/.test(data.token)
    || !tableLabel(data.tableNumber) || !tableLabel(data.tableName) || !expiry(data.expiresAt)) throw invalid();
  return data;
}
