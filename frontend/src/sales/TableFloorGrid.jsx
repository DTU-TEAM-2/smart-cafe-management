import { AdminIcon } from "../layout/AdminChrome.jsx";

const STATE_META = {
  occupied: {
    label: "Đang phục vụ",
    idleHint: "Đang dùng bữa",
    cta: "Xem đơn bàn",
  },
  empty: {
    label: "Bàn trống",
    idleHint: "Sẵn sàng đón khách",
    cta: "Mở bàn & tạo QR",
  },
  maintenance: {
    label: "Bảo trì",
    idleHint: "Tạm ngừng phục vụ",
    cta: "Kiểm tra bàn",
  },
};

export function getTableFloorState(item) {
  if (item.operationalStatus === "OUT_OF_SERVICE") return "maintenance";
  if (item.occupancy === "OCCUPIED") return "occupied";
  return "empty";
}

export function TableFloorLegend({ tables = [] }) {
  let occupied = 0;
  let empty = 0;
  let maintenance = 0;
  let alertCount = 0;

  for (const item of tables) {
    const state = getTableFloorState(item);
    if (state === "occupied") occupied += 1;
    else if (state === "empty") empty += 1;
    else maintenance += 1;

    if ((item.pendingWaiterRequests || 0) + (item.submittedOrderItems || 0) + (item.pendingBillRequests || 0) > 0) {
      alertCount += 1;
    }
  }

  return (
    <div className="sale-floor-legend" aria-label="Chú thích trạng thái bàn">
      <span className="sale-legend-pill is-occupied">
        <span className="sale-status-dot occupied" aria-hidden="true" />
        <span>Đang phục vụ ({occupied})</span>
      </span>
      <span className="sale-legend-pill is-empty">
        <span className="sale-status-dot empty" aria-hidden="true" />
        <span>Trống ({empty})</span>
      </span>
      {maintenance > 0 && (
        <span className="sale-legend-pill is-maintenance">
          <span className="sale-status-dot maintenance" aria-hidden="true" />
          <span>Bảo trì ({maintenance})</span>
        </span>
      )}
      {alertCount > 0 && (
        <span className="sale-legend-pill is-alert">
          <span className="sale-status-dot alert" aria-hidden="true" />
          <span>Cần xử lý ({alertCount})</span>
        </span>
      )}
    </div>
  );
}

export default function TableFloorGrid({ tables = [], onSelectTable, emptyMessage = "Chưa có bàn nào." }) {
  if (!tables.length) {
    return <p className="sale-muted">{emptyMessage}</p>;
  }

  return (
    <div className="sale-grid">
      {tables.map((item) => {
        const state = getTableFloorState(item);
        const meta = STATE_META[state];
        const waiterCount = item.pendingWaiterRequests || 0;
        const orderCount = item.submittedOrderItems || 0;
        const billCount = item.pendingBillRequests || 0;
        const hasAlert = waiterCount + orderCount + billCount > 0;

        const visualTone = hasAlert ? "alert" : state;

        return (
          <button
            key={item.id}
            type="button"
            className={`sale-table-card ${state}${hasAlert ? " has-alert" : ""}`}
            onClick={() => onSelectTable(item.id)}
          >
            <div className="sale-table-card-top">
              <div className="sale-table-identity">
                <span className={`sale-table-icon ${visualTone}`} aria-hidden="true">
                  <AdminIcon name="table" size={18} />
                </span>
                <div className="sale-table-heading">
                  <strong>{item.name}</strong>
                  <span className="sale-table-code">{item.code}</span>
                </div>
              </div>
              <span className={`sale-table-status-pill ${visualTone}`}>
                <span className={`sale-status-dot ${visualTone}`} aria-hidden="true" />
                <span>{hasAlert ? "Cần xử lý" : meta.label}</span>
              </span>
            </div>

            <div className="sale-table-body">
              {hasAlert ? (
                <div className="sale-table-badges">
                  {orderCount > 0 && (
                    <small className="sale-badge order">
                      Có món mới{orderCount > 1 ? ` (${orderCount})` : ""}
                    </small>
                  )}
                  {waiterCount > 0 && (
                    <small className="sale-badge alert">
                      Gọi phục vụ{waiterCount > 1 ? ` (${waiterCount})` : ""}
                    </small>
                  )}
                  {billCount > 0 && <small className="sale-badge bill">Yêu cầu thanh toán</small>}
                </div>
              ) : (
                <p className="sale-table-note">{meta.idleHint}</p>
              )}
            </div>

            <div className="sale-table-footer">
              <span className={`sale-table-cta${hasAlert ? " is-urgent" : ""}`}>
                {hasAlert ? "Xử lý yêu cầu ngay" : meta.cta}
              </span>
              <span className="sale-table-arrow" aria-hidden="true">
                <AdminIcon name="arrowRight" size={14} />
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
