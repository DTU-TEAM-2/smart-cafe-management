import { isLosslessNumber, parse as parseLossless } from "lossless-json";

/**
 * Client API for authentication and password recovery
 */

export function passwordStatusFrom(response) {
  if (typeof response?.mustChangePassword !== "boolean"
    || typeof response.passwordChangedAt !== "string" || typeof response.passwordExpiresAt !== "string") return null;
  return { mustChangePassword: response.mustChangePassword,
    passwordChangedAt: response.passwordChangedAt, passwordExpiresAt: response.passwordExpiresAt };
}

export function exactUserId(id) {
  if (Number.isSafeInteger(id) && id > 0) return String(id);
  return typeof id === "string" && /^[1-9]\d{0,18}$/.test(id)
    && (id.length < 19 || id <= "9223372036854775807") ? id : null;
}

async function readAuthIdentity(res, identityFromResponse) {
  const raw = await res.text();
  const data = JSON.parse(raw);
  const identity = identityFromResponse(data);
  if (typeof identity?.id === "number") {
    // Keep the wire contract and safe IDs unchanged. Read the source token before
    // JS rounding can discard digits or make a fractional ID look integral.
    const exact = identityFromResponse(parseLossless(raw)).id;
    if (!isLosslessNumber(exact) || !exactUserId(exact.value)) identity.id = null;
    else if (!Number.isSafeInteger(identity.id)) identity.id = exact.value;
  }
  return data;
}

async function handleResponse(res, identityFromResponse) {
  const isJson = res.headers.get("content-type")?.includes("application");
  const data = !isJson ? null : res.ok && identityFromResponse
    ? await readAuthIdentity(res, identityFromResponse) : await res.json();

  if (!res.ok) {
    let message = data?.detail || data?.message;
    if (!message && data?.fieldErrors) {
      message = Object.values(data.fieldErrors).join(", ");
    }
    const error = new Error(message || `Yêu cầu thất bại với mã lỗi HTTP ${res.status}`);
    error.status = res.status;
    error.code = data?.code;
    error.fieldErrors = data?.fieldErrors;
    error.retryAfterSeconds = data?.retryAfterSeconds;
    throw error;
  }

  return data;
}

export async function loginApi(username, password, signal) {
  const res = await fetch("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
    signal,
  });
  return handleResponse(res, data => data?.user);
}

export async function submitRegistration(path, body, signal) {
  const res = await fetch(`/api/v1/auth/register${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  return handleResponse(res);
}

export async function getCurrentUserApi(token, signal) {
  const res = await fetch("/api/v1/auth/me", {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    signal,
    cache: "no-store",
  });
  return handleResponse(res, data => data);
}

export async function logoutApi(token) {
  try {
    const res = await fetch("/api/v1/auth/logout", {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    return handleResponse(res);
  } catch {
    return { message: "Logged out" };
  }
}

export async function forgotPasswordApi(email) {
  const res = await fetch("/api/v1/auth/forgot-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  return handleResponse(res);
}

export async function verifyOtpApi(challengeId, otp) {
  const res = await fetch("/api/v1/auth/verify-otp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ challengeId, otp }),
  });
  return handleResponse(res);
}

export async function resendOtpApi(challengeId) {
  const res = await fetch("/api/v1/auth/resend-otp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ challengeId }),
  });
  return handleResponse(res);
}

export async function verifyResetTokenApi(token) {
  const res = await fetch("/api/v1/auth/verify-reset-token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });
  const data = await handleResponse(res);
  return data?.valid === true;
}

export async function resetPasswordApi(token, newPassword, confirmPassword) {
  const res = await fetch("/api/v1/auth/reset-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, newPassword, confirmPassword }),
  });
  return handleResponse(res);
}
