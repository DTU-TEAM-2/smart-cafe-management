import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { AdminIcon } from "../layout/AdminChrome.jsx";
import { ROLE_LABELS } from "./staffValidation.js";

export default function StaffDeleteDialog({ target, pending, uncertain, error, onClose, onConfirm }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const previousFocus = document.activeElement;
    const dialog = dialogRef.current;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
      else document.querySelector("h1")?.focus();
    };
  }, []);

  function trapFocus(event) {
    if (event.key !== "Tab") return;
    const buttons = [...dialogRef.current.querySelectorAll("button:not(:disabled)")];
    if (buttons.length === 0) return;
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return createPortal(
    <dialog
      ref={dialogRef}
      className="lecker-detail-dialog is-compact is-danger"
      aria-labelledby="staff-delete-title"
      aria-describedby="staff-delete-desc"
      onCancel={event => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      onClick={event => {
        if (event.target === dialogRef.current && !pending) onClose();
      }}
      onKeyDown={trapFocus}
    >
      <div className="lecker-detail-head">
        <div className="lecker-detail-identity">
          <div className="lecker-detail-photo-fallback is-danger" aria-hidden="true">
            <AdminIcon name="trash" size={22} />
          </div>
          <div style={{ minWidth: 0 }}>
            <span className="lecker-detail-eyebrow">Xác nhận xóa</span>
            <h2 id="staff-delete-title">Xóa nhân viên?</h2>
          </div>
        </div>
        <button
          type="button"
          className="lecker-icon-btn"
          aria-label="Đóng"
          disabled={pending}
          onClick={onClose}
        >
          <AdminIcon name="close" size={16} />
        </button>
      </div>

      <p id="staff-delete-desc" className="mfilm-bulk-body">
        Bạn có chắc chắn muốn xóa nhân viên <strong>{target.fullName}</strong> (<code>@{target.username}</code> ·{" "}
        {ROLE_LABELS[target.role] ?? target.role})?
      </p>
      <p className="lecker-detail-note">
        Hệ thống sẽ chuyển tài khoản sang trạng thái Ngừng hoạt động để ngăn đăng nhập mới và đồng thời bảo toàn toàn vẹn lịch sử hóa đơn, phiên phục vụ đã lập.
      </p>

      {error ? (
        <div className="staff-banner error" role="alert" style={{ marginTop: "14px", marginBottom: 0 }}>
          <span>{error}</span>
        </div>
      ) : null}

      {pending ? (
        <p role="status" style={{ marginTop: "12px", color: "#f4d386", fontSize: "13px" }}>
          Đang xử lý yêu cầu xóa nhân viên…
        </p>
      ) : null}

      <div className="lecker-detail-footer">
        <button type="button" className="lecker-btn-outline" autoFocus disabled={pending} onClick={onClose}>
          Hủy
        </button>
        <button
          type="button"
          className="lecker-btn-danger"
          disabled={pending || uncertain}
          onClick={onConfirm}
        >
          <AdminIcon name="trash" size={15} />
          <span>{pending ? "Đang xóa…" : "Xác nhận xóa"}</span>
        </button>
      </div>
    </dialog>,
    document.body,
  );
}
