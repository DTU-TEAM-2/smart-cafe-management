import { useEffect, useMemo, useRef, useState } from "react";
import { imageDimensions } from "../menu/imageDimensions.js";
import {
  analyzeStaffConflict,
  createInitialStaffForm,
  mergeStaffConflict,
} from "./staffConflict.js";
import {
  formatSalary,
  getTodayIsoDate,
  MAX_AVATAR_BYTES,
  MAX_AVATAR_PIXELS,
  validateStaffForm,
} from "./staffValidation.js";

function isFormModified(form, baseline) {
  return (
    form.username !== baseline.username ||
    form.fullName !== baseline.fullName ||
    form.email !== baseline.email ||
    form.phone !== baseline.phone ||
    form.address !== baseline.address ||
    form.gender !== baseline.gender ||
    form.birthday !== baseline.birthday ||
    form.role !== baseline.role ||
    form.salary !== baseline.salary ||
    form.avatarMediaId !== baseline.avatarMediaId ||
    Boolean(form.avatarFile)
  );
}

export default function StaffEditor({
  initialValue,
  isSelf,
  saving,
  paused = false,
  verificationFailed = false,
  onRetryVerification,
  onSave,
  onReconcileSave,
  onReloadDetail,
  onRebaseEditor,
  onBack,
  onDirtyChange,
  onUncertainChange,
}) {
  const editing = Boolean(initialValue);
  const baseline = useMemo(() => createInitialStaffForm(initialValue), [initialValue]);
  const [form, setForm] = useState(baseline);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [isConflict, setIsConflict] = useState(false);
  const [pendingConflictReload, setPendingConflictReload] = useState(null);
  const [conflictChoices, setConflictChoices] = useState({});
  const [rebaseNotice, setRebaseNotice] = useState("");
  const [imageError, setImageError] = useState("");
  const [readingImage, setReadingImage] = useState(false);
  const [pendingUpload, setPendingUpload] = useState(false);
  const [pendingSave, setPendingSave] = useState(null);

  const firstInputRef = useRef(null);
  const readerRef = useRef(null);
  const imageSeqRef = useRef(0);

  const conflictAnalysis = useMemo(
    () =>
      pendingConflictReload
        ? analyzeStaffConflict(baseline, form, createInitialStaffForm(pendingConflictReload))
        : null,
    [pendingConflictReload, baseline, form],
  );
  const unresolvedConflictCount = conflictAnalysis
    ? conflictAnalysis.twoWayConflicts.filter(
        item => conflictChoices[item.field] !== "local" && conflictChoices[item.field] !== "server",
      ).length
    : 0;

  const uncertain = pendingUpload || Boolean(pendingSave);
  const dirty = isFormModified(form, baseline) || saving || uncertain || Boolean(pendingConflictReload);

  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    onUncertainChange?.(uncertain);
    return () => onUncertainChange?.(false);
  }, [uncertain, onUncertainChange]);

  useEffect(() => {
    firstInputRef.current?.focus();
    return () => {
      imageSeqRef.current += 1;
      readerRef.current?.abort();
    };
  }, []);

  function updateField(name, nextValue) {
    if (saving || pendingUpload || pendingSave || pendingConflictReload) return;
    setForm(current => ({ ...current, [name]: nextValue }));
    setErrors(current => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
    setSubmitError("");
    setRebaseNotice("");
    setIsConflict(false);
  }

  function clearImage() {
    if (saving || pendingUpload || pendingSave || pendingConflictReload) return;
    imageSeqRef.current += 1;
    readerRef.current?.abort();
    setReadingImage(false);
    setImageError("");
    setPendingUpload(false);
    setForm(current => ({
      ...current,
      avatarUrl: "",
      avatarFile: null,
      avatarMediaId: null,
    }));
  }

  async function handleImageFile(file) {
    if (!file || saving || pendingUpload || pendingSave || pendingConflictReload) return;
    const seq = ++imageSeqRef.current;
    readerRef.current?.abort();
    setReadingImage(false);
    setImageError("");
    setSubmitError("");

    if (!["image/jpeg", "image/png"].includes(file.type) || file.size === 0 || file.size > MAX_AVATAR_BYTES) {
      setImageError("Chọn ảnh JPG hoặc PNG hợp lệ, tối đa 5 MB và 20 triệu pixel.");
      return;
    }

    setReadingImage(true);
    try {
      const buffer = await file.arrayBuffer();
      if (seq !== imageSeqRef.current) return;
      const header = imageDimensions(buffer, file.type);
      const bitmap = await createImageBitmap(file);
      const pixels = bitmap.width * bitmap.height;
      bitmap.close();
      if (pixels !== header.width * header.height || pixels > MAX_AVATAR_PIXELS) {
        throw new Error("Invalid dimensions");
      }
    } catch {
      if (seq === imageSeqRef.current) {
        setImageError("Không đọc được ảnh JPG/PNG hợp lệ hoặc ảnh vượt quá 20 triệu pixel.");
        setReadingImage(false);
      }
      return;
    }

    if (seq !== imageSeqRef.current) return;
    const reader = new FileReader();
    readerRef.current = reader;
    reader.onload = () => {
      if (seq === imageSeqRef.current) {
        setForm(current => ({
          ...current,
          avatarUrl: String(reader.result ?? ""),
          avatarFile: file,
        }));
        setReadingImage(false);
      }
    };
    reader.onerror = () => {
      if (seq === imageSeqRef.current) {
        setImageError("Không đọc được tệp ảnh. Vui lòng chọn lại.");
        setReadingImage(false);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (readingImage || imageError || saving || pendingUpload || pendingSave || pendingConflictReload) return;

    const { errors: validationErrors, normalized } = validateStaffForm(form, {
      editing,
      currentRole: initialValue?.role ?? null,
    });
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      setSubmitError("");
      const firstErrorField = Object.keys(validationErrors)[0];
      document.getElementById(`staff-field-${firstErrorField}`)?.focus();
      return;
    }

    setErrors({});
    setSubmitError("");
    setIsConflict(false);
    setRebaseNotice("");
    try {
      await onSave({
        ...normalized,
        avatarFile: form.avatarFile,
        version: initialValue?.version ?? null,
      });
    } catch (error) {
      if (error.name === "AbortError") return;
      setSubmitError(error.message);
      if (error.status === 409 && editing) {
        setIsConflict(true);
      }
      if (error.pendingSave) {
        setPendingSave(error.pendingSave);
      }
      if (error.pendingUpload) {
        setPendingUpload(true);
      }
      if (error.fields && typeof error.fields === "object") {
        setErrors(error.fields);
      }
    }
  }

  async function handleReloadClick() {
    if (!onReloadDetail || saving || pendingSave) return;
    try {
      const fresh = await onReloadDetail();
      if (!fresh) return;
      const serverForm = createInitialStaffForm(fresh);
      const analysis = analyzeStaffConflict(baseline, form, serverForm);
      const serverChanged =
        fresh.version !== initialValue?.version ||
        analysis.serverOnlyFields.length > 0 ||
        analysis.twoWayConflicts.length > 0 ||
        analysis.convergedFields.length > 0;

      setIsConflict(false);
      setSubmitError("");
      setRebaseNotice("");
      setConflictChoices({});

      if (!serverChanged) {
        setPendingConflictReload(null);
        setRebaseNotice(
          `Bản ghi trên máy chủ vẫn ở phiên bản ${fresh.version} và chưa có thay đổi từ người khác (xung đột có thể do Email bị trùng với tài khoản khác). Hãy kiểm tra lại thông tin rồi lưu lại.`,
        );
        return;
      }

      setPendingConflictReload(fresh);
    } catch (error) {
      if (error.name === "AbortError") return;
      setSubmitError(error.message);
      setIsConflict(true);
    }
  }

  function handleMergeConflict() {
    if (saving || pendingSave || !pendingConflictReload || !conflictAnalysis) return;
    if (unresolvedConflictCount > 0) return;

    const serverForm = createInitialStaffForm(pendingConflictReload);
    const mergedForm = mergeStaffConflict(baseline, form, serverForm, conflictChoices);
    const nextVersion = pendingConflictReload.version;

    if (!mergedForm.avatarFile) {
      imageSeqRef.current += 1;
      readerRef.current?.abort();
      setReadingImage(false);
      setImageError("");
      setPendingUpload(false);
    }

    setErrors({});
    setSubmitError("");
    setIsConflict(false);
    setConflictChoices({});
    setForm(mergedForm);
    onRebaseEditor?.(pendingConflictReload);
    setPendingConflictReload(null);
    setRebaseNotice(
      `Đã hợp nhất bản nháp với dữ liệu máy chủ phiên bản ${nextVersion}. Hãy rà soát thông tin trên biểu mẫu rồi bấm "LƯU THAY ĐỔI".`,
    );
  }

  function handleApplyServerSnapshot() {
    if (saving || pendingSave || !pendingConflictReload) return;
    const nextVersion = pendingConflictReload.version;
    imageSeqRef.current += 1;
    readerRef.current?.abort();
    setReadingImage(false);
    setImageError("");
    setPendingUpload(false);
    setErrors({});
    setSubmitError("");
    setIsConflict(false);
    setConflictChoices({});
    setForm(createInitialStaffForm(pendingConflictReload));
    onRebaseEditor?.(pendingConflictReload);
    setPendingConflictReload(null);
    setRebaseNotice(`Đã áp dụng toàn bộ dữ liệu máy chủ phiên bản ${nextVersion}.`);
  }

  async function handleReconcileClick() {
    if (!onReconcileSave || !pendingSave || saving) return;
    setSubmitError("");
    try {
      await onReconcileSave(pendingSave);
    } catch (error) {
      if (error.name !== "AbortError") {
        setSubmitError(error.message);
      }
    }
  }

  if (paused) {
    return (
      <section className="staff-panel" aria-labelledby="staff-editor-paused-title" aria-live="polite">
        <h2 id="staff-editor-paused-title">
          {verificationFailed ? "Chưa xác minh được quyền quản trị" : "Đang xác minh quyền quản trị…"}
        </h2>
        <p role={verificationFailed ? "alert" : "status"} className="staff-panel-description">
          {verificationFailed
            ? "Dữ liệu nhân sự và biểu mẫu tạm thời được ẩn khỏi màn hình để bảo vệ thông tin. Bản nháp vẫn được giữ trong bộ nhớ tab nếu phiên quản trị hợp lệ."
            : "Hệ thống đang kiểm tra lại phiên quản trị. Dữ liệu nhạy cảm tạm thời được ẩn trong khi xác minh…"}
        </p>
        {verificationFailed && onRetryVerification ? (
          <div className="staff-form-actions" style={{ justifyContent: "flex-start" }}>
            <button type="button" className="staff-button secondary" onClick={onRetryVerification}>
              Thử xác minh lại
            </button>
          </div>
        ) : null}
      </section>
    );
  }

  const salaryPreview = /^\d{1,18}$/.test(String(form.salary ?? "").trim()) && BigInt(String(form.salary).trim()) > 0n
    ? formatSalary(String(form.salary).trim())
    : null;
  const emailChangedSelf = editing && isSelf && form.email.trim() !== baseline.email.trim();
  const isLockedAdmin = editing && initialValue?.role === "ADMIN";
  const formDisabled = saving || pendingUpload || Boolean(pendingSave) || Boolean(pendingConflictReload);
  const todayIso = getTodayIsoDate();

  const fieldError = name =>
    errors[name] ? (
      <span id={`staff-error-${name}`} className="staff-field-error" role="alert">
        {errors[name]}
      </span>
    ) : null;

  const a11yProps = (name, hintId) => ({
    "aria-invalid": Boolean(errors[name]),
    "aria-describedby": [hintId, errors[name] ? `staff-error-${name}` : null].filter(Boolean).join(" ") || undefined,
  });

  return (
    <section className="staff-panel" aria-labelledby="staff-editor-title">
      <div className="staff-editor-topbar">
        <div>
          <h2 id="staff-editor-title">{editing ? "Cập nhật thông tin nhân viên" : "Thêm nhân viên mới"}</h2>
          <p className="staff-panel-description">
            {editing
              ? "Chỉnh sửa hồ sơ nhân sự. Tên tài khoản là cố định và không thể thay đổi."
              : "Nhập thông tin nhân viên mới. Vai trò mặc định là Nhân viên (STAFF); nhân viên mới dùng Quên mật khẩu để đặt mật khẩu lần đầu."}
          </p>
        </div>
        <button type="button" className="staff-back-button" disabled={saving} onClick={() => onBack(uncertain)}>
          ← Quay lại danh sách
        </button>
      </div>

      {submitError ? (
        <div className="staff-banner error" role="alert">
          <span>{submitError}</span>
          {isConflict && onReloadDetail && !pendingSave && !pendingConflictReload ? (
            <button type="button" className="staff-button secondary" disabled={saving} onClick={() => void handleReloadClick()}>
              Tải lại dữ liệu mới nhất
            </button>
          ) : null}
        </div>
      ) : null}

      {pendingConflictReload && conflictAnalysis ? (
        <section className="staff-conflict-panel" aria-labelledby="staff-conflict-title">
          <h3 id="staff-conflict-title">
            Đối soát xung đột với máy chủ (bản nháp đang ở phiên bản {initialValue?.version ?? "?"} → máy chủ đã cập nhật lên phiên bản{" "}
            {pendingConflictReload.version})
          </h3>
          <p className="staff-conflict-lead">
            Nút <strong>LƯU THAY ĐỔI</strong> đang tạm khóa để tránh ghi đè cập nhật đồng thời từ người dùng khác. Hãy kiểm tra toàn bộ thay đổi bên dưới rồi chọn hợp nhất có kiểm soát hoặc áp dụng toàn bộ dữ liệu máy chủ.
          </p>

          {conflictAnalysis.serverOnlyFields.length > 0 ? (
            <div className="staff-conflict-group">
              <h4>Thay đổi mới trên máy chủ (bạn chưa sửa — sẽ giữ theo máy chủ khi hợp nhất)</h4>
              <ul>
                {conflictAnalysis.serverOnlyFields.map(item => (
                  <li key={item.field}>
                    <strong>{item.label}:</strong> máy chủ đổi từ{" "}
                    <span className="staff-conflict-old">{item.baseDisplay}</span> thành{" "}
                    <span className="staff-conflict-new">{item.serverDisplay}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {conflictAnalysis.localOnlyFields.length > 0 ? (
            <div className="staff-conflict-group">
              <h4>Thay đổi trong bản nháp của bạn (sẽ được giữ khi hợp nhất)</h4>
              <ul>
                {conflictAnalysis.localOnlyFields.map(item => (
                  <li key={item.field}>
                    <strong>{item.label}:</strong> <span className="staff-conflict-new">{item.localDisplay}</span>{" "}
                    <span className="staff-conflict-meta">(máy chủ vẫn là: {item.serverDisplay})</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {conflictAnalysis.twoWayConflicts.length > 0 ? (
            <div className="staff-conflict-group">
              <h4>Trường xung đột 2 chiều (bắt buộc chọn giá trị trước khi hợp nhất)</h4>
              {conflictAnalysis.twoWayConflicts.map(item => (
                <fieldset key={item.field} className="staff-conflict-choice">
                  <legend>{item.label}</legend>
                  <label className="staff-conflict-option">
                    <input
                      type="radio"
                      name={`staff-conflict-${item.field}`}
                      value="local"
                      checked={conflictChoices[item.field] === "local"}
                      disabled={saving}
                      onChange={() =>
                        setConflictChoices(current => ({ ...current, [item.field]: "local" }))
                      }
                    />
                    <span>
                      Giữ giá trị bản nháp: <strong>{item.localDisplay}</strong>
                    </span>
                  </label>
                  <label className="staff-conflict-option">
                    <input
                      type="radio"
                      name={`staff-conflict-${item.field}`}
                      value="server"
                      checked={conflictChoices[item.field] === "server"}
                      disabled={saving}
                      onChange={() =>
                        setConflictChoices(current => ({ ...current, [item.field]: "server" }))
                      }
                    />
                    <span>
                      Dùng giá trị máy chủ (phiên bản {pendingConflictReload.version}):{" "}
                      <strong>{item.serverDisplay}</strong>
                    </span>
                  </label>
                </fieldset>
              ))}
            </div>
          ) : null}

          {conflictAnalysis.serverOnlyFields.length === 0 &&
          conflictAnalysis.localOnlyFields.length === 0 &&
          conflictAnalysis.twoWayConflicts.length === 0 ? (
            <p className="staff-conflict-lead">
              Các trường dữ liệu hiện khớp với máy chủ, chỉ khác số phiên bản ({initialValue?.version} →{" "}
              {pendingConflictReload.version}). Hãy xác nhận chuyển lên phiên bản mới để lưu tiếp.
            </p>
          ) : null}

          <div className="staff-conflict-actions">
            <button
              type="button"
              className="staff-button primary"
              disabled={saving || unresolvedConflictCount > 0}
              onClick={handleMergeConflict}
            >
              Hợp nhất lên phiên bản {pendingConflictReload.version}
            </button>
            <button
              type="button"
              className="staff-button secondary"
              disabled={saving}
              onClick={handleApplyServerSnapshot}
            >
              Áp dụng toàn bộ dữ liệu máy chủ mới
            </button>
          </div>
        </section>
      ) : null}

      {rebaseNotice ? (
        <div className="staff-banner warning" role="status">
          <span>{rebaseNotice}</span>
        </div>
      ) : null}

      {emailChangedSelf ? (
        <div className="staff-banner warning" role="status">
          <span>
            Lưu ý bảo mật: Thay đổi email của chính tài khoản đang đăng nhập sẽ làm phiên hiện tại hết hiệu lực và yêu cầu đăng nhập lại.
          </span>
        </div>
      ) : null}

      <form noValidate onSubmit={handleSubmit} aria-busy={saving}>
        <fieldset className="staff-form-fieldset" disabled={formDisabled}>
          <div className="staff-form-grid">
            <div className="staff-field">
              <label htmlFor="staff-field-username">
                Tên tài khoản
                {!editing ? <span className="staff-required" aria-hidden="true">*</span> : null}
              </label>
              <input
                ref={editing ? undefined : firstInputRef}
                id="staff-field-username"
                name="username"
                type="text"
                className="staff-input"
                required={!editing}
                readOnly={editing}
                aria-readonly={editing || undefined}
                maxLength={64}
                placeholder="VD: nhanvien_01"
                value={form.username}
                onChange={event => updateField("username", event.target.value)}
                {...a11yProps("username", "staff-hint-username")}
              />
              <span id="staff-hint-username" className="staff-field-hint">
                {editing
                  ? "Tên tài khoản không thể thay đổi sau khi tạo."
                  : "7–64 ký tự, bắt đầu bằng chữ cái Latin, chỉ gồm chữ cái, số hoặc dấu gạch dưới (_); không dùng admin/root."}
              </span>
              {fieldError("username")}
            </div>

            <div className="staff-field">
              <label htmlFor="staff-field-fullName">
                Họ và tên <span className="staff-required" aria-hidden="true">*</span>
              </label>
              <input
                ref={editing ? firstInputRef : undefined}
                id="staff-field-fullName"
                name="fullName"
                type="text"
                className="staff-input"
                required
                maxLength={160}
                placeholder="VD: Nguyễn Văn A"
                value={form.fullName}
                onChange={event => updateField("fullName", event.target.value)}
                {...a11yProps("fullName")}
              />
              {fieldError("fullName")}
            </div>

            <div className="staff-field">
              <label htmlFor="staff-field-email">
                Email <span className="staff-required" aria-hidden="true">*</span>
              </label>
              <input
                id="staff-field-email"
                name="email"
                type="email"
                className="staff-input"
                required
                maxLength={255}
                placeholder="VD: nhanvien@example.invalid"
                value={form.email}
                onChange={event => updateField("email", event.target.value)}
                {...a11yProps("email")}
              />
              {fieldError("email")}
            </div>

            <div className="staff-field">
              <label htmlFor="staff-field-phone">
                Số điện thoại <span className="staff-required" aria-hidden="true">*</span>
              </label>
              <input
                id="staff-field-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                className="staff-input"
                required
                maxLength={20}
                placeholder="VD: 0901234567"
                value={form.phone}
                onChange={event => updateField("phone", event.target.value)}
                {...a11yProps("phone", "staff-hint-phone")}
              />
              <span id="staff-hint-phone" className="staff-field-hint">
                Số di động Việt Nam hợp lệ (10 số bắt đầu 03, 05, 07, 08, 09 hoặc +84).
              </span>
              {fieldError("phone")}
            </div>

            <div className="staff-field full-span">
              <label htmlFor="staff-field-address">
                Địa chỉ <span className="staff-required" aria-hidden="true">*</span>
              </label>
              <input
                id="staff-field-address"
                name="address"
                type="text"
                className="staff-input"
                required
                maxLength={255}
                placeholder="VD: 123 Lê Duẩn, Đà Nẵng"
                value={form.address}
                onChange={event => updateField("address", event.target.value)}
                {...a11yProps("address")}
              />
              {fieldError("address")}
            </div>

            <div className="staff-field">
              <label htmlFor="staff-field-gender">Giới tính</label>
              <select
                id="staff-field-gender"
                name="gender"
                className="staff-select"
                value={form.gender}
                onChange={event => updateField("gender", event.target.value)}
                {...a11yProps("gender")}
              >
                <option value="">Chưa chọn</option>
                <option value="MALE">Nam</option>
                <option value="FEMALE">Nữ</option>
              </select>
              {fieldError("gender")}
            </div>

            <div className="staff-field">
              <label htmlFor="staff-field-birthday">Ngày sinh</label>
              <input
                id="staff-field-birthday"
                name="birthday"
                type="date"
                className="staff-input"
                min="1000-01-01"
                max={todayIso}
                value={form.birthday}
                onChange={event => updateField("birthday", event.target.value)}
                {...a11yProps("birthday")}
              />
              {fieldError("birthday")}
            </div>

            <div className="staff-field">
              <label htmlFor="staff-field-role">
                Vai trò <span className="staff-required" aria-hidden="true">*</span>
              </label>
              <select
                id="staff-field-role"
                name="role"
                className="staff-select"
                required
                disabled={isLockedAdmin}
                value={form.role}
                onChange={event => updateField("role", event.target.value)}
                {...a11yProps("role", "staff-hint-role")}
              >
                <option value="STAFF">Nhân viên (STAFF)</option>
                <option value="ADMIN">Quản lý (ADMIN)</option>
              </select>
              <span id="staff-hint-role" className="staff-field-hint">
                {isLockedAdmin
                  ? "Tài khoản Quản trị viên (ADMIN) không được phép hạ quyền theo quy định hệ thống."
                  : form.role === "ADMIN"
                    ? "Hệ thống chỉ cho phép tối đa 2 tài khoản Quản trị viên (ADMIN) đang hoạt động."
                    : "Mặc định khi thêm mới là Nhân viên (STAFF)."}
              </span>
              {fieldError("role")}
            </div>

            <div className="staff-field">
              <label htmlFor="staff-field-salary">
                Lương (VNĐ) <span className="staff-required" aria-hidden="true">*</span>
              </label>
              <input
                id="staff-field-salary"
                name="salary"
                type="text"
                inputMode="numeric"
                className="staff-input"
                required
                maxLength={18}
                placeholder="VD: 6500000"
                value={form.salary}
                onChange={event => updateField("salary", event.target.value)}
                {...a11yProps("salary", "staff-hint-salary")}
              />
              <span id="staff-hint-salary" className="staff-field-hint">
                Số nguyên dương, bội số 100.000 VNĐ, tối đa 18 chữ số
                {salaryPreview ? ` · Hiển thị: ${salaryPreview}` : ""}
              </span>
              {fieldError("salary")}
            </div>

            <div className="staff-field full-span">
              <label htmlFor="staff-field-avatar">Ảnh đại diện (Cloudinary)</label>
              <div
                className="staff-upload-box"
                onDragOver={event => event.preventDefault()}
                onDrop={event => {
                  event.preventDefault();
                  void handleImageFile(event.dataTransfer.files?.[0]);
                }}
              >
                <span className="staff-upload-title">Kéo thả ảnh hoặc bấm để chọn tệp JPG / PNG</span>
                <span className="staff-upload-meta">
                  Tối đa 5 MB và 20 triệu pixel • Lưu trữ an toàn qua Cloudinary
                </span>
                <input
                  id="staff-field-avatar"
                  name="avatar"
                  type="file"
                  accept="image/jpeg,image/png"
                  aria-describedby={imageError ? "staff-avatar-error" : undefined}
                  aria-invalid={Boolean(imageError)}
                  onChange={event => {
                    void handleImageFile(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
              </div>

              {readingImage ? <span role="status" className="staff-field-hint">Đang kiểm tra ảnh…</span> : null}
              {imageError ? (
                <div className="staff-field-error" id="staff-avatar-error" role="alert">
                  {imageError}{" "}
                  <button type="button" className="staff-row-action" onClick={() => setImageError("")}>
                    Bỏ tệp lỗi
                  </button>
                </div>
              ) : null}

              {form.avatarUrl ? (
                <div className="staff-avatar-preview">
                  <img src={form.avatarUrl} alt="Xem trước ảnh đại diện nhân viên" referrerPolicy="no-referrer" />
                  <div>
                    <p className="staff-field-hint" style={{ margin: "0 0 8px" }}>
                      {form.avatarFile
                        ? `Tệp mới: ${form.avatarFile.name}`
                        : "Ảnh đại diện hiện đang lưu trên hồ sơ."}
                    </p>
                    <button type="button" className="staff-button secondary" onClick={clearImage}>
                      Bỏ ảnh
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </fieldset>

        {pendingUpload ? (
          <div className="staff-banner warning" role="status" style={{ marginTop: "16px" }}>
            <span>Chưa xác nhận được kết quả upload ảnh. Bạn có thể tiếp tục lưu mà không dùng ảnh mới hoặc hủy.</span>
            <button
              type="button"
              className="staff-button secondary"
              disabled={saving}
              onClick={() => {
                setForm(current => ({
                  ...current,
                  avatarFile: null,
                  avatarMediaId: initialValue?.avatarMediaId ?? null,
                  avatarUrl: initialValue?.avatarUrl ?? "",
                }));
                setPendingUpload(false);
                setSubmitError("");
              }}
            >
              Tiếp tục không dùng ảnh mới
            </button>
          </div>
        ) : null}

        {pendingSave ? (
          <div className="staff-banner warning" role="status" style={{ marginTop: "16px" }}>
            <span>
              Đã khóa gửi lại biểu mẫu để tránh tạo trùng hoặc ghi đè sai. Hãy kiểm tra kết quả lưu trên máy chủ hoặc hủy để về danh sách.
            </span>
            <button
              type="button"
              className="staff-button secondary"
              disabled={saving}
              onClick={() => void handleReconcileClick()}
            >
              Kiểm tra kết quả lưu
            </button>
          </div>
        ) : null}

        {saving ? (
          <p role="status" className="staff-field-hint" style={{ marginTop: "14px" }}>
            {pendingSave
              ? "Đang kiểm tra kết quả lưu nhân viên trên máy chủ…"
              : form.avatarFile
                ? "Đang tải ảnh lên Cloudinary và lưu thông tin nhân viên…"
                : "Đang lưu thông tin nhân viên…"}
          </p>
        ) : null}

        <div className="staff-form-actions">
          <button type="button" className="staff-button secondary" disabled={saving} onClick={() => onBack(uncertain)}>
            Hủy
          </button>
          <button
            type="submit"
            className="staff-button primary"
            disabled={
              saving ||
              readingImage ||
              Boolean(imageError) ||
              pendingUpload ||
              Boolean(pendingSave) ||
              Boolean(pendingConflictReload)
            }
          >
            {editing ? "LƯU THAY ĐỔI" : "THÊM NHÂN VIÊN"}
          </button>
        </div>
      </form>
    </section>
  );
}
