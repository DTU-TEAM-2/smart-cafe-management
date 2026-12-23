import { isLosslessNumber, LosslessNumber, parse, stringify } from "lossless-json";

const maxLong = "9223372036854775807";
const invalid = () => new Error("Phản hồi không đúng hợp đồng quản lý bàn. Vui lòng tải lại.");
const object = value => value && typeof value === "object" && !Array.isArray(value);
const canonicalLong = value => typeof value === "string" && /^(0|[1-9]\d{0,18})$/.test(value)
  && (value.length < 19 || value <= maxLong);
const tableId = value => canonicalLong(value) && value !== "0";
const stateStatus = state => typeof state !== "string" ? null : state.toLocaleLowerCase("vi") === "tốt" ? "ACTIVE"
  : state.toLocaleLowerCase("vi") === "lỗi" ? "OUT_OF_SERVICE" : null;

function read(text) {
  return parse(text, (key, value) => !isLosslessNumber(value) ? value
    : key === "version" ? value.value : Number(value.value));
}

function record(value) {
  if (!object(value) || !tableId(value.id) || !canonicalLong(value.version)
    || typeof value.code !== "string" || !/^[\x21-\x7e]{1,32}$/.test(value.code)
    || typeof value.name !== "string" || !value.name.trim() || value.name.length > 50
    || !["Tốt", "Lỗi"].includes(value.state) || value.status !== stateStatus(value.state)
    || typeof value.empty !== "boolean") throw invalid();
  return value;
}

function page(value, path) {
  const params = new URLSearchParams(path.split("?")[1]);
  const requestedPage = Number(params.get("page") ?? 0);
  const size = Number(params.get("size") ?? 10);
  if (!object(value) || !Array.isArray(value.items) || value.page !== requestedPage || value.size !== size
    || !Number.isSafeInteger(value.page) || value.page < 0 || !Number.isSafeInteger(value.size) || value.size < 1 || value.size > 100
    || !Number.isSafeInteger(value.total) || value.total < 0
    || value.items.length !== Math.min(size, Math.max(0, value.total - requestedPage * size))) throw invalid();
  value.items.forEach(record);
  if (new Set(value.items.map(item => item.id)).size !== value.items.length
    || new Set(value.items.map(item => item.code.toUpperCase())).size !== value.items.length) throw invalid();
  return value;
}

export function tableWriteBody(command) {
  if (command.expectedVersion === undefined) return JSON.stringify(command);
  if (!canonicalLong(command.expectedVersion)) throw invalid();
  return stringify({ ...command, expectedVersion: new LosslessNumber(command.expectedVersion) });
}

export async function tableRequest(authorization, path = "", options = {}) {
  const { expectedTable, ...request } = options;
  const method = request.method ?? "GET";
  const expectedStatus = { GET: 200, POST: 201, PATCH: 200, DELETE: 204 }[method];
  if (!expectedStatus) throw invalid();
  const response = await fetch(`/api/v1/admin/tables${path}`, {
    ...request, credentials: "omit", cache: "no-store",
    signal: AbortSignal.any([...(request.signal ? [request.signal] : []), AbortSignal.timeout(12000)]),
    headers: { Authorization: authorization, "Content-Type": "application/json" },
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    throw Object.assign(new Error(problem?.detail || `Không thể xử lý yêu cầu (${response.status}).`), { status: response.status });
  }
  if (response.status !== expectedStatus) throw invalid();
  if (method === "DELETE") return null;
  const value = read(await response.text());
  if (method === "GET") {
    if (!path.startsWith("/")) return page(value, path);
    record(value);
    if (value.id !== path.slice(1)) throw invalid();
    return value;
  }
  record(value);
  const command = JSON.parse(request.body);
  if (value.status !== stateStatus(command.state) || !value.empty) throw invalid();
  if (method === "POST") {
    const code = command.code.trim().toUpperCase();
    if (value.code !== code || value.name !== `Bàn ${code}` || value.version !== "0") throw invalid();
  } else if (!expectedTable || value.id !== expectedTable.id || value.code !== expectedTable.code
    || value.name !== expectedTable.name || !canonicalLong(expectedTable.version)
    || BigInt(value.version) !== BigInt(expectedTable.version) + 1n) throw invalid();
  return value;
}

export async function listTables(authorization, signal) {
  const size = 100;
  const readPage = index => tableRequest(authorization, `?page=${index}&size=${size}`, { signal });
  const first = await readPage(0);
  if (first.total <= size) return first;

  const items = [...first.items];
  for (let index = 1; index < Math.ceil(first.total / size); index++) {
    const next = await readPage(index);
    if (next.total !== first.total) throw invalid();
    items.push(...next.items);
  }
  if (items.length !== first.total || new Set(items.map(table => table.id)).size !== items.length
      || new Set(items.map(table => table.code.toUpperCase())).size !== items.length) throw invalid();
  return { ...first, items };
}
