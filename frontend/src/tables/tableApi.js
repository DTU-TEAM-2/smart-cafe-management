export async function tableRequest(authorization, path = "", options = {}) {
  const response = await fetch(`/api/v1/admin/tables${path}`, {
    ...options, credentials: "omit", cache: "no-store",
    signal: AbortSignal.any([...(options.signal ? [options.signal] : []), AbortSignal.timeout(12000)]),
    headers: { Authorization: authorization, "Content-Type": "application/json" },
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    const failure = new Error(problem.detail || `Không thể xử lý yêu cầu (${response.status}).`);
    failure.status = response.status;
    throw failure;
  }
  return response.status === 204 ? null : response.json();
}
