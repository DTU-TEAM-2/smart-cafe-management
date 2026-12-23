import { isLosslessNumber, LosslessNumber, parse as parseLossless, stringify as stringifyLossless } from "lossless-json";
import { STAFF_PAGE_SIZE } from "./staffValidation.js";

const ROOT = "/api/v1/staff";
const POSITIVE_ID_FIELDS = new Set(["id", "avatarMediaId", "mediaId"]);

function exactDecimalString(raw, { allowZero = false } = {}) {
  const pattern = allowZero ? /^(0|[1-9]\d{0,18})$/ : /^[1-9]\d{0,18}$/;
  if (typeof raw !== "string" || !pattern.test(raw)) return null;
  if (raw.length === 19 && raw > "9223372036854775807") return null;
  return raw;
}

function parseStaffJson(text) {
  if (!text || !text.trim()) {
    throw new Error("Phản hồi từ máy chủ trống hoặc không hợp lệ.");
  }
  return parseLossless(text, (key, value) => {
    if (!isLosslessNumber(value)) {
      if (POSITIVE_ID_FIELDS.has(key) && value != null) {
        if (typeof value !== "string") {
          throw new Error("Định danh nhân viên hoặc ảnh không hợp lệ từ máy chủ.");
        }
        const parsed = exactDecimalString(value, { allowZero: false });
        if (parsed === null) throw new Error("Định danh nhân viên hoặc ảnh không hợp lệ từ máy chủ.");
        return parsed;
      }
      if (typeof value === "string") {
        if (key === "version") {
          const parsed = exactDecimalString(value, { allowZero: true });
          if (parsed === null) throw new Error("Phiên bản dữ liệu nhân viên không hợp lệ.");
          return parsed;
        }
        if (key === "salary") {
          if (!/^\d{1,18}$/.test(value)) throw new Error("Giá trị lương từ máy chủ không hợp lệ.");
          return value;
        }
      }
      return value;
    }

    if (POSITIVE_ID_FIELDS.has(key)) {
      const parsed = exactDecimalString(value.value, { allowZero: false });
      if (parsed === null) throw new Error("Định danh nhân viên hoặc ảnh không hợp lệ từ máy chủ.");
      return parsed;
    }
    if (key === "version") {
      const parsed = exactDecimalString(value.value, { allowZero: true });
      if (parsed === null) throw new Error("Phiên bản dữ liệu nhân viên không hợp lệ.");
      return parsed;
    }
    if (key === "salary") {
      if (!/^\d{1,18}$/.test(value.value)) throw new Error("Giá trị lương từ máy chủ không hợp lệ.");
      return value.value;
    }
    const numeric = Number(value.value);
    if (!Number.isFinite(numeric)) throw new Error("Phản hồi số từ máy chủ vượt giới hạn hợp lệ.");
    return numeric;
  });
}

function isSafeAvatarUrl(url) {
  if (url == null) return true;
  return typeof url === "string" && (/^https:\/\//i.test(url) || /^\/(?!\/)/.test(url)) && !/[\\\r\n]/.test(url);
}

function validateStaffRecord(record) {
  return (
    record != null &&
    typeof record === "object" &&
    !Array.isArray(record) &&
    exactDecimalString(record.id, { allowZero: false }) !== null &&
    typeof record.username === "string" &&
    typeof record.fullName === "string" &&
    typeof record.email === "string" &&
    (record.phone === null || typeof record.phone === "string") &&
    ["ADMIN", "STAFF"].includes(record.role) &&
    record.status === "ACTIVE" &&
    (record.salary == null || (typeof record.salary === "string" && /^\d{1,18}$/.test(record.salary))) &&
    (record.avatarMediaId == null || exactDecimalString(record.avatarMediaId, { allowZero: false }) !== null) &&
    [record.address, record.gender, record.birthday].every(field => field == null || typeof field === "string") &&
    isSafeAvatarUrl(record.avatarUrl)
  );
}

function isValidStaffPage(data, requestedPage, requestedSize) {
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    !Array.isArray(data.content) ||
    !Number.isSafeInteger(data.page) ||
    !Number.isSafeInteger(data.size) ||
    !Number.isSafeInteger(data.totalElements) ||
    !Number.isSafeInteger(data.totalPages)
  ) {
    return false;
  }
  if (
    data.page !== requestedPage ||
    data.size !== requestedSize ||
    data.totalElements < 0 ||
    data.totalPages < 0
  ) {
    return false;
  }
  if (data.totalPages !== Math.ceil(data.totalElements / requestedSize)) {
    return false;
  }

  if (data.totalElements === 0 || requestedPage >= data.totalPages) {
    if (data.content.length !== 0) return false;
  } else if (data.content.length > requestedSize || data.content.length > data.totalElements) {
    return false;
  }

  const seenIds = new Set();
  for (const record of data.content) {
    if (!validateStaffRecord(record) || seenIds.has(record.id)) {
      return false;
    }
    seenIds.add(record.id);
  }
  return true;
}

function readAuthHeader(authorization) {
  if (typeof authorization === "string") return authorization;
  return authorization?.header ?? "";
}

function notifyAuthStatus(authorization, status) {
  if (!authorization || typeof authorization !== "object") return;
  if (status === 401) authorization.onUnauthorized?.();
  if (status === 403) authorization.onForbidden?.();
}

function sameSalaryValue(actualSalary, expectedSalary) {
  if (actualSalary == null || expectedSalary == null) return false;
  const actualText = String(actualSalary).trim();
  const expectedText = String(expectedSalary).trim();
  if (!/^\d{1,18}$/.test(actualText) || !/^\d{1,18}$/.test(expectedText)) return false;
  return BigInt(actualText) === BigInt(expectedText);
}

function normalizeStaffMutationPayload(value, avatarMediaId, editing, safeVersion) {
  return {
    ...(editing ? {} : { username: String(value.username ?? "").trim() }),
    fullName: String(value.fullName ?? "").trim(),
    email: String(value.email ?? "").trim(),
    phone: String(value.phone ?? "").trim(),
    address: String(value.address ?? "").trim(),
    gender: value.gender ?? null,
    birthday: value.birthday ?? null,
    role: value.role,
    salary: String(value.salary ?? "").trim(),
    avatarMediaId: avatarMediaId ?? null,
    ...(editing ? { version: safeVersion } : {}),
  };
}

function matchesSavedStaff(actual, pending) {
  if (!pending || !pending.payload || !validateStaffRecord(actual)) return false;
  if (exactDecimalString(actual.version, { allowZero: true }) === null) return false;

  const { editing, id, version, expectedUsername, payload } = pending;
  if (editing) {
    if (actual.id !== String(id)) return false;
    if (expectedUsername != null && actual.username !== expectedUsername) return false;
    const prevVersion = exactDecimalString(String(version), { allowZero: true });
    if (prevVersion === null || BigInt(actual.version) !== BigInt(prevVersion) + 1n) return false;
  } else {
    if (actual.username !== payload.username) return false;
    if (BigInt(actual.version) !== 0n) return false;
  }

  return (
    actual.status === "ACTIVE" &&
    actual.fullName === payload.fullName &&
    actual.email === payload.email &&
    actual.phone === payload.phone &&
    (actual.address ?? null) === (payload.address ?? null) &&
    (actual.gender ?? null) === (payload.gender ?? null) &&
    (actual.birthday ?? null) === (payload.birthday ?? null) &&
    actual.role === payload.role &&
    sameSalaryValue(actual.salary, payload.salary) &&
    (actual.avatarMediaId ?? null) === (payload.avatarMediaId ?? null)
  );
}

function fallbackErrorMessage(status, operation) {
  if (status === 401) return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
  if (status === 403) return "Bạn không có quyền quản lý nhân viên (yêu cầu vai trò Quản trị viên).";
  if (status === 404) return "Nhân viên không tồn tại hoặc đã ngừng hoạt động.";
  if (status === 413) return "Ảnh đại diện vượt quá giới hạn tối đa 5 MB.";
  if (status === 502) return "Không thể kết nối đến máy chủ Cloudinary. Vui lòng thử lại sau.";
  if (status === 503) {
    return operation === "avatar"
      ? "Dịch vụ upload ảnh Cloudinary chưa được cấu hình trên máy chủ."
      : "Dịch vụ nhân sự tạm thời chưa khả dụng (HTTP 503).";
  }
  if (status === 409) {
    if (operation === "create") return "Tên tài khoản hoặc email đã tồn tại trong hệ thống.";
    if (operation === "update") return "Hồ sơ nhân viên đã thay đổi bởi người khác hoặc email đã được sử dụng. Vui lòng tải lại dữ liệu mới nhất.";
    if (operation === "delete") return "Không thể tự xóa tài khoản đang đăng nhập.";
    return "Xung đột dữ liệu trên máy chủ. Vui lòng tải lại và kiểm tra.";
  }
  if (status === 400) {
    if (operation === "delete") return "Không được phép xóa tài khoản Quản trị viên.";
    if (operation === "avatar") return "Tệp ảnh không hợp lệ (chỉ hỗ trợ JPG/PNG, tối đa 5 MB và 20 triệu pixel).";
    return "Dữ liệu gửi lên không hợp lệ hoặc vi phạm giới hạn Quản trị viên (tối đa 2 Quản trị viên, không hạ quyền Quản trị viên).";
  }
  return "Không thể hoàn tất yêu cầu với máy chủ nhân sự. Vui lòng thử lại.";
}

async function requestStaff(
  path,
  authorization,
  {
    method = "GET",
    headers,
    body,
    signal,
    expectedStatus,
    operation = "read",
    timeoutMs = 15000,
    markUncertainOnTransport = method !== "GET",
  } = {},
) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;

  let response;
  try {
    response = await fetch(ROOT + path, {
      method,
      headers: {
        Accept: "application/json",
        Authorization: readAuthHeader(authorization),
        ...headers,
      },
      ...(body !== undefined ? { body } : {}),
      credentials: "same-origin",
      cache: "no-store",
      signal: requestSignal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    const netError = new Error("Không kết nối được tới máy chủ. Kiểm tra mạng rồi thử lại.");
    netError.uncertain = Boolean(markUncertainOnTransport);
    throw netError;
  }

  if (response.ok) {
    if (expectedStatus !== undefined && response.status !== expectedStatus) {
      throw Object.assign(new Error("Phản hồi từ API nhân sự không đúng định dạng kỳ vọng."), {
        uncertain: Boolean(markUncertainOnTransport),
      });
    }
    if (response.status === 204) return null;
    let rawText;
    try {
      rawText = await response.text();
    } catch {
      throw Object.assign(new Error("Không đọc được phản hồi từ máy chủ."), {
        uncertain: Boolean(markUncertainOnTransport),
      });
    }
    try {
      return parseStaffJson(rawText);
    } catch (parseError) {
      throw Object.assign(new Error(parseError.message || "Không đọc được phản hồi từ máy chủ."), {
        uncertain: Boolean(markUncertainOnTransport),
      });
    }
  }

  if (!signal?.aborted) {
    notifyAuthStatus(authorization, response.status);
  }

  const problem = await response.json().catch(() => ({}));
  const serverDetail = typeof problem?.detail === "string" && problem.detail.trim()
    ? problem.detail.trim()
    : typeof problem?.message === "string" && problem.message.trim()
      ? problem.message.trim()
      : "";

  const message = serverDetail || fallbackErrorMessage(response.status, operation);
  const error = new Error(message);
  error.status = response.status;
  error.code = problem?.code;
  error.fields = problem?.fieldErrors;
  error.uncertain =
    !signal?.aborted &&
    Boolean(markUncertainOnTransport) &&
    (response.status === 408 || response.status >= 500) &&
    operation !== "avatar";
  throw error;
}

export async function listStaff({ username = "", name = "", phone = "", keyword = "", role = "", page = 0, size = STAFF_PAGE_SIZE } = {}, authorization, signal) {
  const requestedPage = Math.max(0, Number.isSafeInteger(page) ? page : 0);
  const requestedSize = Number.isSafeInteger(size) && size > 0 ? Math.min(size, 100) : STAFF_PAGE_SIZE;
  const params = new URLSearchParams({
    page: String(requestedPage),
    size: String(requestedSize),
  });
  if (username.trim()) params.set("username", username.trim());
  if (name.trim()) params.set("name", name.trim());
  if (phone.trim()) params.set("phone", phone.trim());
  if (keyword.trim()) params.set("keyword", keyword.trim());
  if (role) params.set("role", role);

  const data = await requestStaff(`?${params}`, authorization, {
    signal,
    expectedStatus: 200,
    operation: "list",
    markUncertainOnTransport: false,
  });
  if (!isValidStaffPage(data, requestedPage, requestedSize)) {
    throw new Error("Dữ liệu danh sách nhân viên không hợp lệ.");
  }
  return data;
}

export async function getStaffDetail(id, authorization, signal) {
  const safeId = exactDecimalString(String(id), { allowZero: false });
  if (!safeId) throw new Error("Mã nhân viên không hợp lệ.");
  const detail = await requestStaff(`/${encodeURIComponent(safeId)}`, authorization, {
    signal,
    expectedStatus: 200,
    operation: "detail",
    markUncertainOnTransport: false,
  });
  if (
    !validateStaffRecord(detail) ||
    detail.id !== safeId ||
    exactDecimalString(detail.version, { allowZero: true }) === null
  ) {
    throw new Error("Dữ liệu chi tiết nhân viên không hợp lệ.");
  }
  return detail;
}

async function fetchStaffCsrf(authorization, signal) {
  const csrf = await requestStaff("/csrf", authorization, {
    signal,
    expectedStatus: 200,
    operation: "csrf",
    markUncertainOnTransport: false,
  });
  if (!csrf || typeof csrf.headerName !== "string" || !csrf.headerName || typeof csrf.token !== "string" || !csrf.token) {
    throw new Error("Không lấy được mã bảo mật CSRF từ máy chủ.");
  }
  return csrf;
}

async function mutateStaff(path, method, body, authorization, signal, expectedStatus, operation, timeoutMs = 15000) {
  const csrf = await fetchStaffCsrf(authorization, signal);
  const headers = { [csrf.headerName]: csrf.token };
  if (body !== undefined && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }
  try {
    return await requestStaff(path, authorization, {
      method,
      headers,
      body,
      signal,
      expectedStatus,
      operation,
      timeoutMs,
      markUncertainOnTransport: true,
    });
  } catch (error) {
    error.mutationAttempted = true;
    throw error;
  }
}

export async function uploadStaffAvatar(file, authorization, signal, uploadedImages) {
  const cached = uploadedImages?.get(file);
  if (cached && typeof cached === "object" && cached.uncertain) {
    throw Object.assign(
      new Error("Chưa xác nhận được kết quả tải ảnh trước đó. Ảnh có thể đã lưu trên Cloudinary; hãy chọn 'Tiếp tục không dùng ảnh mới' hoặc hủy biểu mẫu."),
      { uncertain: true, pendingUpload: true },
    );
  }
  if (cached && typeof cached === "object" && cached.mediaId) {
    return cached;
  }

  const formData = new FormData();
  formData.append("file", file);

  try {
    const uploaded = await mutateStaff("/avatar", "POST", formData, authorization, signal, 200, "avatar", 30000);
    const mediaId = exactDecimalString(uploaded?.mediaId, { allowZero: false });
    if (!mediaId || !isSafeAvatarUrl(uploaded?.secureUrl) || !uploaded?.secureUrl) {
      throw Object.assign(
        new Error("Phản hồi upload ảnh từ máy chủ không hợp lệ."),
        { uncertain: true, pendingUpload: true },
      );
    }
    const result = { mediaId, secureUrl: uploaded.secureUrl };
    uploadedImages?.set(file, result);
    return result;
  } catch (error) {
    const definiteFailure = [400, 401, 403, 413, 502, 503].includes(error.status);
    if (signal?.aborted || definiteFailure || (!error.mutationAttempted && !error.pendingUpload)) {
      throw error;
    }
    uploadedImages?.set(file, { uncertain: true });
    throw Object.assign(
      new Error("Chưa xác nhận được kết quả tải ảnh lên Cloudinary. Hãy tiếp tục không dùng ảnh mới hoặc hủy để kiểm tra lại."),
      { uncertain: true, pendingUpload: true },
    );
  }
}

export function serializeStaffPayload(data, { editing = false } = {}) {
  const payload = {
    ...(editing ? {} : { username: data.username }),
    fullName: data.fullName,
    email: data.email,
    phone: data.phone,
    address: data.address,
    gender: data.gender ?? null,
    birthday: data.birthday ?? null,
    role: data.role,
    salary: new LosslessNumber(String(data.salary)),
    avatarMediaId: data.avatarMediaId ?? null,
    ...(editing ? { version: String(data.version) } : {}),
  };
  return stringifyLossless(payload);
}

export async function saveStaff(
  value,
  { editing = false, id = null, version = null, expectedUsername = null } = {},
  authorization,
  signal,
  uploadedImages,
) {
  const safeId = editing ? exactDecimalString(String(id), { allowZero: false }) : null;
  if (editing && !safeId) throw new Error("Mã nhân viên không hợp lệ.");
  const safeVersion = editing ? exactDecimalString(String(version), { allowZero: true }) : null;
  if (editing && safeVersion === null) throw new Error("Phiên bản dữ liệu nhân viên không hợp lệ.");

  let avatarMediaId = value.avatarMediaId ?? null;
  if (value.avatarFile) {
    const uploaded = await uploadStaffAvatar(value.avatarFile, authorization, signal, uploadedImages);
    avatarMediaId = uploaded.mediaId;
  }

  const expectedPayload = normalizeStaffMutationPayload(value, avatarMediaId, editing, safeVersion);
  const pending = {
    editing,
    id: safeId,
    version: safeVersion,
    expectedUsername: editing ? (expectedUsername ?? value.username ?? null) : expectedPayload.username,
    payload: expectedPayload,
  };
  const body = serializeStaffPayload(expectedPayload, { editing });
  const path = editing ? `/${encodeURIComponent(safeId)}` : "";

  try {
    const saved = await mutateStaff(
      path,
      editing ? "PUT" : "POST",
      body,
      authorization,
      signal,
      editing ? 200 : 201,
      editing ? "update" : "create",
    );
    if (!matchesSavedStaff(saved, pending)) {
      throw Object.assign(new Error("Phản hồi lưu nhân viên từ máy chủ không khớp dữ liệu đã gửi."), {
        uncertain: true,
      });
    }
    return saved;
  } catch (error) {
    if (!error.uncertain) throw error;
    error.pendingSave = pending;
    error.message =
      "Chưa xác nhận được kết quả lưu nhân viên trên máy chủ. Hãy bấm 'Kiểm tra kết quả lưu' trước khi thao tác tiếp; không gửi lại biểu mẫu.";
    throw error;
  }
}

export async function reconcileStaffSave(pending, authorization, signal) {
  if (!pending || !pending.payload) {
    throw new Error("Không có dữ liệu chờ đối soát để kiểm tra.");
  }

  if (pending.editing) {
    const detail = await getStaffDetail(pending.id, authorization, signal);
    if (!matchesSavedStaff(detail, pending)) {
      if (BigInt(detail.version) === BigInt(pending.version)) {
        throw Object.assign(
          new Error(
            "Máy chủ vẫn đang giữ phiên bản cũ — thay đổi trước đó chưa được ghi nhận. Hãy hủy biểu mẫu và tải lại trước khi chỉnh sửa.",
          ),
          { code: "RECONCILE_NOT_COMMITTED" },
        );
      }
      throw Object.assign(
        new Error(
          "Dữ liệu trên máy chủ khác bản vừa gửi hoặc đã thay đổi bởi thao tác khác. Không tự xác nhận thành công; hãy hủy biểu mẫu và tải lại danh sách để kiểm tra.",
        ),
        { code: "RECONCILE_MISMATCH" },
      );
    }
    return detail;
  }

  const targetUsername = String(pending.payload.username ?? "").trim();
  let match = null;
  let page = 0;
  const maxPagesToScan = 50;
  while (page < maxPagesToScan) {
    const result = await listStaff({ username: targetUsername, page, size: 100 }, authorization, signal);
    const found = result.content.find(row => row.username.toLowerCase() === targetUsername.toLowerCase());
    if (found) {
      match = found;
      break;
    }
    if (page + 1 >= result.totalPages || result.content.length === 0) break;
    page += 1;
  }

  if (!match) {
    throw Object.assign(
      new Error(
        `Chưa tìm thấy nhân viên @${targetUsername} trên máy chủ. Kết quả tạo mới vẫn chưa xác định; không gửi lại biểu mẫu.`,
      ),
      { status: 404, code: "RECONCILE_NOT_FOUND" },
    );
  }

  const detail = await getStaffDetail(match.id, authorization, signal);
  if (!matchesSavedStaff(detail, pending)) {
    throw Object.assign(
      new Error(
        `Tài khoản @${targetUsername} trên máy chủ không khớp dữ liệu hoặc phiên bản vừa gửi. Không tự xác nhận thành công; hãy hủy biểu mẫu để đối chiếu danh sách.`,
      ),
      { code: "RECONCILE_MISMATCH" },
    );
  }
  return detail;
}

export async function deleteStaff(id, authorization, signal) {
  const safeId = exactDecimalString(String(id), { allowZero: false });
  if (!safeId) throw new Error("Mã nhân viên không hợp lệ.");
  return mutateStaff(`/${encodeURIComponent(safeId)}`, "DELETE", undefined, authorization, signal, 204, "delete");
}
