import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { AdminIcon } from "../layout/AdminChrome.jsx";

export default function MenuDetailModal({ item, kind, formatPrice, busy, onClose, onEdit }) {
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

  if (!item) return null;
  const isItem = kind === "items";

  return createPortal(
    <dialog
      ref={dialogRef}
      className="lecker-detail-dialog"
      aria-labelledby="menu-detail-title"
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
          {isItem && item.imageUrl ? (
            <img className="lecker-detail-photo" src={item.imageUrl} alt={item.name} />
          ) : (
            <div className="lecker-detail-photo-fallback" aria-hidden="true">
              <AdminIcon name="menu" size={26} />
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <span className="lecker-detail-eyebrow">{isItem ? "Chi tiết món trong thực đơn" : "Chi tiết nhóm thực đơn"}</span>
            <h2 id="menu-detail-title">{item.name}</h2>
            <div className="lecker-detail-sub">
              <span>Mã: {item.code}</span>
              {isItem ? (
                <span className={`menu-status-pill ${item.available ? "is-available" : "is-out"}`}>
                  {item.available ? "Có sẵn" : "Hết món"}
                </span>
              ) : null}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="lecker-icon-btn"
          aria-label="Đóng chi tiết"
          title="Đóng"
          onClick={onClose}
        >
          <AdminIcon name="close" size={16} />
        </button>
      </div>

      <h3 className="lecker-detail-section-title">Thông tin cơ bản</h3>
      <dl className="lecker-detail-grid" style={{ marginTop: 0 }}>
        <div className="lecker-detail-item">
          <dt className="lecker-detail-label">{isItem ? "Mã món" : "Mã nhóm món"}</dt>
          <dd className="lecker-detail-value" style={{ margin: 0 }}>{item.code}</dd>
        </div>
        <div className="lecker-detail-item">
          <dt className="lecker-detail-label">{isItem ? "Tên món" : "Tên nhóm món"}</dt>
          <dd className="lecker-detail-value" style={{ margin: 0 }}>{item.name}</dd>
        </div>
        {isItem ? (
          <>
            <div className="lecker-detail-item">
              <dt className="lecker-detail-label">Danh mục</dt>
              <dd className="lecker-detail-value" style={{ margin: 0 }}>{item.categoryName || item.categoryCode || "—"}</dd>
            </div>
            <div className="lecker-detail-item">
              <dt className="lecker-detail-label">Đơn giá</dt>
              <dd className="lecker-detail-value is-gold" style={{ margin: 0 }}>{formatPrice(item.price)} VNĐ</dd>
            </div>
            <div className="lecker-detail-item is-full">
              <dt className="lecker-detail-label">Trạng thái phục vụ</dt>
              <dd className="lecker-detail-value" style={{ margin: 0 }}>{item.available ? "Đang phục vụ (Có sẵn)" : "Tạm hết món"}</dd>
            </div>
          </>
        ) : (
          <div className="lecker-detail-item is-full">
            <dt className="lecker-detail-label">Số món đang thuộc nhóm</dt>
            <dd className="lecker-detail-value is-gold" style={{ margin: 0 }}>{item.itemCount ?? 0} món</dd>
          </div>
        )}
      </dl>

      <h3 className="lecker-detail-section-title">Mô tả chi tiết</h3>
      <p className="lecker-detail-quote">{item.description || "Chưa có mô tả chi tiết cho mục này."}</p>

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
              onEdit(item);
            }}
          >
            <AdminIcon name="write" size={15} />
            <span>Chỉnh sửa</span>
          </button>
        ) : null}
      </div>
    </dialog>,
    document.body,
  );
}
