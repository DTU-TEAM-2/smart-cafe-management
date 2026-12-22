import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { AdminIcon } from "../layout/AdminChrome.jsx";
import { formatDateTime, vnd, billStatusLabels } from "./billingApi.js";

export default function BillDetailModal({ bill, onClose, canPrint }) {
  const modalRef = useRef(null);
  const receiptEligible = canPrint && bill.status === "PAID";

  useEffect(() => {
    const dialog = modalRef.current;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  return createPortal(
    <dialog ref={modalRef} className="billing-modal-content" data-receipt-print={receiptEligible ? "" : undefined} aria-labelledby="bill-detail-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === modalRef.current) onClose(); }}>
        <div className="receipt-print-only receipt-print-brand" aria-hidden="true">
          <div className="receipt-brand-name">LECKER</div>
          <div className="receipt-brand-sub">COFFEE CAFE · SPECIALTY ROASTERY</div>
          <div className="receipt-brand-info">295 Nguyễn Tất Thành, Hải Châu, Đà Nẵng</div>
          <div className="receipt-brand-info">Hotline: 0934 678 320</div>
          <div className="receipt-divider" />
          <div className="receipt-doc-title">HÓA ĐƠN THANH TOÁN</div>
          {bill.billCode ? <div className="receipt-doc-code">Số HĐ: {bill.billCode}</div> : null}
          <div className="receipt-divider" />
        </div>

        <div className="billing-modal-header">
          <div className="lecker-detail-identity">
            <div className="lecker-detail-photo-fallback" aria-hidden="true">
              <AdminIcon name="bills" size={24} />
            </div>
            <div style={{ minWidth: 0 }}>
              <span className="lecker-detail-eyebrow">Hóa đơn thanh toán</span>
              <h2 id="bill-detail-title">Chi tiết hóa đơn {bill.billCode ? `— ${bill.billCode}` : ""}</h2>
              <div className="lecker-detail-sub">
                <span className={`billing-status-badge ${bill.status.toLowerCase()}`}>
                  {billStatusLabels[bill.status] ?? bill.status}
                </span>
                {bill.tableCode ? <span>Bàn {bill.tableCode}</span> : null}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="lecker-icon-btn"
            onClick={onClose}
            aria-label="Đóng cửa sổ"
            title="Đóng"
          >
            <AdminIcon name="close" size={16} />
          </button>
        </div>

        <div className="billing-metadata-grid">
          <div className="billing-metadata-item">
            <span className="billing-metadata-label">Mã bàn & Tên bàn</span>
            <span className="billing-metadata-value">
              {bill.tableName || "—"}{bill.tableCode ? ` (${bill.tableCode})` : ""}
            </span>
          </div>
          <div className="billing-metadata-item">
            <span className="billing-metadata-label">Người lập</span>
            <span className="billing-metadata-value">{bill.creatorName || "—"}</span>
          </div>
          <div className="billing-metadata-item">
            <span className="billing-metadata-label">Mã phiên</span>
            <span className="billing-metadata-value">{bill.sessionCode || "—"}</span>
          </div>
          <div className="billing-metadata-item">
            <span className="billing-metadata-label">Trạng thái</span>
            <span className="billing-metadata-value">
              <span className={`billing-status-badge ${bill.status.toLowerCase()}`}>
                {billStatusLabels[bill.status] ?? bill.status}
              </span>
            </span>
          </div>
          <div className="billing-metadata-item">
            <span className="billing-metadata-label">Ngày tạo</span>
            <span className="billing-metadata-value">{formatDateTime(bill.createdAt)}</span>
          </div>
          <div className="billing-metadata-item">
            <span className="billing-metadata-label">Ngày thanh toán</span>
            <span className="billing-metadata-value">
              {bill.paidAt ? formatDateTime(bill.paidAt) : "Chưa thanh toán"}
            </span>
          </div>
        </div>

        <h3 className="lecker-detail-section-title">Danh sách món đã gọi</h3>
        <div className="billing-items-scroll" role="region" aria-label="Món trong hóa đơn" tabIndex={0}>
          <table className="billing-items-table">
            <colgroup><col /><col /><col /><col /></colgroup>
            <thead>
              <tr>
                <th scope="col">Tên món</th>
                <th scope="col">Số lượng</th>
                <th scope="col">Đơn giá</th>
                <th scope="col">Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              {bill.items?.map((item, idx) => (
                <tr key={item.orderItemId || idx}>
                  <th scope="row" style={{ fontWeight: 600 }}>
                    {item.itemName}
                    {item.itemCode && <span style={{ display: "block", fontSize: "11px", fontWeight: 400, color: "var(--muted)" }}>{item.itemCode}</span>}
                  </th>
                  <td>{item.quantity}</td>
                  <td>{vnd(item.unitPrice)}</td>
                  <td>{vnd(item.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="billing-modal-footer">
          <div className="billing-modal-total">
            <span>Tổng cộng:</span>
            <strong>{vnd(bill.totalAmount)}</strong>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
            {receiptEligible && (
              <button type="button" className="lecker-btn-outline" onClick={() => window.print()}>
                In hóa đơn (K80)
              </button>
            )}
            <button
              type="button"
              className="lecker-btn-gold"
              onClick={onClose}
            >
              Đóng
            </button>
          </div>
        </div>

        <div className="receipt-print-only receipt-print-footer" aria-hidden="true">
          <div className="receipt-divider" />
          <p><strong>Cảm ơn quý khách đã ghé LECKER!</strong></p>
          <p>Hẹn gặp lại quý khách · Wi-Fi: LECKER_CAFE</p>
        </div>
    </dialog>,
    document.body,
  );
}
