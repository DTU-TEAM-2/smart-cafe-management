import { useEffect, useLayoutEffect, useRef, useState } from "react";
import IncomePanel, { LoadState } from "./IncomePanel.jsx";
import { postSales, readApi, useSalesResource, vnd } from "./salesApi.js";
import { checkedBillSnapshot, checkedPaymentAmount, clearConfirmedPayment, clearRejectedPayment, normalizePaymentReference,
  paymentAttemptKey, persistPaymentAttempt, readPaymentAttempt, verifiedPaymentBill } from "./paymentAttempt.js";
import AdminShell, { AdminIcon } from "../layout/AdminChrome.jsx";
import { AdminSearchBar, matchesAnyViField } from "../layout/AdminTableKit.jsx";
import TableGuestSession from "../tables/TableGuestSession.jsx";
import TableFloorGrid, { TableFloorLegend } from "./TableFloorGrid.jsx";
import { navigateHash, replaceHash, useHashRoute } from "../utils/hashNavigation.js";
import "./sales.css";

function parseSaleTableId(hash) {
  const match = /^#sale\/table\/([^/?#]+)$/.exec(hash || "");
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export default function SalesWorkspace({ account, identityStatus, authorization, credentials, income, retryIdentity, layout, expiryNotice }) {
  const isAdmin = account?.role === "ADMIN";
  const allowed = isAdmin || account?.role === "STAFF";
  const hash = useHashRoute();
  const selected = income ? null : parseSaleTableId(hash);
  const setSelected = (nextId) => {
    if (nextId === null || nextId === undefined || nextId === "") {
      navigateHash("#sale");
    } else {
      navigateHash(`#sale/table/${encodeURIComponent(String(nextId))}`);
    }
  };
  useEffect(() => {
    if (income || selected) return;
    try {
      const saved = sessionStorage.getItem("lecker_sale_focus_table");
      if (saved) {
        sessionStorage.removeItem("lecker_sale_focus_table");
        replaceHash(`#sale/table/${encodeURIComponent(saved)}`);
      }
    } catch {
      // ignore storage error
    }
  }, [income, selected]);
  const [tableQuery, setTableQuery] = useState("");
  const [tableFilter, setTableFilter] = useState("ALL");
  const keys = useRef(new Map());
  const tables = useSalesResource(allowed && !income ? "/api/v1/sales/tables" : null, authorization, credentials, 8000);
  const table = tables.data?.find(item => String(item.id) === String(selected));
  const showOrders = !income && selected !== null;

  const totalTables = tables.data?.length ?? 0;
  const maintenanceTables = tables.data?.filter(t => t.operationalStatus === "OUT_OF_SERVICE").length ?? 0;
  const occupiedTables = tables.data?.filter(t => t.operationalStatus !== "OUT_OF_SERVICE" && t.occupancy === "OCCUPIED").length ?? 0;
  const emptyTables = Math.max(0, totalTables - maintenanceTables - occupiedTables);
  const filteredTables = (tables.data ?? []).filter(item => {
    const state = item.operationalStatus === "OUT_OF_SERVICE" ? "maintenance" : item.occupancy === "OCCUPIED" ? "occupied" : "empty";
    const hasAlert = (item.pendingWaiterRequests || 0) + (item.submittedOrderItems || 0) + (item.pendingBillRequests || 0) > 0;
    if (tableFilter === "OCCUPIED" && state !== "occupied") return false;
    if (tableFilter === "EMPTY" && state !== "empty") return false;
    if (tableFilter === "ALERT" && !hasAlert) return false;
    return matchesAnyViField([item.code, item.name, state === "occupied" ? "Đang phục vụ" : state === "empty" ? "Trống" : "Bảo trì"], tableQuery);
  });

  const stageContent = (
    <div className="sale-stage" id="sale-main" tabIndex={-1}>
      {!allowed ? <section className="sale-panel"><h1>Bán hàng theo bàn</h1>
        {identityStatus === "loading" ? <p role="status">Đang xác minh tài khoản…</p>
          : identityStatus === "error" ? <div role="alert"><p>Chưa tải được tài khoản. Kiểm tra kết nối rồi thử lại.</p><button onClick={retryIdentity}>Thử lại</button></div>
            : <p role="alert">Bạn cần đăng nhập bằng tài khoản nhân viên hoặc quản lý.</p>}
        <a href="#login">Đến trang đăng nhập</a></section>
        : income ? isAdmin ? <IncomePanel authorization={authorization} credentials={credentials} />
          : <section className="sale-panel"><h1>Thu nhập</h1><p role="alert">Chỉ quản lý được xem doanh thu.</p></section>
        : <>
          {!showOrders ? (
            <AdminSearchBar
              title="Bán hàng & Sơ đồ bàn"
              subtitle="Sơ đồ bàn, đơn món và thanh toán trực tiếp"
              placeholder="Tìm nhanh theo mã bàn, tên bàn, trạng thái…"
              value={tableQuery}
              onChange={setTableQuery}
              onSubmit={setTableQuery}
              onClear={() => setTableQuery("")}
              addHref={isAdmin ? "#admin-tables" : undefined}
              addLabel="Quản lý bàn & QR"
              filterSummary={
                <span className="mfilm-count-pill">
                  <span className="mfilm-count-dot" aria-hidden="true" />
                  <span>{filteredTables.length} bàn</span>
                </span>
              }
              extraControls={
                <div className="mfilm-filter-pills" role="group" aria-label="Lọc sơ đồ bàn">
                  {[
                    ["ALL", "Tất cả"],
                    ["OCCUPIED", "Đang phục vụ"],
                    ["EMPTY", "Trống"],
                    ["ALERT", "Cần xử lý"],
                  ].map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className="mfilm-filter-pill"
                      aria-pressed={tableFilter === val}
                      onClick={() => setTableFilter(val)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              }
            />
          ) : (
            <div className="sale-heading-row">
              <div>
                <h1>Đơn hàng · {table?.name || "Chi tiết bàn"}</h1>
                <p className="sale-muted">
                  {table?.code ? `Mã bàn ${table.code} · ` : ""}Theo dõi món đã gọi, xử lý yêu cầu và thanh toán
                </p>
              </div>
              <button type="button" className="lecker-btn-outline" onClick={() => setSelected(null)}>
                <AdminIcon name="arrowLeft" size={15} />
                <span>Về sơ đồ bàn</span>
              </button>
            </div>
          )}
          <LoadState resource={tables} />
          {!showOrders && tables.data && <>
            <section className="lecker-kpi-grid" aria-label="Tổng quan số lượng bàn">
              <div className="lecker-kpi-card">
                <span className="lecker-kpi-icon"><AdminIcon name="table" size={20} /></span>
                <div className="lecker-kpi-meta">
                  <span className="lecker-kpi-label">Tổng số bàn</span>
                  <strong className="lecker-kpi-value">{totalTables}</strong>
                  <span className="lecker-kpi-sub">Đang hoạt động tại quán</span>
                </div>
              </div>
              <div className="lecker-kpi-card">
                <span className="lecker-kpi-icon is-amber"><AdminIcon name="sales" size={20} /></span>
                <div className="lecker-kpi-meta">
                  <span className="lecker-kpi-label">Đang phục vụ</span>
                  <strong className="lecker-kpi-value">{occupiedTables}</strong>
                  <span className="lecker-kpi-sub">Phiên bàn đang mở</span>
                </div>
              </div>
              <div className="lecker-kpi-card">
                <span className="lecker-kpi-icon is-green"><AdminIcon name="table" size={20} /></span>
                <div className="lecker-kpi-meta">
                  <span className="lecker-kpi-label">Bàn trống</span>
                  <strong className="lecker-kpi-value">{emptyTables}</strong>
                  <span className="lecker-kpi-sub">Sẵn sàng đón khách</span>
                </div>
              </div>
              <div className="lecker-kpi-card">
                <span className="lecker-kpi-icon is-red"><AdminIcon name="edit" size={20} /></span>
                <div className="lecker-kpi-meta">
                  <span className="lecker-kpi-label">Bảo trì / Lỗi</span>
                  <strong className="lecker-kpi-value">{maintenanceTables}</strong>
                  <span className="lecker-kpi-sub">Tạm ngừng phục vụ</span>
                </div>
              </div>
            </section>
            <section className="sale-panel" aria-labelledby="table-map-title">
              <div className="lecker-chart-card-head" style={{ marginBottom: 14 }}>
                <div className="lecker-chart-title-group">
                  <h2 id="table-map-title" style={{ margin: 0 }}>Sơ đồ bàn</h2>
                </div>
                <span>Tự đồng bộ mỗi 8 giây</span>
              </div>
              <TableFloorLegend tables={tables.data} />
              <TableFloorGrid
                tables={filteredTables}
                onSelectTable={setSelected}
                emptyMessage="Không có bàn phù hợp bộ lọc."
              />
            </section>
          </>}
          {showOrders && <>
            {table && <TableOrders key={`${account.id}:${table.id}`} table={table} isAdmin={isAdmin} authorization={authorization} credentials={credentials}
              keys={keys} accountId={account.id} tablesStale={Boolean(tables.error) || tables.refreshing} refreshTables={tables.reload} />}
            {table && isAdmin && authorization && (
              <section className="sale-panel sale-qr-panel" aria-label="Mã QR mời khách tại bàn">
                <TableGuestSession
                  key={`sale-qr:${table.id}`}
                  authorization={authorization}
                  table={{ id: table.id, code: table.code, name: table.name, status: table.operationalStatus }}
                  onOpened={() => tables.reload()}
                  canOpen={() => true}
                />
              </section>
            )}
            {tables.data && !table && <p role="alert">Bàn này không còn trong danh sách.</p>}
          </>}
        </>}
    </div>
  );

  if (layout && allowed) {
    return (
      <AdminShell
        role={isAdmin ? "ADMIN" : "STAFF"}
        activeHref={income ? "#sale-income" : "#sale"}
        layout={layout}
        expiryNotice={expiryNotice}
        className="sale-workspace-host"
        backHref={isAdmin ? "#admin" : "#staff"}
        backLabel={showOrders ? "Quay lại sơ đồ bàn" : (isAdmin ? "Quay lại bảng điều khiển" : "Quay lại không gian nhân viên")}
        onBack={showOrders ? () => setSelected(null) : undefined}
        onNavSelect={(_event, href) => {
          if (href === "#sale" && showOrders) {
            setSelected(null);
            return true;
          }
          return false;
        }}
        crumbs={
          income
            ? [{ label: isAdmin ? "Quản trị" : "Nhân viên", href: isAdmin ? "#admin" : "#staff" }, { label: "Thu nhập" }]
            : showOrders
              ? [
                  { label: isAdmin ? "Quản trị" : "Nhân viên", href: isAdmin ? "#admin" : "#staff" },
                  { label: "Sơ đồ bàn", href: "#sale", onClick: () => setSelected(null) },
                  { label: table?.name || "Đơn hàng" },
                ]
              : [
                  { label: isAdmin ? "Quản trị" : "Nhân viên", href: isAdmin ? "#admin" : "#staff" },
                  { label: "Bán hàng & Sơ đồ bàn" },
                ]
        }
      >
        {stageContent}
      </AdminShell>
    );
  }

  return <div className="sale-workspace">
    <a className="skip-link" href="#sale-main" onClick={event => { event.preventDefault(); document.getElementById("sale-main")?.focus(); }}>Bỏ qua điều hướng</a>
    <aside className="sale-sidebar">
      <a className="brand sale-brand" href="#top"><strong>LECKER</strong><span>COFFEE CAFE</span></a>
      {allowed && <nav aria-label="Nghiệp vụ bán hàng">
        <a href={isAdmin ? "#admin" : "#staff"}>{isAdmin ? "Tổng quan quản trị" : "Bảng phục vụ nhân viên"}</a>
        <a href="#sale" aria-current={!income && !showOrders ? "page" : undefined} onClick={() => setSelected(null)}>Trạng thái bàn</a>
        {showOrders && <a href="#sale" aria-current="page">Đơn hàng</a>}
        <a href="#bills">Quản lý hóa đơn</a>
        {isAdmin && <a href="#sale-income" aria-current={income ? "page" : undefined}>Thu nhập</a>}
      </nav>}
    </aside>
    <div className="sale-main-shell">
      <header className="sale-header"><strong>{isAdmin ? "KHU VỰC QUẢN TRỊ" : allowed ? "KHÔNG GIAN NHÂN VIÊN" : "BÁN HÀNG THEO BÀN"}</strong>
        <a href={account ? "#account" : "#login"}>{account ? "Tài khoản" : "Đăng nhập"}</a></header>
      <main className="sale-content">{stageContent}</main>
    </div>
  </div>;
}

function TableOrders({ table, isAdmin, authorization, credentials, keys, accountId, tablesStale, refreshTables }) {
  const path = `/api/v1/sales/tables/${encodeURIComponent(table.id)}`;
  const resource = useSalesResource(`${path}/services`, authorization, credentials, 8000);
  const data = resource.data;
  return <section className="sale-panel" aria-labelledby="table-orders-title">
    <h2 id="table-orders-title">Chi tiết đơn hàng {table.name}</h2>
    <p className="sale-muted">Các món trong đơn hiện tại</p>
    <LoadState resource={resource} />
    {data && <>
      {data.items.length ? <ItemTable items={data.items} /> : <p>Chưa có món để tính tiền.</p>}
      <p className="sale-total">Tổng tiền <strong>{vnd(data.totalAmount)}</strong></p>
      {data.sessionCode && <OrderActions key={data.sessionCode} path={path} data={data} table={table}
        isAdmin={isAdmin} authorization={authorization} credentials={credentials} keys={keys}
        accountId={accountId} stale={tablesStale || Boolean(resource.error) || resource.refreshing}
        refresh={() => { resource.reload(); refreshTables(); }} />}
    </>}
  </section>;
}

function ItemTable({ items }) {
  return (
    <div className="mfilm-table-wrapper sale-table-wrap" style={{ marginBottom: 16 }}>
      <div className="mfilm-table-container">
        <div className="mfilm-table-scroll">
          <table className="mfilm-table">
            <colgroup><col className="sale-item-name" /><col className="sale-item-quantity" /><col /><col /></colgroup>
            <thead>
              <tr>
                <th scope="col">Tên món</th>
                <th scope="col">Số lượng</th>
                <th scope="col">Đơn giá</th>
                <th scope="col">Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              {items.map(item => (
                <tr key={item.id ?? item.orderItemId}>
                  <th scope="row" style={{ fontWeight: 600, color: "#f9efe0" }}>{item.itemName}</th>
                  <td>{item.quantity}</td>
                  <td>{vnd(item.unitPrice)}</td>
                  <td style={{ color: "#f3cc7b", fontWeight: 700 }}>{vnd(item.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function OrderActions({ path, data, table, isAdmin, authorization, credentials, keys, accountId, stale, refresh }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [snapshot, setSnapshot] = useState(null);
  const [dialog, setDialog] = useState(null);
  const active = useRef(null);
  const printRef = useRef(null);
  const focusPrint = useRef(false);
  useEffect(() => () => active.current?.abort(), [authorization, credentials]);
  const bill = data.currentBill;
  const attemptKey = paymentAttemptKey(accountId, data.sessionCode, bill?.id);
  const paid = bill?.status === "PAID";
  const currentSnapshot = snapshot?.id === bill?.id && snapshot?.sessionCode === data.sessionCode ? snapshot : null;
  const paymentConfirmed = paid || (bill?.status === "PENDING" && currentSnapshot?.status === "PAID");
  const payable = bill?.status === "PENDING" && currentSnapshot?.status === "PENDING";
  let paymentAttempt = null;
  let storageError = "";
  if (isAdmin && bill?.status === "PENDING" && !paymentConfirmed) {
    try { paymentAttempt = readPaymentAttempt(attemptKey); }
    catch (failure) { storageError = failure.message; }
  }
  const visibleDialog = dialog && (dialog.type === "reset" ? paid : dialog.billId === bill?.id && payable);
  const writesDisabled = busy || stale;
  useLayoutEffect(() => {
    if (focusPrint.current && !visibleDialog && printRef.current) {
      focusPrint.current = false;
      printRef.current.focus();
    }
  }, [visibleDialog, currentSnapshot?.status]);
  useEffect(() => {
    if (isAdmin && paid && attemptKey) clearConfirmedPayment(attemptKey);
  }, [isAdmin, paid, attemptKey]);
  function keyFor(name) {
    if (!keys.current.has(name)) keys.current.set(name, crypto.randomUUID());
    return keys.current.get(name);
  }
  async function execute(action, success, onFailure) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller; setBusy(true); setError(""); setNotice("");
    const options = { authorization, credentials, signal: controller.signal };
    try {
      const result = await action(options);
      if (!controller.signal.aborted) success(result);
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure.message);
        onFailure?.(failure);
        if (failure.status === 409) {
          setDialog(null);
          refresh();
        }
      }
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const session = { expectedSessionCode: data.sessionCode };
  const pending = data.activeRequests.filter(request => request.status === "PENDING");
  function openDialog(command) {
    setError("");
    setDialog(command);
  }

  function dismissDialog() {
    setError("");
    setDialog(null);
  }

  return <>
    {pending.length > 0 && <ul className="sale-request-list">{pending.map(request => <li key={request.id}>
      <span>{request.type === "BILL" ? "Yêu cầu thanh toán" : "Gọi phục vụ"}</span>
      <button type="button" disabled={writesDisabled} onClick={() => void execute(options =>
        postSales(`${path}/requests/${encodeURIComponent(request.id)}/acknowledge`, session, options), () => { setNotice("Đã tiếp nhận yêu cầu."); refresh(); })}>Tiếp nhận {request.type === "BILL" ? "yêu cầu thanh toán" : "gọi phục vụ"}</button>
    </li>)}</ul>}
    <div className="sale-actions">
      <button className="sale-primary" type="button" disabled={writesDisabled || data.items.length === 0 || Boolean(bill)}
        onClick={() => void execute(options => postSales(`${path}/bill`, { ...session, idempotencyKey: keyFor(`bill:${data.sessionCode}`) }, options), result => {
          try {
            const createdBill = checkedBillSnapshot(result, result?.id, data.sessionCode);
            setSnapshot(createdBill);
            if (createdBill.status === "PENDING") setNotice("Đã tạo hóa đơn chờ xác nhận thanh toán.");
          } finally {
            refresh();
          }
        })}>Tạo hóa đơn</button>
      {bill && <button type="button" disabled={busy} onClick={() => void execute(options =>
        readApi(`/api/v1/bills/${encodeURIComponent(bill.id)}`, options), result => {
          checkedBillSnapshot(result, bill.id, data.sessionCode, currentSnapshot, paymentAttempt?.expectedAmount);
          setSnapshot(previous => previous?.id === result.id && previous.sessionCode === result.sessionCode
            && previous.status === "PAID" && result.status === "PENDING" ? previous : result);
        })}>Xem hóa đơn hiện tại</button>}
      {isAdmin && paid && <button className="sale-primary" type="button" disabled={writesDisabled} onClick={() => openDialog({ type: "reset", code: data.sessionCode })}>Đặt lại bàn</button>}
    </div>
    {bill && <p className="sale-muted">{paymentConfirmed
      ? "Hóa đơn đã thanh toán."
      : (isAdmin ? "Chờ xác nhận thu tiền" : "Chờ Quản trị viên thu tiền")}</p>}
    {busy && <p role="status">Đang xử lý…</p>}
    {error && !visibleDialog && <p role="alert" className="sale-error">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {storageError && !visibleDialog && <p role="alert" className="sale-error">{storageError}</p>}
    {currentSnapshot && <section className={`sale-invoice${currentSnapshot.status === "PAID" ? " sale-receipt" : ""}`} aria-label="Nội dung hóa đơn">
      <div className="receipt-print-only receipt-print-brand" aria-hidden="true">
        <div className="receipt-brand-name">LECKER</div>
        <div className="receipt-brand-sub">COFFEE CAFE · SPECIALTY ROASTERY</div>
        <div className="receipt-brand-info">295 Nguyễn Tất Thành, Hải Châu, Đà Nẵng</div>
        <div className="receipt-brand-info">Hotline: 0934 678 320</div>
        <div className="receipt-divider" />
        <div className="receipt-doc-title">HÓA ĐƠN THANH TOÁN</div>
      </div>
      <h3>Hóa đơn {currentSnapshot.billCode}</h3>
      <p>{currentSnapshot.tableName} · {currentSnapshot.creatorName}</p>
      <ItemTable items={currentSnapshot.items} />
      <p className="sale-total">Tổng hóa đơn <strong>{vnd(currentSnapshot.totalAmount)}</strong></p>
      <div className="receipt-print-only receipt-print-footer" aria-hidden="true">
        <div className="receipt-divider" />
        <p><strong>Cảm ơn quý khách đã ghé LECKER!</strong></p>
        <p>Hẹn gặp lại quý khách · Wi-Fi: LECKER_CAFE</p>
      </div>
      {isAdmin ? (
        currentSnapshot.status === "PAID" ? (
          <div className="sale-actions" style={{ marginTop: 12 }}>
            <button ref={printRef} className="sale-print-button" type="button" onClick={() => window.print()}>In hóa đơn (K80)</button>
          </div>
        ) : payable && <button className="sale-primary" type="button" disabled={writesDisabled || Boolean(storageError)} onClick={() => openDialog({
          type: "pay", code: data.sessionCode, billId: currentSnapshot.id,
          expectedAmount: paymentAttempt?.expectedAmount ?? currentSnapshot.totalAmount,
          method: paymentAttempt?.method ?? "CASH", reference: paymentAttempt?.referenceCode ?? "",
        })}>{paymentAttempt ? "Đối soát thu tiền" : "Xác nhận thu tiền"}</button>
      ) : (
        <p className="sale-muted" style={{ marginTop: 8 }}>
          {currentSnapshot.status === "PAID" ? "Hóa đơn đã hoàn tất thanh toán." : "Chờ Quản trị viên xác nhận thu tiền để hoàn tất hóa đơn."}
        </p>
      )}
    </section>}
    {visibleDialog && <ConfirmDialog title={dialog.type === "reset" ? "Đặt lại bàn" : "Xác nhận thu tiền"} busy={busy} stale={stale} onDismiss={dismissDialog}
      onConfirm={() => {
        if (dialog.code !== data.sessionCode || (dialog.type === "pay" && (dialog.billId !== bill?.id || bill.status !== "PENDING"))) {
          setDialog(null);
          setError("Phiên bàn hoặc hóa đơn đã thay đổi.");
          return;
        }
        if (dialog.type === "reset") void execute(options => postSales(`${path}/reset`, { expectedSessionCode: dialog.code }, options), () => { setDialog(null); setNotice("Đã đặt lại bàn."); refresh(); });
        else {
          const { method, reference } = dialog;
          if (active.current) return;
          let dispatched = false;
          let firstKey;
          void execute(async options => {
            const saved = readPaymentAttempt(attemptKey);
            const expectedAmount = checkedPaymentAmount(saved?.expectedAmount ?? dialog.expectedAmount);
            const attempt = saved ?? {
              method, referenceCode: normalizePaymentReference(method, reference),
              idempotencyKey: crypto.randomUUID(), expectedAmount,
            };
            const command = { method: attempt.method, referenceCode: attempt.referenceCode, idempotencyKey: attempt.idempotencyKey };
            const receipt = await postSales(`/api/v1/bills/${encodeURIComponent(dialog.billId)}/payments`, command, options, () => {
              const current = readPaymentAttempt(attemptKey);
              if (current?.idempotencyKey !== saved?.idempotencyKey) throw new Error("Giao dịch đã thay đổi. Mở lại hóa đơn để đối soát.");
              if (!current || current.expectedAmount == null) persistPaymentAttempt(attemptKey, { ...attempt, expectedAmount });
              if (!current) firstKey = command.idempotencyKey;
              dispatched = true;
            });
            return verifiedPaymentBill(receipt, dialog.billId, dialog.code, command, expectedAmount, currentSnapshot);
          }, confirmedBill => {
            focusPrint.current = true;
            setSnapshot(confirmedBill); setDialog(null); setNotice("Đã xác nhận thu tiền. Có thể in hóa đơn."); refresh();
          }, failure => {
            // Checkout validates a new command before any write. A 400 on
            // replay cannot settle an earlier request that may have committed.
            if (firstKey && failure.status === 400) {
              try { clearRejectedPayment(attemptKey, firstKey); }
              catch { setError("Máy chủ đã từ chối giao dịch, nhưng chưa xóa được mã trên thiết bị. Kiểm tra bộ nhớ phiên trước khi thử lại."); }
              return;
            }
            if (dispatched && failure.status !== 409) refresh();
          });
        }
      }}>
      {dialog.type === "reset" ? <p>Kết thúc phiên đã thanh toán của {table.name}?</p> : <>
        <div className="sale-payment-summary">
          <span>Số tiền cần thu</span>
          <strong>{vnd(dialog.expectedAmount)}</strong>
        </div>
        {paymentAttempt && !busy && <p role="status">Chưa xác nhận kết quả thu tiền. Đang đối soát giao dịch trước đó.</p>}
        <label>Phương thức<select value={dialog.method} disabled={busy || Boolean(paymentAttempt)} onChange={event => {
          const method = event.target.value;
          setDialog(previous => ({ ...previous, method, reference: method === "CASH" ? "" : previous.reference }));
        }}><option value="CASH">Tiền mặt</option><option value="BANK_TRANSFER">Chuyển khoản</option></select></label>
        {dialog.method === "BANK_TRANSFER" && <label>Mã tham chiếu (nếu có)<input value={dialog.reference} disabled={busy || Boolean(paymentAttempt)} maxLength={128}
          onChange={event => { const reference = event.target.value; setDialog(previous => ({ ...previous, reference })); }} /></label>}
      </>}
      {stale && <p role="status">Đang chờ cập nhật trạng thái bàn và hóa đơn.</p>}
      {error && <p role="alert" className="sale-error">{error}</p>}
    </ConfirmDialog>}
  </>;
}

function ConfirmDialog({ title, busy, stale, onDismiss, onConfirm, children }) {
  const dialogRef = useRef(null);
  useEffect(() => {
    const element = dialogRef.current;
    const trigger = document.activeElement;
    element.showModal();
    return () => { element.close(); if (trigger?.isConnected) trigger.focus(); };
  }, []);
  return <dialog className="sale-dialog lecker-detail-dialog is-compact" ref={dialogRef} aria-labelledby="sale-confirm-title"
    onCancel={event => { event.preventDefault(); if (!busy) onDismiss(); }}
    onClick={event => { if (event.target === dialogRef.current && !busy) onDismiss(); }}>
    <div className="lecker-detail-head" style={{ marginBottom: 16 }}>
      <div className="lecker-detail-identity">
        <div className="lecker-detail-photo-fallback" aria-hidden="true">
          <AdminIcon name="sales" size={22} />
        </div>
        <div style={{ minWidth: 0 }}>
          <span className="lecker-detail-eyebrow">Xác nhận giao dịch</span>
          <h2 id="sale-confirm-title" style={{ margin: 0 }}>{title}</h2>
        </div>
      </div>
      <button type="button" className="lecker-icon-btn" aria-label="Đóng" disabled={busy} onClick={onDismiss}>
        <AdminIcon name="close" size={16} />
      </button>
    </div>
    <form onSubmit={event => { event.preventDefault(); if (!busy && !stale) onConfirm(); }}>
      {children}
      <div className="lecker-detail-footer" style={{ marginTop: 18 }}>
        <button type="button" className="lecker-btn-outline" disabled={busy} onClick={onDismiss}>Hủy</button>
        <button type="submit" className="lecker-btn-gold" disabled={busy || stale}>{busy ? "Đang xử lý…" : "Xác nhận"}</button>
      </div>
    </form>
  </dialog>;
}
