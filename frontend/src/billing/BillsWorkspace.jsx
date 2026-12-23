import { useState, useEffect, useRef } from "react";
import { fetchBills, fetchBillDetail, formatDateTime, vnd, billStatusLabels } from "./billingApi.js";
import BillDetailModal from "./BillDetailModal.jsx";
import StatisticsView from "./StatisticsView.jsx";
import AdminShell, { AdminIcon } from "../layout/AdminChrome.jsx";
import { AdminPagination, AdminSearchBar } from "../layout/AdminTableKit.jsx";
import { navigateHash, useHashRoute } from "../utils/hashNavigation.js";
import "./billing.css";

function parseBillHashId(hash) {
  const match = /^#bills\/([^/?#]+)$/.exec(hash || "");
  if (!match) return null;
  try { return decodeURIComponent(match[1]); } catch { return match[1]; }
}
import useBillingAccess from "./useBillingAccess.js";

export default function BillsWorkspace({ layout, authorization, credentials, statistics, isAdmin, expiryNotice }) {
  const onDenied = useBillingAccess(authorization);
  const homeHref = isAdmin ? "#admin" : "#staff";
  return (
    <AdminShell
      role={isAdmin ? "ADMIN" : "STAFF"}
      activeHref={statistics ? "#statistics" : "#bills"}
      layout={layout}
      expiryNotice={expiryNotice}
      className="billing-workspace-host"
      backHref={homeHref}
      backLabel={isAdmin ? "Quay lại bảng điều khiển" : "Quay lại bảng phục vụ"}
      crumbs={[
        { label: isAdmin ? "Quản trị" : "Nhân viên", href: homeHref },
        { label: statistics ? "Thống kê doanh thu" : "Quản lý hóa đơn" },
      ]}
    >
      <section className="billing-content billing-content-integrated" aria-labelledby="billing-title">
        {statistics ? (
          <>
            <div className="billing-page-heading">
              <h1 id="billing-title">Thống kê doanh thu</h1>
              <p>LECKER Coffee Cafe • Hệ thống quản lý quán cà phê</p>
            </div>
            <StatisticsView authorization={authorization} credentials={credentials} onDenied={onDenied} />
          </>
        ) : (
          <BillList authorization={authorization} credentials={credentials} isAdmin={isAdmin} onDenied={onDenied} />
        )}
      </section>
    </AdminShell>
  );
}

const emptyPage = { content: [], totalElements: 0, totalPages: 0, page: 0 };
const defaultQuery = { status: "ALL", sort: "createdAt,desc", page: 0 };
const BILLS_PAGE_SIZE = 10;

function BillList({ authorization, credentials, isAdmin, onDenied }) {
  const hash = useHashRoute();
  const routeBillId = parseBillHashId(hash);
  const [keyword, setKeyword] = useState("");
  const [dates, setDates] = useState({ from: "", to: "" });
  const [dateError, setDateError] = useState("");
  const [query, setQuery] = useState(defaultQuery);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [searchNotice, setSearchNotice] = useState("");
  const [data, setData] = useState(emptyPage);
  const [selectedBillId, setSelectedBillId] = useState(null);
  const [detailModalBill, setDetailModalBill] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const detailRequest = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    async function loadBills() {
      try {
        const fetchPage = (page) => fetchBills({
          ...query,
          page,
          size: BILLS_PAGE_SIZE,
          authorization,
          credentials,
          onDenied,
          signal: controller.signal,
        });
        let result = await fetchPage(query.page);
        if (controller.signal.aborted) return;
        if (result.totalElements > 0 && result.page >= result.totalPages) {
          // A payment can remove the last entry from a filtered page.
          result = await fetchPage(result.totalPages - 1);
          if (controller.signal.aborted) return;
          if (result.totalElements > 0 && result.page >= result.totalPages) {
            throw new Error("Danh sách hóa đơn vừa thay đổi. Vui lòng thử lại.");
          }
        }
        if (result.totalElements === 0) result = emptyPage;
        setData(result);
      } catch (error) {
        if (controller.signal.aborted) return;
        setErrorMsg(error.message === "UNAUTHORIZED"
          ? "Bạn không có quyền quản lý hóa đơn."
          : error.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void loadBills();
    return () => controller.abort();
  }, [query, authorization, credentials, onDenied]);

  useEffect(() => () => detailRequest.current?.abort(), []);

  useEffect(() => {
    if (!routeBillId) {
      detailRequest.current?.abort();
      setDetailLoading(false);
      setDetailModalBill(null);
      return;
    }
    if (detailModalBill && String(detailModalBill.id) === String(routeBillId)) return;
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setSelectedBillId(routeBillId);
    setDetailError("");
    setDetailLoading(true);
    fetchBillDetail(routeBillId, { authorization, credentials, onDenied, signal: controller.signal })
      .then((detail) => {
        if (!controller.signal.aborted) setDetailModalBill(detail);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error.message === "UNAUTHORIZED") {
          setData(emptyPage);
          setSelectedBillId(null);
          setErrorMsg("Bạn không có quyền xem hóa đơn.");
          navigateHash("#bills");
        } else {
          setDetailError(error.message === "NOT_FOUND" ? "Không tìm thấy hóa đơn được chọn." : error.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false);
      });
    return () => controller.abort();
  }, [routeBillId, authorization, credentials, onDenied, detailModalBill]);

  function load(nextQuery, page = 0) {
    detailRequest.current?.abort();
    setDetailLoading(false);
    setDetailError("");
    setDetailModalBill(null);
    setSelectedBillId(null);
    setSearchNotice("");
    setErrorMsg("");
    setLoading(true);
    setData(emptyPage);
    setQuery({ ...nextQuery, page });
  }

  function handleShowListBill() {
    setKeyword("");
    setDates({ from: "", to: "" });
    setDateError("");
    load(defaultQuery);
  }

  function submitSearch(value) {
    const q = value.trim();
    if (!q && !query.q) {
      setSearchNotice("Vui lòng nhập từ khóa tìm kiếm.");
      return;
    }
    load({ ...query, q });
  }

  function changeDate(field, value) {
    const next = { ...dates, [field]: value };
    setDates(next);
    if (next.from && next.to && next.from > next.to) {
      setDateError("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.");
      return;
    }
    setDateError("");
    const { from, to } = next.from && next.to ? next : {};
    if (from !== query.from || to !== query.to) load({ ...query, from, to });
  }

  const { content: visibleBills, totalElements, totalPages, page } = data;

  async function handleOpenDetail(id) {
    if (!id) {
      setSearchNotice("Vui lòng chọn hóa đơn cụ thể!");
      return;
    }
    setSearchNotice("");
    setErrorMsg("");
    setDetailError("");
    setSelectedBillId(id);
    if (routeBillId !== String(id)) {
      navigateHash(`#bills/${encodeURIComponent(String(id))}`);
      return;
    }
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setDetailLoading(true);
    try {
      const detail = await fetchBillDetail(id, { authorization, credentials, onDenied, signal: controller.signal });
      if (!controller.signal.aborted) setDetailModalBill(detail);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error.message === "UNAUTHORIZED") {
        setData(emptyPage);
        setSelectedBillId(null);
        setErrorMsg("Bạn không có quyền xem hóa đơn.");
        navigateHash("#bills");
      } else {
        setDetailError(error.message === "NOT_FOUND" ? "Không tìm thấy hóa đơn được chọn." : error.message);
      }
    } finally {
      if (!controller.signal.aborted) setDetailLoading(false);
    }
  }

  function selectBill(id) {
    if (selectedBillId === id) return;
    detailRequest.current?.abort();
    setDetailLoading(false);
    setSelectedBillId(id);
    setSearchNotice("");
    setDetailError("");
  }

  return (
    <section className="billing-list" aria-label="Danh sách hóa đơn">
      <AdminSearchBar
        title="Quản lý hóa đơn"
        subtitle="Lịch sử hóa đơn và trạng thái thanh toán"
        placeholder="Tìm nhanh theo mã hóa đơn, người lập, bàn…"
        value={keyword}
        disabled={loading && data.content.length === 0}
        onChange={setKeyword}
        onSubmit={submitSearch}
        onClear={() => {
          if (query.q) load({ ...query, q: "" });
          else setSearchNotice("");
        }}
        filterSummary={
          <span className="mfilm-count-pill">
            <span className="mfilm-count-dot" aria-hidden="true" />
            <span>{totalElements} hóa đơn</span>
          </span>
        }
        extraControls={
          <>
            <label className="mfilm-filter-select billing-date-filter">
              <span>Từ</span>
              <input type="date" aria-label="Từ ngày lập hóa đơn" value={dates.from}
                onChange={(event) => changeDate("from", event.target.value)} />
            </label>
            <label className="mfilm-filter-select billing-date-filter">
              <span>Đến</span>
              <input type="date" aria-label="Đến ngày lập hóa đơn" value={dates.to}
                onChange={(event) => changeDate("to", event.target.value)} />
            </label>
            <select
              className="mfilm-filter-select"
              value={query.status}
              onChange={(e) => load({ ...query, status: e.target.value })}
              aria-label="Lọc theo trạng thái"
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="PAID">Đã thanh toán</option>
              <option value="PENDING">Chờ thanh toán</option>
              <option value="VOID">Đã hủy</option>
            </select>
            <select
              className="mfilm-filter-select"
              value={query.sort || "createdAt,desc"}
              onChange={(e) => load({ ...query, sort: e.target.value })}
              aria-label="Sắp xếp hóa đơn"
            >
              <option value="createdAt,desc">Mới nhất</option>
              <option value="createdAt,asc">Cũ nhất</option>
              <option value="totalAmount,desc">Tổng tiền cao → thấp</option>
              <option value="totalAmount,asc">Tổng tiền thấp → cao</option>
            </select>
            {(dates.from || dates.to || query.status !== "ALL" || query.sort !== defaultQuery.sort || keyword || query.q) ? (
              <button type="button" className="mfilm-filter-pill" onClick={handleShowListBill}>
                Đặt lại
              </button>
            ) : null}
          </>
        }
      />

      {dateError && <p className="billing-message-banner error" role="alert">{dateError}</p>}

      {searchNotice && (
        <div
          className={`billing-message-banner ${searchNotice.includes("Vui lòng") ? "error" : "alert"}`}
          role="alert"
          style={{ marginBottom: "16px" }}
        >
          <span>{searchNotice}</span>
          <button
            type="button"
            className="icon-button"
            style={{ width: "24px", height: "24px" }}
            onClick={() => setSearchNotice("")}
            aria-label="Đóng thông báo"
          >
            ✕
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="billing-message-banner error" role="alert" style={{ marginBottom: "16px" }}>
          <span>{errorMsg}</span>
          <button type="button" className="billing-button secondary" onClick={() => load(query, query.page)}>
            Thử lại
          </button>
        </div>
      )}
      {detailError && (
        <div className="billing-message-banner error" role="alert" style={{ marginBottom: "16px" }}>
          <span>{detailError}</span>
          <button type="button" className="billing-button secondary" onClick={() => void handleOpenDetail(selectedBillId)}>
            Thử lại chi tiết
          </button>
        </div>
      )}

      {/* Bill List Table (mFilm framed style) */}
      <div className="mfilm-table-wrapper">
        <div className="mfilm-table-container">
          <div className="mfilm-table-scroll" role="region" aria-label="Danh sách hóa đơn" tabIndex={0}>
            <table className="mfilm-table" aria-label="Bảng danh sách hóa đơn">
              <thead>
                <tr>
                  <th scope="col">Mã hóa đơn</th>
                  <th scope="col">Ngày tạo</th>
                  <th scope="col">Người lập</th>
                  <th scope="col">Bàn</th>
                  <th scope="col">Tổng tiền</th>
                  <th scope="col">Trạng thái</th>
                  <th scope="col" style={{ textAlign: "right" }}>Thao tác</th>
                </tr>
              </thead>
              <tbody style={loading && data.content.length > 0 ? { opacity: 0.68, transition: "opacity 0.15s ease" } : { transition: "opacity 0.15s ease" }}>
                {loading && data.content.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: "center", padding: "40px 0" }}>
                      Đang tải danh sách hóa đơn...
                    </td>
                  </tr>
                ) : errorMsg ? null : visibleBills.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: "center", padding: "40px 0", color: "var(--muted)" }}>
                      Không có hóa đơn nào phù hợp.
                    </td>
                  </tr>
                ) : (
                  visibleBills.map((bill) => {
                    const isSelected = selectedBillId === bill.id;
                    return (
                      <tr
                        key={bill.id}
                        className={isSelected ? "is-checked" : undefined}
                        style={{ cursor: "pointer" }}
                        onClick={() => selectBill(bill.id)}
                        onDoubleClick={() => handleOpenDetail(bill.id)}
                      >
                        <td>
                          <button type="button" className="billing-row-choice"
                            aria-pressed={isSelected} onClick={() => selectBill(bill.id)}>
                            {bill.billCode || `#${bill.id}`}
                          </button>
                        </td>
                        <td>{formatDateTime(bill.createdAt)}</td>
                        <td>{bill.creatorName || "—"}</td>
                        <td>
                          {bill.tableName || "—"}{bill.tableCode ? ` (${bill.tableCode})` : ""}
                        </td>
                        <td className="total-amount-cell">{vnd(bill.totalAmount)}</td>
                        <td>
                          <span className={`billing-status-badge ${bill.status.toLowerCase()}`}>
                            {billStatusLabels[bill.status] ?? bill.status}
                          </span>
                        </td>
                        <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                          <div className="lecker-icon-actions" onClick={(event) => event.stopPropagation()}>
                            <button
                              type="button"
                              className="lecker-icon-btn is-view"
                              aria-label={`Xem chi tiết hóa đơn ${bill.billCode || bill.id}`}
                              title="Xem chi tiết hóa đơn"
                              disabled={detailLoading && isSelected}
                              onClick={() => {
                                selectBill(bill.id);
                                void handleOpenDetail(bill.id);
                              }}
                            >
                              <AdminIcon name="eye" size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <AdminPagination
            page={page}
            totalPages={totalPages}
            totalElements={totalElements}
            pageSize={BILLS_PAGE_SIZE}
            noun="hóa đơn"
            disabled={loading}
            onPageChange={(nextPage) => load(query, nextPage)}
          />
        </div>
      </div>

      {/* Modal Detail */}
      {detailModalBill && (
        <BillDetailModal
          bill={detailModalBill}
          canPrint={isAdmin}
          onClose={() => {
            setDetailModalBill(null);
            navigateHash("#bills");
          }}
        />
      )}
    </section>
  );
}
