import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import AccountAvatar from "../layout/AccountAvatar.jsx";
import { AdminIcon } from "../layout/AdminChrome.jsx";
import {
  formatBirthday,
  formatSalary,
  GENDER_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
} from "./staffValidation.js";

export default function StaffDetailModal({ staff, isSelf, busy, onClose, onEdit }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  if (!staff) return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      className="lecker-detail-dialog"
      aria-labelledby="staff-detail-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <div className="lecker-detail-head">
        <div className="lecker-detail-identity">
          <div className="staff-detail-avatar">
            <AccountAvatar name={staff.fullName} url={staff.avatarUrl} />
          </div>
          <div style={{ minWidth: 0 }}>
            <span className="lecker-detail-eyebrow">Hồ sơ nhân sự</span>
            <h2 id="staff-detail-title">{staff.fullName}</h2>
            <div className="lecker-detail-sub">
              <span>@{staff.username}</span>
              {isSelf ? <span className="staff-self-pill" style={{ marginLeft: 0 }}>Bạn</span> : null}
              <span className={`staff-badge ${staff.role.toLowerCase()}`}>
                {ROLE_LABELS[staff.role] ?? staff.role}
              </span>
              <span className={`staff-badge ${staff.status.toLowerCase()}`}>
                {STATUS_LABELS[staff.status] ?? staff.status}
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          className="lecker-icon-btn"
          aria-label="Đóng chi tiết nhân viên"
          title="Đóng"
          onClick={onClose}
        >
          <AdminIcon name="close" size={16} />
        </button>
      </div>

      <h3 className="lecker-detail-section-title">Thông tin cá nhân & công việc</h3>
      <dl className="lecker-detail-grid" style={{ marginTop: 0 }}>
        <div className="lecker-detail-item">
          <dt className="lecker-detail-label">Tên tài khoản</dt>
          <dd className="lecker-detail-value" style={{ margin: 0 }}>{staff.username}</dd>
        </div>
        <div className="lecker-detail-item">
          <dt className="lecker-detail-label">Họ và tên</dt>
          <dd className="lecker-detail-value" style={{ margin: 0 }}>{staff.fullName}</dd>
        </div>
        <div className="lecker-detail-item">
          <dt className="lecker-detail-label">Email</dt>
          <dd className="lecker-detail-value" style={{ margin: 0 }}>{staff.email || "—"}</dd>
        </div>
        <div className="lecker-detail-item">
          <dt className="lecker-detail-label">Số điện thoại</dt>
          <dd className="lecker-detail-value" style={{ margin: 0 }}>{staff.phone || "—"}</dd>
        </div>
        <div className="lecker-detail-item">
          <dt className="lecker-detail-label">Giới tính</dt>
          <dd className="lecker-detail-value" style={{ margin: 0 }}>{GENDER_LABELS[staff.gender] ?? "Chưa cập nhật"}</dd>
        </div>
        <div className="lecker-detail-item">
          <dt className="lecker-detail-label">Ngày sinh</dt>
          <dd className="lecker-detail-value" style={{ margin: 0 }}>{formatBirthday(staff.birthday)}</dd>
        </div>
        <div className="lecker-detail-item">
          <dt className="lecker-detail-label">Mức lương</dt>
          <dd className="lecker-detail-value is-gold" style={{ margin: 0 }}>{formatSalary(staff.salary)}</dd>
        </div>
        <div className="lecker-detail-item">
          <dt className="lecker-detail-label">Vai trò</dt>
          <dd className="lecker-detail-value" style={{ margin: 0 }}>{ROLE_LABELS[staff.role] ?? staff.role}</dd>
        </div>
        <div className="lecker-detail-item is-full">
          <dt className="lecker-detail-label">Địa chỉ</dt>
          <dd className="lecker-detail-value" style={{ margin: 0 }}>{staff.address || "Chưa cập nhật"}</dd>
        </div>
      </dl>

      <div className="lecker-detail-footer">
        <button type="button" className="lecker-btn-outline" onClick={onClose}>
          Đóng
        </button>
        {onEdit ? (
          <button
            type="button"
            className="lecker-btn-gold"
            disabled={busy}
            onClick={() => {
              onClose();
              onEdit(staff);
            }}
          >
            <AdminIcon name="write" size={15} />
            <span>Chỉnh sửa hồ sơ</span>
          </button>
        ) : null}
      </div>
    </dialog>,
    document.body,
  );
}
