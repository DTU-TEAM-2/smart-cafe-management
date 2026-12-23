export const STAFF_PAGE_SIZE = 10;
export const MAX_SALARY = 999999999999999999n;
export const SALARY_STEP = 100000n;
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
export const MAX_AVATAR_PIXELS = 20_000_000;

const USERNAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]{6,63}$/;
const EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const PHONE_PATTERN = /^(?:\+84|0)(?:3|5|7|8|9)\d{8}$/;
const integerFormatter = new Intl.NumberFormat("vi-VN");

export const ROLE_LABELS = {
  ADMIN: "Quản trị viên",
  STAFF: "Nhân viên",
};

export const GENDER_LABELS = {
  MALE: "Nam",
  FEMALE: "Nữ",
};

export const STATUS_LABELS = {
  ACTIVE: "Hoạt động",
  INACTIVE: "Ngừng hoạt động",
};

export function formatSalary(value) {
  if (value == null || value === "") return "—";
  const text = String(value).trim();
  if (!/^\d+$/.test(text)) return String(value);
  return `${integerFormatter.format(BigInt(text))} VNĐ`;
}

export function formatBirthday(value) {
  if (!value) return "—";
  const text = String(value).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return text;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function getTodayIsoDate(now = new Date()) {
  const year = String(now.getFullYear()).padStart(4, "0");
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isValidIsoDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

export function validateUsername(value) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return "Tên tài khoản không được để trống.";
  const lower = trimmed.toLowerCase();
  if (lower === "admin" || lower === "root") return "Tên tài khoản không được là admin hoặc root.";
  if (trimmed.length <= 6) return "Tên tài khoản phải dài hơn 6 ký tự (tối thiểu 7 ký tự).";
  if (trimmed.length > 64) return "Tên tài khoản không được vượt quá 64 ký tự.";
  if (/^\d/.test(trimmed)) return "Tên tài khoản không được bắt đầu bằng chữ số.";
  if (!USERNAME_PATTERN.test(trimmed)) {
    return "Tên tài khoản chỉ gồm chữ cái Latin, chữ số hoặc gạch dưới (_).";
  }
  return "";
}

export function validatePhone(value) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return "Số điện thoại không được để trống.";
  if (trimmed.length > 20) return "Số điện thoại không được vượt quá 20 ký tự.";
  if (!PHONE_PATTERN.test(trimmed)) {
    return "Số điện thoại không hợp lệ (nhập 10 số bắt đầu 03, 05, 07, 08, 09 hoặc +84, VD: 0901234567).";
  }
  return "";
}

export function validateSalary(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "Lương không được để trống.";
  if (/^-\d+$/.test(raw) || /^0+$/.test(raw)) {
    return "Lương phải lớn hơn 0.";
  }
  if (!/^\d+$/.test(raw)) {
    return "Lương phải là số nguyên dương (VNĐ), không chứa chữ hoặc dấu phân cách.";
  }
  const amount = BigInt(raw);
  if (amount <= 0n) return "Lương phải lớn hơn 0.";
  if (amount > MAX_SALARY) {
    return "Mức lương không được vượt quá 18 chữ số (tối đa 999.999.999.999.999.999 VNĐ).";
  }
  if (amount % SALARY_STEP !== 0n) {
    return "Lương phải là bội số của 100.000 VNĐ.";
  }
  return "";
}

export function validateStaffForm(form, { editing = false, currentRole = null, today = getTodayIsoDate() } = {}) {
  const errors = {};

  const username = String(form.username ?? "").trim();
  if (!editing) {
    const usernameError = validateUsername(username);
    if (usernameError) errors.username = usernameError;
  }

  const fullName = String(form.fullName ?? "").trim();
  if (!fullName) errors.fullName = "Họ và tên không được để trống.";
  else if (fullName.length > 160) errors.fullName = "Họ và tên không được vượt quá 160 ký tự.";

  const email = String(form.email ?? "").trim();
  if (!email) errors.email = "Email không được để trống.";
  else if (email.length > 255) errors.email = "Email không được vượt quá 255 ký tự.";
  else if (!EMAIL_PATTERN.test(email)) errors.email = "Định dạng email không hợp lệ.";

  const phone = String(form.phone ?? "").trim();
  const phoneError = validatePhone(phone);
  if (phoneError) errors.phone = phoneError;

  const address = String(form.address ?? "").trim();
  if (!address) errors.address = "Địa chỉ không được để trống.";
  else if (address.length > 255) errors.address = "Địa chỉ không được vượt quá 255 ký tự.";

  const rawGender = String(form.gender ?? "").trim().toUpperCase();
  const gender = rawGender || null;
  if (gender && gender !== "MALE" && gender !== "FEMALE") {
    errors.gender = "Giới tính phải là Nam hoặc Nữ.";
  }

  const rawBirthday = String(form.birthday ?? "").trim();
  const birthday = rawBirthday || null;
  if (birthday) {
    if (!isValidIsoDate(birthday)) {
      errors.birthday = "Ngày sinh không hợp lệ (định dạng YYYY-MM-DD, năm từ 1000 đến 9999).";
    } else if (birthday > today) {
      errors.birthday = "Ngày sinh không được lớn hơn ngày hiện tại.";
    }
  }

  const rawRole = String(form.role ?? "STAFF").trim().toUpperCase() || "STAFF";
  let role = rawRole;
  if (editing && currentRole === "ADMIN") {
    role = "ADMIN";
    if (rawRole !== "ADMIN") {
      errors.role = "Không được phép hạ quyền tài khoản Quản trị viên theo quy định hệ thống.";
    }
  } else if (role !== "STAFF" && role !== "ADMIN") {
    errors.role = "Vai trò phải là Nhân viên hoặc Quản trị viên.";
  }

  const rawSalary = String(form.salary ?? "").trim();
  const salaryError = validateSalary(rawSalary);
  if (salaryError) errors.salary = salaryError;

  const normalized = {
    ...(editing ? {} : { username }),
    fullName,
    email,
    phone,
    address,
    gender,
    birthday,
    role,
    salary: salaryError ? rawSalary : BigInt(rawSalary).toString(),
    avatarMediaId: form.avatarMediaId ?? null,
  };

  return { errors, normalized };
}
