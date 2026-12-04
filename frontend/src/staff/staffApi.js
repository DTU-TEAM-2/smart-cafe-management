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
  if (!text) return null;
  return parseLossless(text, (key, value) => {
    if (!isLosslessNumber(value)) {
      if (typeof value === "string") {
        if (POSITIVE_ID_FIELDS.has(key)) {
          const parsed = exactDecimalString(value, { allowZero: false });
          if (parsed === null) throw new Error("Định danh nhân viên hoặc ảnh không hợp lệ từ máy chủ.");
          return parsed;
        }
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
    typeof record.phone === "string" &&
    ["ADMIN", "STAFF"].includes(record.role) &&
    ["ACTIVE", "INACTIVE"].includes(record.status) &&
    (record.salary == null || (typeof record.salary === "string" && /^\d{1,18}$/.test(record.salary))) &&
    [record.address, record.gender, record.birthday].every(field => field == null || typeof field === "string") &&
    isSafeAvatarUrl(record.avatarUrl)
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
    if (operation === "create") return "Username hoặc email đã tồn tại trong hệ thống.";
    if (operation === "update") return "Hồ sơ nhân viên đã thay đổi bởi người khác hoặc email đã được sử dụng. Vui lòng tải lại dữ liệu mới nhất.";
    if (operation === "delete") return "Không thể tự xóa tài khoản đang đăng nhập.";
    return "Xung đột dữ liệu trên máy chủ. Vui lòng tải lại và kiểm tra.";
  }
  if (status === 400) {
    if (operation === "delete") return "Không được phép xóa tài khoản Quản trị viên (ADMIN).";
    if (operation === "avatar") return "Tệp ảnh không hợp lệ (chỉ hỗ trợ JPG/PNG, tối đa 5 MB và 20 triệu pixel).";
    return "Dữ liệu gửi lên không hợp lệ hoặc vi phạm giới hạn Quản trị viên (tối đa 2 ADMIN, không hạ quyền ADMIN).";
  }
  return "Không thể hoàn tất yêu cầu với máy chủ nhân sự. Vui lòng thử lại.";
}

async function requestStaff(path, authorization, { method = "GET", headers, body, signal, expectedStatus, operation = "read", timeoutMs = 15000 } = {}) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;

  let response;
  try {
    response = await fetch(ROOT + path, {
      method,
      headers: {
        Accept: "application/json",
        Authorization: authorization.header ?? authorization,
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
    netError.uncertain = method !== "GET";
    throw netError;
  }

  if (response.ok) {
    if (expectedStatus !== undefined && response.status !== expectedStatus) {
      throw Object.assign(new Error("Phản hồi từ API nhân sự không đúng định dạng kỳ vọng."), {
        uncertain: method !== "GET",
      });
    }
    if (response.status === 204) return null;
    const rawText = await response.text();
    try {
      return parseStaffJson(rawText);
    } catch (parseError) {
      throw Object.assign(new Error(parseError.message || "Không đọc được phản hồi từ máy chủ."), {
        uncertain: method !== "GET",
      });
    }
  }

  if (response.status === 401 && !signal?.aborted) {
    authorization.onUnauthorized?.();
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
  error.uncertain = !signal?.aborted && response.status >= 500 && operation !== "avatar";
  throw error;
}

export async function listStaff({ username = "", name = "", phone = "", keyword = "", page = 0, size = STAFF_PAGE_SIZE } = {}, authorization, signal) {
  const params = new URLSearchParams({
    page: String(Math.max(0, page)),
    size: String(size || STAFF_PAGE_SIZE),
  });
  if (username.trim()) params.set("username", username.trim());
  if (name.trim()) params.set("name", name.trim());
  if (phone.trim()) params.set("phone", phone.trim());
  if (keyword.trim()) params.set("keyword", keyword.trim());

  const data = await requestStaff(`?${params}`, authorization, { signal, expectedStatus: 200, operation: "list" });
  if (
    !data ||
    !Array.isArray(data.content) ||
    !Number.isSafeInteger(data.page) ||
    !Number.isSafeInteger(data.size) ||
    !Number.isSafeInteger(data.totalElements) ||
    !Number.isSafeInteger(data.totalPages) ||
    !data.content.every(validateStaffRecord)
  ) {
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
  });
  if (!validateStaffRecord(detail) || exactDecimalString(detail.version, { allowZero: true }) === null) {
    throw new Error("Dữ liệu chi tiết nhân viên không hợp lệ.");
  }
  return detail;
}

async function fetchStaffCsrf(authorization, signal) {
  const csrf = await requestStaff("/csrf", authorization, {
    signal,
    expectedStatus: 200,
    operation: "csrf",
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

export async function saveStaff(value, { editing = false, id = null, version = null } = {}, authorization, signal, uploadedImages) {
  let avatarMediaId = value.avatarMediaId ?? null;
  if (value.avatarFile) {
    const uploaded = await uploadStaffAvatar(value.avatarFile, authorization, signal, uploadedImages);
    avatarMediaId = uploaded.mediaId;
  }

  const body = serializeStaffPayload({ ...value, avatarMediaId, version }, { editing });
  const path = editing ? `/${encodeURIComponent(exactDecimalString(String(id), { allowZero: false }))}` : "";
  const saved = await mutateStaff(
    path,
    editing ? "PUT" : "POST",
    body,
    authorization,
    signal,
    editing ? 200 : 201,
    editing ? "update" : "create",
  );
  if (!validateStaffRecord(saved)) {
    throw Object.assign(new Error("Phản hồi lưu nhân viên không hợp lệ."), { uncertain: true });
  }
  return saved;
}

export async function deleteStaff(id, authorization, signal) {
  const safeId = exactDecimalString(String(id), { allowZero: false });
  if (!safeId) throw new Error("Mã nhân viên không hợp lệ.");
  return mutateStaff(`/${encodeURIComponent(safeId)}`, "DELETE", undefined, authorization, signal, 204, "delete");
}
