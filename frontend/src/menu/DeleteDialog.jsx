import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AdminIcon } from '../layout/AdminChrome.jsx';

export default function DeleteDialog({ target, kind, itemCount, preview = true, pending, uncertain, error, onClose, onConfirm, onCheck }) {
  const dialog = useRef(null);
  const cancel = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const element = dialog.current;
    if (!element.open) element.showModal();
    cancel.current?.focus();
    return () => {
      if (element.open) element.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
      else document.querySelector('h1')?.focus();
    };
  }, []);
  function keepFocus(event) {
    if (event.key !== 'Tab') return;
    const buttons = [...dialog.current.querySelectorAll('button:not(:disabled)')];
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (!first) return;
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  return createPortal(
    <dialog
      ref={dialog}
      className="lecker-detail-dialog is-compact is-danger"
      aria-labelledby="delete-title"
      aria-describedby="delete-description"
      onCancel={event => { event.preventDefault(); if (!pending) onClose(); }}
      onClick={event => { if (event.target === dialog.current && !pending) onClose(); }}
      onKeyDown={keepFocus}
    >
      <div className="lecker-detail-head">
        <div className="lecker-detail-identity">
          <div className="lecker-detail-photo-fallback is-danger" aria-hidden="true">
            <AdminIcon name="trash" size={22} />
          </div>
          <div style={{ minWidth: 0 }}>
            <span className="lecker-detail-eyebrow">Xác nhận xóa</span>
            <h2 id="delete-title">Xóa {kind === 'items' ? 'món' : 'nhóm món'}?</h2>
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
      <p id="delete-description" className="mfilm-bulk-body">
        Bạn có chắc muốn ẩn <strong>{target.name}</strong> khỏi {preview ? 'danh sách minh họa' : 'thực đơn'}?
        {kind === 'categories' ? ` ${itemCount} món đang hoạt động thuộc nhóm cũng sẽ bị ẩn.` : ''}
      </p>
      {error ? (
        <div className="staff-banner error" role="alert" style={{ marginTop: 14, marginBottom: 0 }}>
          <span>{error}</span>
        </div>
      ) : null}
      {pending ? <p role="status" style={{ marginTop: 12, color: '#f4d386', fontSize: 13 }}>Đang cập nhật thực đơn…</p> : null}
      {uncertain ? (
        <div style={{ marginTop: 12 }}>
          <button type="button" className="lecker-btn-outline" disabled={pending} onClick={onCheck}>Kiểm tra kết quả xóa</button>
        </div>
      ) : null}
      <div className="lecker-detail-footer">
        <button type="button" className="lecker-btn-outline" ref={cancel} disabled={pending} onClick={onClose}>Hủy</button>
        <button type="button" className="lecker-btn-danger" disabled={pending || uncertain} onClick={onConfirm}>
          <AdminIcon name="trash" size={15} />
          <span>{pending ? 'Đang xóa…' : 'Xác nhận xóa'}</span>
        </button>
      </div>
    </dialog>,
    document.body,
  );
}
