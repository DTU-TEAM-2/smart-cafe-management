import { useEffect, useId, useRef, useState } from "react";
import AuthSidebar from "./AuthSidebar.jsx";
import { submitRegistration } from "./authApi.js";
import "./auth.css";

const emptyFields = { username: "", email: "", password: "", confirmPassword: "" };
const passwordHint = "Dùng từ 8 đến 64 ký tự, có chữ hoa, số và ký tự đặc biệt.";
const fields = [
  { name: "username", label: "Tên đăng nhập", autoComplete: "username" },
  { name: "email", label: "Email", type: "email", autoComplete: "email" },
  { name: "password", label: "Mật khẩu", type: "password", autoComplete: "new-password", hint: passwordHint },
  { name: "confirmPassword", label: "Xác nhận mật khẩu", type: "password", autoComplete: "new-password" },
];

function fieldErrorsFor({ username, email, password, confirmPassword }) {
  const errors = {};
  if (!username) errors.username = "Vui lòng nhập tên đăng nhập.";
  else if (!/^[A-Za-z0-9._-]{1,64}$/.test(username)) {
    errors.username = "Dùng tối đa 64 ký tự gồm chữ cái không dấu, số, dấu chấm, gạch dưới hoặc gạch ngang.";
  }
  if (!email) errors.email = "Vui lòng nhập email.";
  else if (email.length > 254 || !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) errors.email = "Email không hợp lệ.";
  if (!password.trim()) errors.password = "Vui lòng nhập mật khẩu.";
  else if (password.length < 8 || password.length > 64 || !/\p{Lu}/u.test(password)
    || !/\p{Nd}/u.test(password) || !/[\p{P}\p{S}]/u.test(password)) errors.password = passwordHint;
  else if (new TextEncoder().encode(password).length > 72) errors.password = "Mật khẩu dài tối đa 72 byte.";
  if (!confirmPassword.trim()) errors.confirmPassword = "Vui lòng xác nhận mật khẩu.";
  else if (confirmPassword !== password) errors.confirmPassword = "Mật khẩu xác nhận không khớp.";
  return errors;
}

function RegisterField({ name, label, hint, id, error, type, ...input }) {
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  const fieldId = `${id}-${name}`;
  const showHint = hint && hint !== error;
  const description = [showHint && `${fieldId}-hint`, error && `${fieldId}-error`].filter(Boolean).join(" ");
  const control = (
    <input {...input} type={isPassword && shown ? "text" : type} id={fieldId} name={name} required className="form-input"
      aria-label={label} aria-invalid={Boolean(error)} aria-describedby={description || undefined} />
  );
  return (
    <div className="form-group">
      <label className="form-label" htmlFor={fieldId}>
        {label}<span className="required-asterisk" aria-hidden="true">*</span>
      </label>
      {isPassword ? (
        <div className="password-input-wrapper">
          {control}
          <button
            type="button"
            className="password-toggle-btn"
            onClick={() => setShown((prev) => !prev)}
            aria-label={shown ? `Ẩn ${label.toLowerCase()}` : `Hiện ${label.toLowerCase()}`}
            disabled={input.disabled}
          >
            {shown ? "Ẩn" : "Hiện"}
          </button>
        </div>
      ) : control}
      {showHint && <p id={`${fieldId}-hint`} className="form-hint">{hint}</p>}
      {error && <p id={`${fieldId}-error`} className="form-error" role="alert">{error}</p>}
    </div>
  );
}

export default function RegisterPage({ onNavigate }) {
  const id = useId();
  const [form, setForm] = useState(emptyFields);
  const [registrationToken, setRegistrationToken] = useState("");
  const [otp, setOtp] = useState("");
  const [errors, setErrors] = useState({});
  const [errorMessage, setErrorMessage] = useState("");
  const [verificationIssue, setVerificationIssue] = useState("");
  const [pendingAction, setPendingAction] = useState(null);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [wasResent, setWasResent] = useState(false);
  const [complete, setComplete] = useState(false);
  const pendingRequest = useRef(null);
  const heading = useRef(null);
  const formRef = useRef(null);
  const verifying = Boolean(registrationToken);
  const isSubmitting = pendingAction !== null;
  const cooldownSeconds = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const resendBlocked = ["REGISTRATION_LOCKED", "REGISTRATION_CONFLICT"].includes(verificationIssue);

  useEffect(() => () => pendingRequest.current?.abort(), []);
  useEffect(() => {
    if (complete) heading.current?.focus();
    else if (verifying) formRef.current?.elements.namedItem("otp")?.focus();
  }, [registrationToken, verifying, complete]);
  useEffect(() => {
    if (cooldownSeconds === 0) return;
    const timer = window.setTimeout(() => setNow(Date.now()), 1000);
    return () => window.clearTimeout(timer);
  }, [resendAt, now, cooldownSeconds]);

  const handleNavigate = onNavigate || ((href) => { window.location.hash = href; });
  const registration = { ...form, username: form.username.trim(), email: form.email.trim() };

  function showCooldown(seconds) {
    const currentTime = Date.now();
    setNow(currentTime);
    setResendAt(currentTime + (seconds ?? 0) * 1000);
  }

  function updateField(event) {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
    setErrors((previous) => ({ ...previous, [name]: "" }));
    setErrorMessage("");
  }

  function editDetails() {
    setRegistrationToken("");
    setOtp("");
    setErrors({});
    setErrorMessage("");
    setVerificationIssue("");
    setWasResent(false);
    heading.current?.focus();
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (pendingRequest.current || verificationIssue) return;
    const fieldErrors = verifying
      ? (/^[0-9]{6}$/.test(otp) ? {} : { otp: "Nhập mã OTP gồm đúng 6 chữ số." })
      : fieldErrorsFor(registration);
    setErrors(fieldErrors);
    setErrorMessage("");
    const firstInvalid = Object.keys(fieldErrors)[0];
    if (firstInvalid) {
      formRef.current.elements.namedItem(firstInvalid)?.focus();
      return;
    }

    if (verifying) void submit("/verify", { registration, registrationToken, otp });
    else void submit("", registration);
  }

  function handleResend() {
    if (pendingRequest.current || resendBlocked || cooldownSeconds > 0) return;
    setErrorMessage("");
    void submit("/resend", { registration, registrationToken });
  }

  async function submit(path, payload) {
    const request = new AbortController();
    pendingRequest.current = request;
    setPendingAction(path);
    try {
      const result = await submitRegistration(path, payload, request.signal);
      if (request.signal.aborted) return;
      if (path === "/verify") {
        setForm(emptyFields);
        setRegistrationToken("");
        setOtp("");
        setComplete(true);
      } else {
        setRegistrationToken(result.registrationToken);
        setVerificationIssue("");
        setErrors({});
        setOtp("");
        setWasResent(path === "/resend");
        showCooldown(result.retryAfterSeconds);
      }
    } catch (err) {
      if (request.signal.aborted) return;
      if (err.fieldErrors) setErrors(err.fieldErrors);
      else setErrorMessage(err.message || "Có lỗi xảy ra. Vui lòng thử lại.");
      if (verifying && ["REGISTRATION_EXPIRED", "REGISTRATION_LOCKED", "REGISTRATION_CONFLICT"].includes(err.code)) {
        setVerificationIssue(err.code);
      }
      if (path === "/resend" && err.retryAfterSeconds && err.code !== "REGISTRATION_LOCKED") {
        showCooldown(err.retryAfterSeconds);
      }
    } finally {
      pendingRequest.current = null;
      if (!request.signal.aborted) setPendingAction(null);
    }
  }

  return (
    <section className="auth-page-container auth-container" aria-labelledby={`${id}-title`}>
      <div className="auth-card">
        <AuthSidebar
          description="Tạo tài khoản khách hàng LECKER để lưu lịch sử và nhận ưu đãi."
          backHref="#top"
          backLabel="Về trang chủ"
          onBack={() => handleNavigate("#top")}
        />
        <div className="auth-content auth-flow-card">
          <h1 id={`${id}-title`} ref={heading} tabIndex={-1} className="auth-title">
            {complete ? "Đăng ký thành công" : verifying ? "Xác minh email" : "Đăng ký tài khoản"}
          </h1>
          {complete ? (
            <>
              <p className="auth-subtitle" role="status">Tài khoản đã được tạo.</p>
              <div className="auth-actions-row">
                <button type="button" className="btn-primary" onClick={() => handleNavigate("#login")}>
                  Đăng nhập ngay
                </button>
              </div>
            </>
          ) : (
            <>
              {verifying && (
                <p className="otp-target-email" role="status">
                  {wasResent ? "Mã OTP mới đã được gửi đến" : "Mã OTP đã được gửi đến"} <span>{registration.email}</span>.
                  {" "}Hãy kiểm tra hộp thư đến và thư rác.
                </p>
              )}
              {errorMessage && <p className="auth-error-banner" role="alert">{errorMessage}</p>}
              <form ref={formRef} className="auth-form" onSubmit={handleSubmit} noValidate>
                {verifying ? (
                  <RegisterField key="otp" id={id} name="otp" label="Mã OTP" value={otp} error={errors.otp}
                    inputMode="numeric" maxLength={6} autoComplete="one-time-code"
                    hint="Bạn có tối đa 5 lần thử. Sau lần nhập sai thứ 5, email bị khóa đăng ký trong 24 giờ."
                    disabled={isSubmitting || Boolean(verificationIssue)} onChange={(event) => {
                      setOtp(event.target.value.replace(/[^0-9]/g, ""));
                      setErrors({});
                      setErrorMessage("");
                    }} />
                ) : fields.map((field) => (
                  <RegisterField key={field.name} {...field} id={id} error={errors[field.name]}
                    value={form[field.name]} disabled={isSubmitting} onChange={updateField} />
                ))}
                <div className="auth-actions-row">
                  <button type="submit" className="btn-primary" disabled={isSubmitting || Boolean(verificationIssue)}>
                    {verifying ? (pendingAction === "/verify" ? "Đang xác minh…" : "Xác minh và tạo tài khoản")
                      : (isSubmitting ? "Đang gửi mã…" : "Tạo tài khoản")}
                  </button>
                  {verifying && (
                    <button type="button" className="btn-secondary" onClick={handleResend}
                      disabled={isSubmitting || resendBlocked || cooldownSeconds > 0}>
                      {pendingAction === "/resend" ? "Đang gửi mã…"
                        : cooldownSeconds > 0 && !resendBlocked ? `Gửi lại mã sau ${cooldownSeconds}s` : "Gửi lại mã"}
                    </button>
                  )}
                </div>
                {verifying && (
                  <button type="button" className="auth-link auth-back-link auth-edit-registration"
                    onClick={editDetails} disabled={isSubmitting}>
                    Quay lại thông tin đăng ký
                  </button>
                )}
              </form>
              <div className="auth-links-row" style={{ justifyContent: "flex-end" }}>
                <span className="auth-register-composite">
                  <span className="auth-text-link">Đã có tài khoản?</span>
                  <a href="#login" className="auth-register-pill" onClick={(event) => {
                    event.preventDefault();
                    handleNavigate("#login");
                  }}>Đăng nhập</a>
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
