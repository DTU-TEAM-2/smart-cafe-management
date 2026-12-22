import { useEffect, useRef, useState } from "react";
import { guestInvitationUrl, openGuestSession } from "../customer/guestSessionApi.js";

const formatExpiry = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh", timeZoneName: "short" });

export default function TableGuestSession({ authorization, table, onAccessDenied, onOpened, canOpen }) {
  const [invitation, setInvitation] = useState(null);
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const operation = useRef(null);
  const copiedLink = useRef(null);
  const { id, code, name, status } = table;
  const url = invitation?.url ?? "";
  const host = window.location.hostname.toLowerCase();
  const localOnly = host === "localhost" || host === "[::1]" || /^127(?:\.\d{1,3}){3}$/.test(host);

  useEffect(() => () => operation.current?.abort(), []);
  useEffect(() => {
    if (!invitation) return;
    const expire = () => {
      if (Date.now() >= Date.parse(invitation.joinExpiresAt)) {
        setInvitation(null); setQr(""); setNotice("Mã mời đã hết hạn. Hãy tạo mã mới.");
      }
    };
    const remaining = Date.parse(invitation.joinExpiresAt) - Date.now();
    if (remaining <= 0) { expire(); return; }
    const timer = window.setTimeout(expire, Math.min(remaining, 2147483647));
    return () => window.clearTimeout(timer);
  }, [invitation]);

  async function open() {
    if (operation.current || status !== "ACTIVE") return;
    if (!canOpen()) { setError("Hãy lưu hoặc hủy thay đổi thông tin bàn trước."); return; }
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setError("");
    setNotice("");
    setQr("");
    setInvitation(null);
    try {
      const data = await openGuestSession(authorization, { id, code, name }, controller.signal);
      if (controller.signal.aborted) return;
      const invitationUrl = guestInvitationUrl(data);
      setInvitation({ url: invitationUrl, joinExpiresAt: data.joinExpiresAt });
      onOpened?.();
      try {
        const { toDataURL } = await import("qrcode");
        const image = await toDataURL(invitationUrl, { errorCorrectionLevel: "M", width: 360, margin: 4 });
        if (!controller.signal.aborted) setQr(image);
      } catch {
        if (!controller.signal.aborted) setNotice("Chưa hiển thị được hình QR. Bạn vẫn có thể dùng liên kết tham gia.");
      }
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure.status === 401 || failure.status === 403) { onAccessDenied?.(failure.status); return; }
      setError(failure.status === 404 ? "Không tìm thấy bàn. Hãy tải lại danh sách."
        : failure.status === 409 ? "Bàn không thể mở phiên khách lúc này. Hãy kiểm tra trạng thái bàn và thanh toán."
          : "Chưa xác nhận được phiên phục vụ. Hãy thử lại để lấy mã cho phiên hiện tại.");
    } finally {
      if (operation.current === controller) operation.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Đã sao chép liên kết mời.");
    } catch {
      copiedLink.current?.focus();
      copiedLink.current?.select();
      setNotice("Chọn và sao chép liên kết đang được bôi đen.");
    }
  }

  return <section className="table-guest-session" aria-labelledby="table-guest-session-title">
    <h3 id="table-guest-session-title">Phiên gọi món · {code}</h3>
    <p>Quản lý mở bàn và đưa mã cho khách đang ngồi tại bàn. Nếu bàn đã mở, thao tác này chỉ lấy mã mới.</p>
    {status !== "ACTIVE" && <p role="status">Bàn đang ngừng phục vụ.</p>}
    <button type="button" className="lecker-btn-gold" onClick={open} disabled={busy || status !== "ACTIVE"}>
      {busy ? "Đang chuẩn bị mã…" : "Mở phiên / lấy mã mời"}
    </button>
    {error && <p className="table-error" role="alert">{error}</p>}
    {invitation && <div className="table-guest-invite">
      {qr && <img className="table-guest-qr" src={qr} alt={"Mã QR tham gia bàn " + code} />}
      <p>Chỉ chia sẻ với khách tại bàn này. Hạn dùng mã: {formatExpiry.format(new Date(invitation.joinExpiresAt))}.</p>
      {localOnly && <p className="table-guest-local-note">
        Mã từ địa chỉ cục bộ chỉ mở được trên máy này. Để khách quét bằng điện thoại,
        hãy mở LECKER bằng địa chỉ mà điện thoại truy cập được rồi lấy mã lại.
      </p>}
      <label htmlFor="table-guest-link">Liên kết mời vào bàn</label>
      <input id="table-guest-link" ref={copiedLink} value={url} readOnly />
      <div className="table-preview-actions">
        <button type="button" className="lecker-btn-outline" onClick={copy}>Sao chép liên kết</button>
        <a href={url} target="_blank" rel="noopener noreferrer">Mở trang tham gia</a>
      </div>
    </div>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
