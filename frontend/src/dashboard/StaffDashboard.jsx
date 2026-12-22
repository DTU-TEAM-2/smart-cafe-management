import { useEffect, useState } from "react";
import { useAuth } from "../auth/useAuth.js";
import { billStatusLabels, formatDateTime, vnd } from "../billing/billingApi.js";
import AdminShell, { AdminIcon } from "../layout/AdminChrome.jsx";
import TableFloorGrid, { TableFloorLegend } from "../sales/TableFloorGrid.jsx";
import "../billing/billing.css";
import "../sales/sales.css";

let cachedStaffShift = null;

export default function StaffDashboard({ onNavigate, layout, expiryNotice }) {
  const { user, token, logout } = useAuth();
  const statsKey = user?.id ? `${user.id}:${user.role}` : null;
  const [shift, setShift] = useState(() => (cachedStaffShift?.key === statsKey ? cachedStaffShift.data : null));

  useEffect(() => {
    if (!user && !token) {
      onNavigate("#login");
    } else if (user && !["ADMIN", "STAFF"].includes(user.role)) {
      onNavigate("#top");
    }
  }, [user, token, onNavigate]);

  useEffect(() => {
    if (!token || !["ADMIN", "STAFF"].includes(user?.role)) {
      if (!token) {
        cachedStaffShift = null;
        setShift(null);
      }
      return;
    }
    let timer;
    const controller = new AbortController();
    const headers = { Authorization: `Bearer ${token}`, Accept: "application/json" };

    async function loadShift() {
      try {
        const [tablesRes, billsRes] = await Promise.all([
          fetch("/api/v1/sales/tables", { headers, signal: controller.signal, cache: "no-store" }),
          fetch("/api/v1/bills?page=0&size=5&sort=createdAt,desc", { headers, signal: controller.signal, cache: "no-store" }),
        ]);
        if (controller.signal.aborted) return;
        const tables = tablesRes.ok ? await tablesRes.json() : [];
        const billsPayload = billsRes.ok ? await billsRes.json() : null;
        const recentBills = Array.isArray(billsPayload?.content) ? billsPayload.content : [];
        if (!Array.isArray(tables)) return;

        const total = tables.length;
        const maintenance = tables.filter((t) => t.operationalStatus === "OUT_OF_SERVICE").length;
        const occupied = tables.filter((t) => t.operationalStatus !== "OUT_OF_SERVICE" && t.occupancy === "OCCUPIED").length;
        const empty = Math.max(0, total - maintenance - occupied);
        const pendingAlerts = tables.reduce(
          (sum, t) => sum + (t.pendingWaiterRequests || 0) + (t.submittedOrderItems || 0) + (t.pendingBillRequests || 0),
          0,
        );
        const nextData = { total, occupied, empty, maintenance, pendingAlerts, tables, recentBills };
        cachedStaffShift = { key: statsKey, data: nextData };
        setShift(nextData);
      } catch {
        // ignore transient refresh failures
      } finally {
        if (!controller.signal.aborted) {
          timer = window.setTimeout(loadShift, 10000);
        }
      }
    }

    void loadShift();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [token, user?.role, statsKey]);

  if (!user || !["ADMIN", "STAFF"].includes(user.role)) {
    return null;
  }

  function openTableInSale(tableId) {
    try {
      sessionStorage.setItem("lecker_sale_focus_table", String(tableId));
    } catch {
      // ignore storage failure
    }
    onNavigate("#sale");
  }

  const urgentTables = (shift?.tables || []).filter(
    (t) => (t.pendingWaiterRequests || 0) + (t.submittedOrderItems || 0) + (t.pendingBillRequests || 0) > 0,
  );

  const content = (
    <div style={{ minWidth: 0, display: "grid", gap: "18px" }}>
      <header className="lecker-dash-hero" style={{ marginBottom: 0 }}>
        <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
          <span className="lecker-dash-eyebrow">Không gian Vận hành · LECKER</span>
          <h1>Bảng Phục Vụ Ca Làm Việc</h1>
          <p>
            Xin chào, <strong>{user.fullName || layout?.account?.name || user.username}</strong> (@{user.username}) · Theo dõi trực tiếp sơ đồ bàn, yêu cầu khách và hóa đơn trong ca
          </p>
        </div>
        <div className="lecker-dash-actions">
          <a href="#sale" className="lecker-btn-gold">
            <AdminIcon name="sales" size={16} />
            <span>Mở bán hàng theo bàn</span>
          </a>
          <a href="#bills" className="lecker-btn-outline">
            <AdminIcon name="bills" size={15} />
            <span>Danh sách hóa đơn</span>
          </a>
          <button
            type="button"
            className="lecker-btn-outline"
            onClick={async () => {
              await logout();
              onNavigate("#login");
            }}
          >
            Đăng xuất
          </button>
        </div>
      </header>

      {shift && (
        <section className="lecker-kpi-grid" style={{ marginBottom: 0 }} aria-label="Tổng quan bàn phục vụ">
          <div className="lecker-kpi-card">
            <span className="lecker-kpi-icon">
              <AdminIcon name="table" size={20} />
            </span>
            <div className="lecker-kpi-meta">
              <span className="lecker-kpi-label">Tổng số bàn</span>
              <strong className="lecker-kpi-value">{shift.total}</strong>
              <span className="lecker-kpi-sub">
                {shift.occupied} có khách · {shift.empty} trống
              </span>
            </div>
          </div>
          <div className="lecker-kpi-card">
            <span className="lecker-kpi-icon is-amber">
              <AdminIcon name="sales" size={20} />
            </span>
            <div className="lecker-kpi-meta">
              <span className="lecker-kpi-label">Đang phục vụ</span>
              <strong className="lecker-kpi-value">{shift.occupied}</strong>
              <span className="lecker-kpi-sub">Phiên bàn đang mở</span>
            </div>
          </div>
          <div className="lecker-kpi-card">
            <span className="lecker-kpi-icon is-green">
              <AdminIcon name="table" size={20} />
            </span>
            <div className="lecker-kpi-meta">
              <span className="lecker-kpi-label">Bàn trống</span>
              <strong className="lecker-kpi-value">{shift.empty}</strong>
              <span className="lecker-kpi-sub">Sẵn sàng đón khách</span>
            </div>
          </div>
          <div className="lecker-kpi-card">
            <span className="lecker-kpi-icon is-red">
              <AdminIcon name="bell" size={20} />
            </span>
            <div className="lecker-kpi-meta">
              <span className="lecker-kpi-label">Yêu cầu chờ xử lý</span>
              <strong className="lecker-kpi-value">{shift.pendingAlerts}</strong>
              <span className="lecker-kpi-sub">Món mới & gọi phục vụ</span>
            </div>
          </div>
        </section>
      )}

      {/* Urgent Requests Strip */}
      {shift && (
        <section className="lecker-chart-card" aria-labelledby="staff-urgent-title">
          <div className="lecker-chart-card-head">
            <div className="lecker-chart-title-group">
              <h3 id="staff-urgent-title">Bàn cần phục vụ ngay</h3>
              <span className="lecker-chart-period-badge">
                {urgentTables.length > 0 ? `${urgentTables.length} bàn có tín hiệu` : "Ổn định"}
              </span>
            </div>
            <a href="#sale" className="lecker-mini-toggle" style={{ textDecoration: "none" }}>
              Mở toàn bộ sơ đồ →
            </a>
          </div>
          {urgentTables.length === 0 ? (
            <p className="lecker-detail-note" style={{ marginTop: 0 }}>
              Hiện chưa có tín hiệu gọi món mới hay yêu cầu phục vụ nào đang chờ xử lý.
            </p>
          ) : (
            <div className="sale-urgent-list">
              {urgentTables.map((t) => (
                <div key={t.id} className="sale-urgent-item">
                  <div className="sale-urgent-info">
                    <strong>{t.name} ({t.code})</strong>
                    <div className="sale-table-badges" style={{ marginTop: 4 }}>
                      {t.pendingWaiterRequests > 0 && <small className="sale-badge alert">Gọi phục vụ ({t.pendingWaiterRequests})</small>}
                      {t.submittedOrderItems > 0 && <small className="sale-badge alert">Có món mới ({t.submittedOrderItems})</small>}
                      {t.pendingBillRequests > 0 && <small className="sale-badge bill">Yêu cầu thanh toán</small>}
                    </div>
                  </div>
                  <button type="button" className="lecker-btn-gold" onClick={() => openTableInSale(t.id)}>
                    <span>Xử lý bàn này</span>
                    <AdminIcon name="arrowRight" size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Live Floor Plan Preview */}
      {shift?.tables && (
        <section className="lecker-chart-card" aria-labelledby="staff-floor-title">
          <div className="lecker-chart-card-head">
            <div className="lecker-chart-title-group">
              <h3 id="staff-floor-title">Sơ đồ bàn trực tiếp</h3>
              <span className="lecker-chart-period-badge">Bấm vào bàn để xử lý đơn ngay</span>
            </div>
            <span>Tự làm mới mỗi 10 giây</span>
          </div>
          <TableFloorLegend tables={shift.tables} />
          <TableFloorGrid tables={shift.tables} onSelectTable={openTableInSale} />
        </section>
      )}

      {/* Recent Bills Table */}
      {shift?.recentBills && (
        <section className="lecker-chart-card" aria-labelledby="staff-bills-title">
          <div className="lecker-chart-card-head">
            <h3 id="staff-bills-title">Hóa đơn gần đây</h3>
            <a href="#bills" className="lecker-mini-toggle" style={{ textDecoration: "none" }}>
              Xem tất cả hóa đơn →
            </a>
          </div>
          {shift.recentBills.length === 0 ? (
            <p className="lecker-chart-empty">Chưa có hóa đơn nào trong ca.</p>
          ) : (
            <div className="mfilm-table-wrapper">
              <div className="mfilm-table-container">
                <div className="mfilm-table-scroll">
                  <table className="mfilm-table">
                    <thead>
                      <tr>
                        <th scope="col">Mã hóa đơn</th>
                        <th scope="col">Bàn</th>
                        <th scope="col">Thời gian</th>
                        <th scope="col">Tổng tiền</th>
                        <th scope="col">Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shift.recentBills.map((bill) => (
                        <tr key={bill.id}>
                          <th scope="row" style={{ color: "#fae2a3", fontWeight: 700 }}>{bill.billCode}</th>
                          <td>{bill.tableName || bill.tableCode || "—"}</td>
                          <td style={{ color: "#c5b5a2" }}>{formatDateTime(bill.createdAt)}</td>
                          <td style={{ color: "#f3cc7b", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{vnd(bill.totalAmount)}</td>
                          <td>
                            <span className={`billing-status-badge ${(bill.status || "").toLowerCase()}`}>
                              {billStatusLabels[bill.status] ?? bill.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );

  if (layout) {
    return (
      <AdminShell
        role={user.role}
        activeHref={user.role === "ADMIN" ? "#admin" : "#staff"}
        layout={layout}
        expiryNotice={expiryNotice}
        backHref={user.role === "ADMIN" ? "#admin" : "#staff"}
        backLabel={user.role === "ADMIN" ? "Quay lại quản trị" : "Quay lại không gian nhân viên"}
        crumbs={[{ label: "Bảng phục vụ nhân viên" }]}
      >
        {content}
      </AdminShell>
    );
  }

  return (
    <div style={{ maxWidth: "1200px", margin: "0 auto", padding: "32px 24px", minHeight: "80vh" }}>
      {content}
    </div>
  );
}
