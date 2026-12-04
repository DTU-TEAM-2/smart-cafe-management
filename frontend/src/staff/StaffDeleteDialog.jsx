import { useEffect, useRef } from "react";
import { ROLE_LABELS } from "./staffValidation.js";

export default function StaffDeleteDialog({ target, pending, uncertain, error, onClose, onConfirm }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const previousFocus = document.activeElement;
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previousFocus?.isConnected) previousFocus.focus();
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

  return (
    <dialog
      ref={dialogRef}
      className="staff-dialog"
      aria-labelledby="staff-delete-title"
      aria-describedby="staff-delete-desc"
      onCancel={event => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      onKeyDown={trapFocus}
    >
      <h2 id="staff-delete-title">Xác nhận xóa nhân viên</h2>
      <p id="staff-delete-desc">
        Bạn có chắc chắn muốn xóa nhân viên <strong>{target.fullName}</strong> (<code>@{target.username}</code> ·{" "}
        {ROLE_LABELS[target.role] ?? target.role})?
      </p>
      <p className="staff-dialog-note">
        Hệ thống sẽ chuyển tài khoản sang trạng thái Ngừng hoạt động (INACTIVE) để ngăn đăng nhập mới và đồng thời bảo toàn toàn vẹn lịch sử hóa đơn, phiên phục vụ đã lập. Nhấn Hủy để giữ nguyên dữ liệu.
      </p>

      {error ? (
        <div className="staff-banner error" role="alert" style={{ marginTop: "14px", marginBottom: 0 }}>
          <span>{error}</span>
        </div>
      ) : null}

      {pending ? (
        <p role="status" style={{ marginTop: "12px", color: "#d5a953" }}>
          Đang xử lý yêu cầu xóa nhân viên…
        </p>
      ) : null}

      <div className="staff-dialog-actions">
        <button type="button" className="staff-button secondary" autoFocus disabled={pending} onClick={onClose}>
          Hủy
        </button>
        <button
          type="button"
          className="staff-button danger"
          disabled={pending || uncertain}
          onClick={onConfirm}
        >
          Xác nhận xóa
        </button>
      </div>
    </dialog>
  );
}
