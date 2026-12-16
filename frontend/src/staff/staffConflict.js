import { formatBirthday, formatSalary, GENDER_LABELS, ROLE_LABELS } from "./staffValidation.js";

const TEXT_CONFLICT_FIELDS = ["fullName", "email", "phone", "address", "gender", "birthday", "role"];

export const CONFLICT_FIELD_LABELS = {
  fullName: "Họ và tên",
  email: "Email",
  phone: "Số điện thoại",
  address: "Địa chỉ",
  gender: "Giới tính",
  birthday: "Ngày sinh",
  role: "Vai trò",
  salary: "Lương (VNĐ)",
  avatar: "Ảnh đại diện",
};

export function createInitialStaffForm(initialValue) {
  if (!initialValue) {
    return {
      username: "",
      fullName: "",
      email: "",
      phone: "",
      address: "",
      gender: "",
      birthday: "",
      role: "STAFF",
      salary: "",
      avatarMediaId: null,
      avatarUrl: "",
      avatarFile: null,
    };
  }
  return {
    username: initialValue.username ?? "",
    fullName: initialValue.fullName ?? "",
    email: initialValue.email ?? "",
    phone: initialValue.phone ?? "",
    address: initialValue.address ?? "",
    gender: initialValue.gender ?? "",
    birthday: initialValue.birthday ?? "",
    role: initialValue.role ?? "STAFF",
    salary: initialValue.salary ?? "",
    avatarMediaId: initialValue.avatarMediaId ?? null,
    avatarUrl: initialValue.avatarUrl ?? "",
    avatarFile: null,
  };
}

function normalizedScalar(field, value) {
  const raw = String(value ?? "").trim();
  if (field === "gender") return raw.toUpperCase();
  if (field === "role") return raw.toUpperCase() || "STAFF";
  if (field === "salary") {
    return /^\d{1,18}$/.test(raw) ? BigInt(raw).toString() : raw;
  }
  return raw;
}

function sameScalarField(field, first, second) {
  return normalizedScalar(field, first[field]) === normalizedScalar(field, second[field]);
}

function sameAvatarField(first, second) {
  if (Boolean(first.avatarFile) || Boolean(second.avatarFile)) {
    return (
      first.avatarFile === second.avatarFile &&
      (first.avatarMediaId ?? null) === (second.avatarMediaId ?? null)
    );
  }
  return (
    (first.avatarMediaId ?? null) === (second.avatarMediaId ?? null) &&
    (first.avatarUrl ?? "") === (second.avatarUrl ?? "")
  );
}

export function formatConflictFieldValue(field, formState) {
  if (!formState) return "—";
  if (field === "avatar") {
    if (formState.avatarFile) return `Ảnh mới (${formState.avatarFile.name})`;
    if (formState.avatarMediaId || formState.avatarUrl) {
      return formState.avatarMediaId
        ? `Ảnh đại diện (#${formState.avatarMediaId})`
        : "Ảnh đại diện hiện có";
    }
    return "Không có ảnh";
  }

  const raw = String(formState[field] ?? "").trim();
  if (field === "gender") return GENDER_LABELS[raw.toUpperCase()] ?? "Chưa chọn";
  if (field === "birthday") return raw ? formatBirthday(raw) : "Chưa cập nhật";
  if (field === "role") return ROLE_LABELS[raw.toUpperCase()] ?? raw;
  if (field === "salary") return raw ? formatSalary(raw) : "Chưa nhập";
  return raw || "Chưa cập nhật";
}

function classifyField(field, baseForm, localForm, serverForm, sameFn) {
  const localChanged = !sameFn(localForm, baseForm);
  const serverChanged = !sameFn(serverForm, baseForm);
  const converged = localChanged && serverChanged && sameFn(localForm, serverForm);

  return {
    field,
    label: CONFLICT_FIELD_LABELS[field],
    baseDisplay: formatConflictFieldValue(field, baseForm),
    localDisplay: formatConflictFieldValue(field, localForm),
    serverDisplay: formatConflictFieldValue(field, serverForm),
    localChanged,
    serverChanged,
    converged,
  };
}

export function analyzeStaffConflict(baseForm, localForm, serverForm) {
  const serverOnlyFields = [];
  const localOnlyFields = [];
  const twoWayConflicts = [];
  const convergedFields = [];

  const fields = [...TEXT_CONFLICT_FIELDS, "salary", "avatar"];
  for (const field of fields) {
    const comparator = field === "avatar"
      ? sameAvatarField
      : (first, second) => sameScalarField(field, first, second);
    const entry = classifyField(field, baseForm, localForm, serverForm, comparator);
    if (!entry.localChanged && !entry.serverChanged) continue;
    if (entry.converged) {
      convergedFields.push(entry);
    } else if (entry.localChanged && entry.serverChanged) {
      twoWayConflicts.push(entry);
    } else if (entry.serverChanged) {
      serverOnlyFields.push(entry);
    } else {
      localOnlyFields.push(entry);
    }
  }

  return {
    serverOnlyFields,
    localOnlyFields,
    twoWayConflicts,
    convergedFields,
  };
}

function copyFieldValue(target, field, source) {
  if (field === "avatar") {
    target.avatarMediaId = source.avatarMediaId ?? null;
    target.avatarUrl = source.avatarUrl ?? "";
    target.avatarFile = source.avatarFile ?? null;
  } else {
    target[field] = source[field];
  }
}

export function mergeStaffConflict(baseForm, localForm, serverForm, resolutions = {}) {
  const analysis = analyzeStaffConflict(baseForm, localForm, serverForm);
  const nextForm = { ...serverForm };

  for (const entry of analysis.localOnlyFields) {
    copyFieldValue(nextForm, entry.field, localForm);
  }

  for (const entry of analysis.twoWayConflicts) {
    const choice = resolutions[entry.field];
    if (choice !== "local" && choice !== "server") {
      throw new Error(`Vui lòng chọn giữ bản nháp hay dùng dữ liệu máy chủ cho trường ${entry.label}.`);
    }
    if (choice === "local") {
      copyFieldValue(nextForm, entry.field, localForm);
    }
  }

  return nextForm;
}
