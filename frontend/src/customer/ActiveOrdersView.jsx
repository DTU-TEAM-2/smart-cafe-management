import { useState, useEffect, useRef } from "react";
import { useCustomer, formatVnd } from "./CustomerContext.jsx";
import { updateOrderItem, cancelOrderItem, fetchCsrfToken, fetchOrder } from "./customerApi.js";
import { guestSessionClosedReason, readCustomerSession } from "./customerSession.js";
import OrderResultModal from "./OrderResultModal.jsx";
import CustomerDialog from "./CustomerDialog.jsx";

export default function ActiveOrdersView({ onNavigateMenu }) {
  const { orders, session, sessionClosedReason, endGuestSession, replacePlacedBatch } = useCustomer();
  const ordersHeadingRef = useRef(null);
  const [now, setNow] = useState(Date.now());
  const [editingItem, setEditingItem] = useState(null); // { batchId, item, newQuantity }
  const [cancellingItem, setCancellingItem] = useState(null); // { batchId, item }
  const [actionError, setActionError] = useState(null);
  const [submittingAction, setSubmittingAction] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [unverifiedBatches, setUnverifiedBatches] = useState([]);

  const batchIds = orders.map((batch) => batch.id).join(",");
  useEffect(() => {
    if (!batchIds || !session?.token || sessionClosedReason) return;
    let active = true;
    setRefreshing(true);
    setUnverifiedBatches(batchIds.split(","));
    Promise.all(batchIds.split(",").map(async (batchId) => {
      const fresh = await fetchOrder({ ...session, batchId });
      if (active) {
        replacePlacedBatch(fresh);
        setUnverifiedBatches((prev) => prev.filter((id) => id !== batchId));
      }
    })).catch((err) => {
      if (active && err.guestSessionEnded) endGuestSession();
      else if (active) setActionError(err.message);
    }).finally(() => {
      if (active) setRefreshing(false);
    });
    return () => { active = false; };
  }, [batchIds, session, sessionClosedReason, endGuestSession, replacePlacedBatch]);

  async function refreshOrders() {
    if (sessionClosedReason || guestSessionClosedReason(session)) return;
    setRefreshing(true);
    setActionError(null);
    try {
      await Promise.all(orders.map(async (batch) => {
        replacePlacedBatch(await fetchOrder({ ...session, batchId: batch.id }));
      }));
      setEditingItem(null);
      setCancellingItem(null);
      setUnverifiedBatches([]);
    } catch (err) {
      if (err.guestSessionEnded) endGuestSession();
      else setActionError(err.message);
    } finally {
      setRefreshing(false);
    }
  }

  async function recoverBatch(batchId, error) {
    if (error.guestSessionEnded) {
      endGuestSession();
      setEditingItem(null);
      setCancellingItem(null);
      return;
    }
    try {
      replacePlacedBatch(await fetchOrder({ ...session, batchId }));
      setEditingItem(null);
      setCancellingItem(null);
      setActionError("Đã tải trạng thái mới nhất. Vui lòng kiểm tra đơn trước khi thao tác tiếp.");
    } catch (err) {
      if (err.guestSessionEnded) {
        endGuestSession();
        setEditingItem(null);
        setCancellingItem(null);
        return;
      }
      setUnverifiedBatches((prev) => [...new Set([...prev, String(batchId)])]);
      setEditingItem(null);
      setCancellingItem(null);
      setActionError(`${error.message} Chưa thể xác minh kết quả. Hãy tải lại đơn khi có kết nối.`);
    }
  }

  // Live timer tick every 1000ms
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const hasOrders = orders.length > 0;

  function getRemainingSeconds(editableUntil, createdAt, editableClientDeadline) {
    let targetTime = 0;
    if (Number.isFinite(editableClientDeadline)) {
      targetTime = editableClientDeadline;
    } else if (editableUntil) {
      targetTime = new Date(editableUntil).getTime();
    } else if (createdAt) {
      targetTime = new Date(createdAt).getTime() + 180 * 1000;
    }
    if (!targetTime) return 0;
    const diff = Math.floor((targetTime - now) / 1000);
    return diff > 0 ? diff : 0;
  }

  function formatCountdown(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }

  function dismissEditingSheet() {
    if (submittingAction) return;
    setEditingItem(null);
    setActionError(null);
  }

  function dismissCancellingSheet() {
    if (submittingAction) return;
    setCancellingItem(null);
    setActionError(null);
  }

  async function handleConfirmEdit() {
    if (!editingItem || submittingAction || sessionClosedReason || guestSessionClosedReason(session)) return;
    setSubmittingAction(true);
    setActionError(null);

    try {
      const csrf = await fetchCsrfToken();
      if (guestSessionClosedReason(readCustomerSession()) || guestSessionClosedReason(session)) return;
      const updated = await updateOrderItem({
        sessionId: session.sessionId,
        token: session.token,
        itemId: editingItem.item.id || editingItem.item.menuItemId,
        quantity: editingItem.newQuantity,
        expectedVersion: editingItem.item.version ?? 0,
        csrf,
      });

      replacePlacedBatch(updated);
      setEditingItem(null);
    } catch (err) {
      await recoverBatch(editingItem.batchId, err);
    } finally {
      setSubmittingAction(false);
    }
  }

  async function handleConfirmCancel() {
    if (!cancellingItem || submittingAction || sessionClosedReason || guestSessionClosedReason(session)) return;
    setSubmittingAction(true);
    setActionError(null);

    try {
      const csrf = await fetchCsrfToken();
      if (guestSessionClosedReason(readCustomerSession()) || guestSessionClosedReason(session)) return;
      const updated = await cancelOrderItem({
        sessionId: session.sessionId,
        token: session.token,
        itemId: cancellingItem.item.id || cancellingItem.item.menuItemId,
        expectedVersion: cancellingItem.item.version ?? 0,
        csrf,
      });

      replacePlacedBatch(updated);
      setCancellingItem(null);
    } catch (err) {
      await recoverBatch(cancellingItem.batchId, err);
    } finally {
      setSubmittingAction(false);
    }
  }

  return (
    <div className="c-content c-content-narrow">
      <h1 className="c-title" ref={ordersHeadingRef} tabIndex={-1}>Đơn hàng của bạn</h1>
      <p className="c-subtitle">
        {hasOrders
          ? sessionClosedReason ? "Bản lưu trên thiết bị. Hãy nhờ nhân viên kiểm tra tình trạng đơn."
            : "Danh sách các món đã gửi tới quầy bar trong phiên phục vụ này"
          : "Chưa có đơn món nào được gửi"}
      </p>
      {hasOrders && !sessionClosedReason && <button type="button" className="c-btn-icon" onClick={refreshOrders} disabled={refreshing || submittingAction}>
        {refreshing ? "ĐANG TẢI LẠI..." : "TẢI LẠI ĐƠN"}
      </button>}

      {/* Empty State */}
      {!hasOrders && (
        <div className="c-empty-state">
          <svg className="c-empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
            <polyline points="10 9 9 9 8 9" />
          </svg>
          <h2 className="c-title" style={{ fontSize: "18px" }}>Chưa có đơn món</h2>
          <p className="c-subtitle">Các món bạn gửi từ giỏ hàng sẽ xuất hiện tại đây.</p>
          <button
            type="button"
            className="c-btn-primary"
            style={{ maxWidth: "200px", marginTop: "12px" }}
            onClick={onNavigateMenu}
          >
            CHỌN MÓN NGAY
          </button>
        </div>
      )}

      {/* Orders List */}
      {hasOrders && (
        <div>
          {orders.map((batch, index) => {
            const batchId = batch.id || `Batch-${index + 1}`;
            const remaining = getRemainingSeconds(batch.editableUntil, batch.createdAt, batch.editableClientDeadline);
            const isEditable = !sessionClosedReason && remaining > 0;

            return (
              <div key={batchId} className="c-order-batch">
                <div className="c-batch-header">
                  <div>
                    <span className="c-batch-id">Đơn #{batchId}</span>
                    <div style={{ fontSize: "11px", color: "#8c7e70", marginTop: "2px" }}>
                      Tổng: <strong style={{ color: "#f1bf77" }}>{formatVnd(batch.totalAmount)}</strong>
                    </div>
                  </div>

                  {isEditable ? (
                    <div className="c-timer-badge">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="10" />
                        <polyline points="12 6 12 12 16 14" />
                      </svg>
                      <span>Sửa/hủy: {formatCountdown(remaining)}</span>
                    </div>
                  ) : (
                    <div className="c-timer-badge expired">
                      <span>{sessionClosedReason ? "Đã lưu" : "Đang chế biến"}</span>
                    </div>
                  )}
                </div>

                {/* Items in this batch */}
                <div>
                  {(batch.items || []).map((it) => {
                    const status = it.status || "SUBMITTED";
                    const isItemEditable = isEditable && status === "SUBMITTED";

                    return (
                      <div key={it.id || it.menuItemId} className="c-order-item-row">
                        <div>
                          <div style={{ fontSize: "14px", fontWeight: "600", color: "#f4ede2" }}>
                            {it.name || `Món #${it.menuItemId}`}
                          </div>
                          <div style={{ fontSize: "12px", color: "#b9aa98" }}>
                            Số lượng: <strong>{it.quantity}</strong> • {formatVnd(it.unitPrice)}
                          </div>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <span className={`c-item-status-badge c-status-${status}`}>
                            {status === "SUBMITTED"
                              ? "Đã gửi"
                              : status === "PREPARING"
                              ? "Đang làm"
                              : status === "SERVED"
                              ? "Đã phục vụ"
                              : status === "CANCELLED"
                              ? "Đã hủy"
                              : status}
                          </span>

                          {isItemEditable && !refreshing && !unverifiedBatches.includes(String(batchId)) && (
                            <>
                              <button
                                type="button"
                                className="c-btn-icon"
                                title="Sửa số lượng"
                                aria-label={`Sửa số lượng ${it.name}`}
                                onClick={() =>
                                  setEditingItem({
                                    batchId,
                                    item: it,
                                    newQuantity: it.quantity,
                                  })
                                }
                                style={{ color: "#d5a953" }}
                              >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                                </svg>
                              </button>

                              <button
                                type="button"
                                className="c-btn-icon"
                                title="Hủy món"
                                aria-label={`Hủy món ${it.name}`}
                                onClick={() =>
                                  setCancellingItem({
                                    batchId,
                                    item: it,
                                  })
                                }
                                style={{ color: "#ff6b6b" }}
                              >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <circle cx="12" cy="12" r="10" />
                                  <line x1="15" y1="9" x2="9" y2="15" />
                                  <line x1="9" y1="9" x2="15" y2="15" />
                                </svg>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Quantity Modal */}
      {editingItem && !sessionClosedReason && (
        <CustomerDialog radius={16} busy={submittingAction} fallbackFocusRef={ordersHeadingRef}
          onDismiss={dismissEditingSheet}>
          {({ id, dismissRef }) => <>
            <h2 id={id + "-title"} className="c-title" style={{ fontSize: "18px" }}>Chỉnh sửa số lượng</h2>
            <p id={id + "-detail"} className="c-subtitle">
              Món: <strong>{editingItem.item.name}</strong>
            </p>

            <div className="c-stepper">
              <button
                type="button"
                className="c-stepper-btn"
                aria-label="Giảm số lượng"
                onClick={() =>
                  setEditingItem((prev) => ({
                    ...prev,
                    newQuantity: Math.max(1, prev.newQuantity - 1),
                  }))
                }
                disabled={editingItem.newQuantity <= 1}
              >
                -
              </button>
              <span className="c-stepper-value">{editingItem.newQuantity}</span>
              <button
                type="button"
                className="c-stepper-btn"
                aria-label="Tăng số lượng"
                onClick={() =>
                  setEditingItem((prev) => ({
                    ...prev,
                    newQuantity: prev.newQuantity + 1,
                  }))
                }
              >
                +
              </button>
            </div>

            {actionError && (
              <div role="alert" style={{ color: "#ff8b8b", fontSize: "12px", marginBottom: "12px" }}>
                {actionError}
              </div>
            )}

            <div style={{ display: "flex", gap: "10px", marginTop: "16px" }}>
              <button
                type="button"
                className="c-btn-icon"
                style={{ flex: 1, height: "44px", border: "1px solid #3d3128" }}
                ref={dismissRef}
                disabled={submittingAction}
                onClick={dismissEditingSheet}
              >
                HỦY BỎ
              </button>
              <button
                type="button"
                className="c-btn-primary"
                style={{ flex: 2 }}
                onClick={handleConfirmEdit}
                disabled={submittingAction}
              >
                {submittingAction ? "ĐANG LƯU..." : "CẬP NHẬT"}
              </button>
            </div>
          </>}
        </CustomerDialog>
      )}

      {/* Cancel Item Modal */}
      {cancellingItem && !sessionClosedReason && (
        <CustomerDialog radius={16} busy={submittingAction} fallbackFocusRef={ordersHeadingRef}
          onDismiss={dismissCancellingSheet}>
          {({ id, dismissRef }) => <>
            <h2 id={id + "-title"} className="c-title" style={{ fontSize: "18px", color: "#ff6b6b" }}>Xác nhận hủy món</h2>
            <p id={id + "-detail"} className="c-subtitle">
              Bạn có chắc chắn muốn hủy <strong>{cancellingItem.item.name}</strong> (SL: {cancellingItem.item.quantity}) khỏi đơn đặt không?
            </p>

            {actionError && (
              <div role="alert" style={{ color: "#ff8b8b", fontSize: "12px", marginBottom: "12px" }}>
                {actionError}
              </div>
            )}

            <div style={{ display: "flex", gap: "10px", marginTop: "16px" }}>
              <button
                type="button"
                className="c-btn-icon"
                style={{ flex: 1, height: "44px", border: "1px solid #3d3128" }}
                ref={dismissRef}
                disabled={submittingAction}
                onClick={dismissCancellingSheet}
              >
                GIỮ LẠI
              </button>
              <button
                type="button"
                className="c-btn-primary"
                style={{ flex: 2, background: "#e74c3c", color: "#fff" }}
                onClick={handleConfirmCancel}
                disabled={submittingAction}
              >
                {submittingAction ? "ĐANG HỦY..." : "XÁC NHẬN HỦY"}
              </button>
            </div>
          </>}
        </CustomerDialog>
      )}

      {/* Action General Error Modal */}
      {actionError && !editingItem && !cancellingItem && (
        <OrderResultModal
          status="failure"
          title="Thao tác không thành công"
          detail={actionError}
          onClose={() => setActionError(null)}
        />
      )}
    </div>
  );
}
