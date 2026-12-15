import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { clearCustomerSession, readCustomerSession, saveCustomerSession } from "./customerSession.js";
import { customerJoinHash, joinGuestSession, parseGuestInvitation } from "./guestSessionApi.js";
import "./customer.css";
import "./customer-join.css";

const errors = {
  400: "Mã mời không hợp lệ. Hãy quét mã mới tại bàn.",
  403: "Mã mời không còn hiệu lực. Hãy nhờ nhân viên cấp mã mới.",
  404: "Không tìm thấy bàn. Hãy nhờ nhân viên kiểm tra mã.",
  409: "Chưa thể tham gia bàn lúc này. Bàn có thể chưa mở phiên, đang thanh toán hoặc đã đủ thiết bị. Hãy liên hệ nhân viên.",
};

export default function CustomerJoinPage({ hash, onBrowse }) {
  const [invitation, setInvitation] = useState(() => parseGuestInvitation(hash));
  const [status, setStatus] = useState("ready");
  const [error, setError] = useState("");
  const [existing] = useState(() => readCustomerSession());
  const pending = useRef(null);

  useLayoutEffect(() => {
    // The fragment carries a short-lived invitation, not the issued session credential.
    if (window.location.hash === hash && hash !== customerJoinHash) {
      window.history.replaceState(window.history.state, "", customerJoinHash);
    }
  }, [hash]);
  useEffect(() => () => pending.current?.abort(), []);

  async function join() {
    if (!invitation || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setStatus("joining");
    setError("");
    try {
      const data = await joinGuestSession(invitation, controller.signal);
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
      <span className="c-brand-logo">LECKER</span>
      <h1 id="customer-join-title">Tham gia bàn gọi món</h1>
      {invitation ? <p>Xác nhận tham gia để mở thực đơn của bàn. Không cần đăng nhập.
        {existing && " Nếu tham gia bằng mã này, giỏ hàng và đơn đã lưu của phiên trước sẽ không chuyển sang lượt mới."}</p>
        : !error && <p role="alert">Thiếu mã mời hoặc mã không hợp lệ. Hãy quét mã đang mở do quản lý cung cấp.</p>}
      {error && <p className="c-join-error" role="alert">{error}</p>}
      {status === "joining" && <p role="status">Đang kết nối với bàn…</p>}
      <div className="c-join-actions">
        {invitation && <button className="c-btn-primary" type="button" disabled={status === "joining"} onClick={join}>Tham gia và mở thực đơn</button>}
        <button className="c-btn-secondary" type="button" disabled={status === "joining"} onClick={onBrowse}>
          {existing ? "Quay lại phiên trước" : "Chỉ xem thực đơn"}
        </button>
        {existing && <button className="c-btn-secondary" type="button" disabled={status === "joining"} onClick={browseWithoutSession}>Xem thực đơn không dùng phiên cũ</button>}
      </div>
    </div>
  </main>;
}
