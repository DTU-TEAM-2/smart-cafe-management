import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { clearCustomerSession, readCustomerSession, saveCustomerSession } from "./customerSession.js";
import { createGuestJoinAttemptId, customerJoinHash, joinGuestSession, parseGuestInvitation, resolveGuestTable } from "./guestSessionApi.js";
import "./customer.css";
import "./customer-join.css";

const errors = {
  400: "Mã mời không hợp lệ. Hãy quét mã mới tại bàn.",
  403: "Mã mời không còn hiệu lực. Hãy nhờ nhân viên cấp mã mới.",
  404: "Không tìm thấy bàn. Hãy nhờ nhân viên kiểm tra mã.",
  409: "Chưa thể tham gia bàn lúc này. Bàn có thể chưa mở phiên, đang thanh toán hoặc đã đủ thiết bị. Hãy liên hệ nhân viên.",
};

const lookupErrors = {
  400: "Mã bàn không hợp lệ. Hãy quét lại mã tại bàn.",
  404: "Không tìm thấy bàn. Hãy nhờ nhân viên kiểm tra mã.",
  409: "Bàn hiện không phục vụ. Hãy liên hệ nhân viên.",
};

export default function CustomerJoinPage({ hash, onBrowse }) {
  const [invitation, setInvitation] = useState(() => parseGuestInvitation(hash));
  const [status, setStatus] = useState("ready");
  const [error, setError] = useState("");
  const [existing] = useState(() => readCustomerSession());
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [lookupResult, setLookupResult] = useState(null);
  const qrPublicId = invitation?.qrPublicId;
  const lookup = qrPublicId && lookupResult?.qrPublicId === qrPublicId && lookupResult.attempt === lookupAttempt
    ? lookupResult : null;
  const pending = useRef(null);
  const joinAttemptId = useRef(null);

  useLayoutEffect(() => {
    // The fragment carries a short-lived invitation, not the issued session credential.
    if (window.location.hash === hash && hash !== customerJoinHash) {
      window.history.replaceState(window.history.state, "", customerJoinHash);
    }
  }, [hash]);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!qrPublicId) return;
    const controller = new AbortController();
    resolveGuestTable(qrPublicId, controller.signal).then(table => {
      if (!controller.signal.aborted) setLookupResult({ qrPublicId, attempt: lookupAttempt, table });
    }).catch(failure => {
      if (!controller.signal.aborted) setLookupResult({ qrPublicId, attempt: lookupAttempt,
        error: lookupErrors[failure.status] || "Chưa xác minh được bàn. Hãy kiểm tra kết nối và thử lại.",
        retry: !lookupErrors[failure.status] });
    });
    return () => controller.abort();
  }, [qrPublicId, lookupAttempt]);

  async function join() {
    if (!invitation || !lookup?.table || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setStatus("joining");
    setError("");
    try {
      // A timeout can happen after the server has already joined this device.
      // Retry the same attempt without allocating another device behind the scenes.
      joinAttemptId.current ??= createGuestJoinAttemptId();
      const data = await joinGuestSession(invitation, joinAttemptId.current, controller.signal);
      if (controller.signal.aborted) return;
      // Each join issues a different server client, even at the same table.
      // Never carry over a cart, local orders, or a pending operation.
      try {
        saveCustomerSession(data);
      } catch {
        setError("Không lưu được phiên trong trình duyệt. Hãy cho phép bộ nhớ phiên hoặc dùng trình duyệt khác.");
        setStatus("ready");
        return;
      }
      setInvitation(null);
      onBrowse();
    } catch (failure) {
      if (controller.signal.aborted) return;
      const rejected = errors[failure.status];
      setError(rejected || "Chưa thể tham gia phiên. Kiểm tra kết nối và thử lại.");
      if (rejected) setInvitation(null);
      setStatus("ready");
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }

  function browseWithoutSession() {
    // Explicitly leave the old table only when the user chooses to do so.
    try { clearCustomerSession(); }
    catch { setError("Không thể xóa phiên cũ trong trình duyệt này."); return; }
    onBrowse();
  }

  return <main className="c-container c-join-shell" aria-labelledby="customer-join-title">
    <div className="c-join-panel">
      <div className="c-join-top">
        <span className="c-brand-logo">LECKER</span>
        <a href="#top" className="c-join-back" aria-label="Về trang chủ" title="Về trang chủ">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5" />
            <path d="m12 19-7-7 7-7" />
          </svg>
        </a>
      </div>
      <h1 id="customer-join-title">Tham gia bàn gọi món</h1>
      {invitation && !lookup && <p role="status">Đang xác minh bàn…</p>}
      {invitation && lookup?.table && <>
        <div className="c-join-table" role="status">
          <strong>{lookup.table.name}</strong>
          <span>Mã bàn: {lookup.table.code}</span>
        </div>
        <p>Kiểm tra đây là đúng bàn của bạn trước khi tham gia. Không cần đăng nhập.
          {existing && " Nếu tham gia bằng mã này, giỏ hàng và đơn đã lưu của phiên trước sẽ không chuyển sang lượt mới."}</p>
      </>}
      {!invitation && !error && <p role="alert">Thiếu mã mời hoặc mã không hợp lệ. Hãy quét mã đang mở do quản lý cung cấp.</p>}
      {invitation && lookup?.error && <p className="c-join-error" role="alert">{lookup.error}</p>}
      {error && <p className="c-join-error" role="alert">{error}</p>}
      {status === "joining" && <p role="status">Đang kết nối với bàn…</p>}
      <div className="c-join-actions">
        {invitation && lookup?.table && <button className="c-btn-primary" type="button" disabled={status === "joining"} onClick={join}>Tham gia và mở thực đơn</button>}
        {invitation && lookup?.retry && <button className="c-btn-primary" type="button"
          onClick={() => setLookupAttempt(attempt => attempt + 1)}>Thử xác minh lại</button>}
        <button className="c-btn-secondary" type="button" disabled={status === "joining"} onClick={onBrowse}>
          {existing ? "Quay lại phiên trước" : "Chỉ xem thực đơn"}
        </button>
        {existing && <button className="c-btn-secondary" type="button" disabled={status === "joining"} onClick={browseWithoutSession}>Xem thực đơn không dùng phiên cũ</button>}
      </div>
    </div>
  </main>;
}
