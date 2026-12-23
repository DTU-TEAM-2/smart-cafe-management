import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./tables.css";
import { listTables, tableRequest, tableWriteBody } from "./tableApi.js";
import TableGuestSession from "./TableGuestSession.jsx";
import AdminShell, { AdminIcon } from "../layout/AdminChrome.jsx";
import {
  AdminPagination,
  AdminSearchBar,
  BulkDeleteDialog,
  DeleteBar,
  matchesAnyViField,
  useSelectRows,
} from "../layout/AdminTableKit.jsx";
import { navigateHash, useHashRoute } from "../utils/hashNavigation.js";

const normalize = value => value.trim().toLocaleLowerCase("vi");
const PAGE_SIZE = 10;

function parseTableAdminHash(hash) {
  if (hash === "#admin-tables/new") return { mode: "new", key: null };
  const detailMatch = /^#admin-tables\/detail\/([1-9][0-9]{0,18})$/.exec(hash || "");
  if (detailMatch) return { mode: "detail", key: detailMatch[1] };
  const editMatch = /^#admin-tables\/edit\/([1-9][0-9]{0,18})$/.exec(hash || "");
  if (editMatch) return { mode: "edit", key: editMatch[1] };
  return { mode: "list", key: null };
}

function localizeTableError(rawMessage, status) {
  const msg = String(rawMessage || "").trim();
  if (/the id has existed/i.test(msg) || status === 409) {
    if (/existed/i.test(msg)) {
      return "Mã bàn đã tồn tại. Vui lòng chọn mã khác (VD: TB010).";
    }
  }
  if (/some of fields are invalid/i.test(msg)) {
    return "Mã bàn chưa hợp lệ. Dùng định dạng TB + 3 chữ số (VD: TB007).";
  }
  return msg || "Không thể lưu thông tin bàn.";
}

// Full-width mFilm table with luxury Eye Detail + QR modal, Add/Edit modal, and Delete modal.
export default function TableManagementPreview({ authorization, route, onGuardChange, onAccessDenied, layout, expiryNotice }) {
  const live = Boolean(authorization);
  const observedHash = useHashRoute();
  const hash = route ?? observedHash;
  const [tables, setTables] = useState([]);
  const [viewingKey, setViewingKey] = useState(null);
  const [editingKey, setEditingKey] = useState(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (!live) return;
    const parsed = parseTableAdminHash(hash);
    if (parsed.mode === "list") {
      setViewingKey(null);
      setEditingKey(null);
      setAdding(false);
    } else if (parsed.mode === "new") {
      setViewingKey(null);
      setEditingKey(null);
      setAdding(true);
    } else if (parsed.mode === "detail") {
      setAdding(false);
      setEditingKey(null);
      setViewingKey(parsed.key);
    } else if (parsed.mode === "edit") {
      setAdding(false);
      setViewingKey(null);
      setEditingKey(parsed.key);
    }
  }, [hash, live]);
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState("ALL");
  const [page, setPage] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [removing, setRemoving] = useState(null);
  const [bulkError, setBulkError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mustReload, setMustReload] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [serverPage, setServerPage] = useState(null);
  const [fetchFailed, setFetchFailed] = useState(false);
  const lifetime = useRef(null);
  const operation = useRef(false);
  const [pendingAction, setPendingAction] = useState(null);
  const [editorRevision, setEditorRevision] = useState(0);
  const dirty = useRef(false);
  const addButton = useRef(null);
  const formTrigger = useRef(null);

  const viewingTable = tables.find(table => table.key === viewingKey) ?? null;
  const editingTable = tables.find(table => table.key === editingKey) ?? null;

  const filtered = tables.filter(table => {
    if (stateFilter !== "ALL" && table.state !== stateFilter) return false;
    return matchesAnyViField(
      [
        table.displayId,
        table.name || `Bàn ${table.displayId}`,
        table.state,
        live ? (table.empty ? "Trống" : "Đang phục vụ") : "",
      ],
      query,
    );
  });
  const total = filtered.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const {
    selectedIds,
    openBulk,
    setOpenBulk,
    isAllSelected,
    isIndeterminate,
    selectableCount,
    handleSelectAll,
    handleSelectRow,
    clearSelected,
  } = useSelectRows(visible, table => table.key, `${currentPage}:${stateFilter}:${query}:${visible.length}`);

  async function confirmBulkRemove() {
    const targets = visible.filter(table => selectedIds.includes(table.key));
    if (targets.length === 0) return;
    setBulkError("");
    if (!live) {
      setTables(current => current.filter(table => !selectedIds.includes(table.key)));
      resetSelection();
      clearSelected();
      setOpenBulk(false);
      setNotice(`Đã xóa ${targets.length} bàn khỏi bản thử.`);
      return;
    }
    try {
      for (const table of targets) {
        const res = await mutate(`/${table.id}?expectedVersion=${table.version}`, { method: "DELETE" });
        if (!res.ok) {
          setBulkError(res.message || `Không thể xóa bàn ${table.displayId || table.code}. Bàn có thể đang có phiên phục vụ mở hoặc chờ thanh toán.`);
          return;
        }
      }
      clearSelected();
      setOpenBulk(false);
    } catch (err) {
      setBulkError(err?.message || "Không thể xóa các bàn đã chọn.");
    }
  }

  useEffect(() => { onGuardChange?.({ dirty: dirty.current, busy, mustReload }); }, [busy, mustReload, onGuardChange]);
  useEffect(() => () => onGuardChange?.({ dirty: false, busy: false, mustReload: false }), [onGuardChange]);

  function accessFailure(failure) {
    if (![401, 403].includes(failure.status)) return false;
    setTables([]); setServerPage(null); markDraft(false); setViewingKey(null); setEditingKey(null); setAdding(false); setRemoving(null); setPendingAction(null);
    onAccessDenied?.(failure.status);
    return true;
  }

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, [authorization]);

  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    setFetchFailed(false);
    listTables(authorization, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setTables(result.items.map(table => ({ ...table, key: table.id, displayId: table.code })));
        setServerPage({ total: result.total, summary: result.summary ?? null, attempt });
        setFetchFailed(false);
      }).catch(failure => {
        if (controller.signal.aborted) return;
        if (!accessFailure(failure)) { setTables([]); setServerPage(null); setFetchFailed(true); setError(failure.message); }
      });
    return () => controller.abort();
  }, [authorization, live, attempt]);

  const loading = live && !fetchFailed && serverPage?.attempt !== attempt;

  async function mutate(path, options) {
    if (operation.current || mustReload) return { ok: false, message: "Hệ thống đang xử lý, vui lòng thử lại." };
    const signal = lifetime.current.signal;
    operation.current = true; setBusy(true);
    try {
      const saved = await tableRequest(authorization, path, { ...options, signal });
      if (signal.aborted) return { ok: false, message: "" };
      if (options.method === "POST" && saved) {
        const added = { ...saved, key: saved.id, displayId: saved.code };
        setTables(current => [...current.filter(t => t.id !== added.id), added]);
      } else if (options.method === "PATCH" && saved) {
        const updated = { ...saved, key: saved.id, displayId: saved.code };
        setTables(current => current.map(t => (t.id === updated.id ? updated : t)));
      } else if (options.method === "DELETE") {
        const deletedId = path.split("?")[0].replace(/^\//, "");
        setTables(current => current.filter(t => String(t.id) !== String(deletedId)));
      }
      operation.current = false;
      resetSelection(); setRemoving(null); setAttempt(value => value + 1);
      if (options.method === "POST") {
        setPage(0); setQuery(""); setStateFilter("ALL");
      }
      setNotice("Đã lưu thay đổi."); return { ok: true };
    } catch (failure) {
      if (!signal.aborted) {
        if (accessFailure(failure)) return { ok: false, message: "" };
        const uncertain = !failure.status || failure.status >= 500;
        const localized = uncertain
          ? "Chưa xác định kết quả lưu. Vui lòng tải lại danh sách trước khi thao tác tiếp."
          : localizeTableError(failure.message, failure.status);
        setMustReload(uncertain);
        setError(localized);
        return { ok: false, message: localized };
      }
      return { ok: false, message: "" };
    } finally { operation.current = false; setBusy(false); }
  }

  function clearFeedback() { setError(""); setNotice(""); }
  function markDraft(value) {
    dirty.current = value;
    onGuardChange?.({ dirty: value, busy: operation.current, mustReload });
  }
  function resetSelection() {
    markDraft(false);
    setViewingKey(null);
    setEditingKey(null);
    setAdding(false);
    if (live) navigateHash("#admin-tables");
  }

  function leaveDraft(action) {
    if (dirty.current) setPendingAction(() => action);
    else action();
  }

  function reloadList() {
    leaveDraft(() => {
      resetSelection();
      clearFeedback();
      setMustReload(false);
      setAttempt(value => value + 1);
    });
  }

  function discardDraft() {
    const action = pendingAction;
    markDraft(false);
    setEditorRevision(value => value + 1);
    setPendingAction(null);
    action();
  }

  function openDetail(table) {
    leaveDraft(() => {
      clearFeedback();
      if (live) {
        navigateHash(`#admin-tables/detail/${table.key}`);
        return;
      }
      setAdding(false);
      setEditingKey(null);
      setViewingKey(table.key);
    });
  }

  function openEdit(table) {
    leaveDraft(() => {
      formTrigger.current = document.activeElement;
      clearFeedback();
      if (live) {
        navigateHash(`#admin-tables/edit/${table.key}`);
        return;
      }
      setViewingKey(null);
      setAdding(false);
      setEditingKey(table.key);
    });
  }

  function startAdd() {
    leaveDraft(() => {
      formTrigger.current = document.activeElement;
      clearFeedback();
      if (live) {
        navigateHash("#admin-tables/new");
        return;
      }
      setViewingKey(null);
      setEditingKey(null);
      setAdding(true);
    });
  }

  async function save(values) {
    clearFeedback();
    if (!adding && !editingTable) return "Vui lòng chọn một bàn trước khi lưu.";
    if (live) {
      const res = await mutate(adding ? "" : `/${editingTable.id}`, {
        method: adding ? "POST" : "PATCH",
        expectedTable: editingTable,
        body: tableWriteBody(adding ? { code: values.displayId, state: values.state }
          : { state: values.state, expectedVersion: editingTable.version }),
      });
      return res.ok ? null : (res.message || "Không thể lưu thông tin bàn.");
    }
    if (tables.some(table => table.key !== editingKey && normalize(table.displayId) === normalize(values.displayId))) {
      return "ID đã tồn tại trong danh sách thử. Vui lòng nhập lại.";
    }
    const key = adding ? crypto.randomUUID() : editingTable.key;
    dirty.current = false;
    setTables(current => adding
      ? [...current, { key, ...values }]
      : current.map(table => table.key === key ? { ...table, state: values.state } : table));
    setEditingKey(null);
    setAdding(false);
    setStateFilter("ALL");
    setQuery("");
    setPage(Math.floor((adding ? tables.length : tables.findIndex(table => table.key === key)) / PAGE_SIZE));
    setNotice(adding ? "Đã thêm bàn vào bản thử." : "Đã lưu thay đổi trong bản thử.");
    return null;
  }

  const serverSummary = serverPage?.summary;
  const fallbackOccupied = tables.filter(t => t.status === "ACTIVE" && !t.empty).length;
  const fallbackMaintenance = tables.filter(t => t.status === "OUT_OF_SERVICE").length;
  const fallbackEmpty = Math.max(0, tables.length - fallbackOccupied - fallbackMaintenance);
  const totalTablesCount = live ? (serverSummary?.totalTables ?? serverPage?.total ?? null) : tables.length;
  const occupiedCount = live ? (serverSummary?.occupiedTables ?? fallbackOccupied) : 0;
  const emptyCount = live ? (serverSummary?.emptyTables ?? fallbackEmpty) : tables.length;
  const maintenanceCount = live ? (serverSummary?.maintenanceTables ?? fallbackMaintenance) : 0;

  const innerContent = (
    <div className={`table-preview${live && layout ? " table-preview-integrated" : ""}`} id="table-main">
      <AdminSearchBar
        title="Quản lý bàn & Mã QR"
        subtitle="Danh sách bàn, tình trạng thiết bị và mã QR"
        placeholder="Tìm mã bàn, tên bàn, trạng thái…"
        value={query}
        disabled={busy || loading || mustReload}
        onChange={(val) => {
          setQuery(val);
          setPage(0);
        }}
        onSubmit={(val) => {
          setQuery(val);
          setPage(0);
          if (live) { clearFeedback(); setAttempt(value => value + 1); }
        }}
        onClear={() => {
          setQuery("");
          setPage(0);
        }}
        onAdd={startAdd}
        addLabel="Thêm bàn mới"
        addButtonRef={addButton}
        filterSummary={
          <span className="mfilm-count-pill">
            <span className="mfilm-count-dot" aria-hidden="true" />
            <span>{total} bàn{query.trim() || stateFilter !== "ALL" ? " phù hợp" : ""}</span>
          </span>
        }
        extraControls={
          <div className="mfilm-filter-pills" role="group" aria-label="Lọc tình trạng bàn">
            {[
              ["ALL", "Tất cả"],
              ["Tốt", "Tốt"],
              ["Lỗi", "Lỗi"],
            ].map(([val, label]) => (
              <button
                key={val}
                type="button"
                className="mfilm-filter-pill"
                aria-pressed={stateFilter === val}
                onClick={() => leaveDraft(() => {
                  clearFeedback();
                  setStateFilter(val);
                  setPage(0);
                  resetSelection();
                })}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      {!live && <aside className="table-preview-note" aria-label="Phạm vi bản thử">
        <strong>Bản thử giao diện độc lập</strong>
        <p>Dữ liệu chỉ nằm trong trang này và mất khi tải lại. Các thao tác không thay đổi dữ liệu của quán.</p>
      </aside>}

      <section className="lecker-kpi-grid table-summary-strip" aria-label="Tổng quan số lượng bàn">
        <div className="lecker-kpi-card">
          <span className="lecker-kpi-icon"><AdminIcon name="table" size={20} /></span>
          <div className="lecker-kpi-meta">
            <span className="lecker-kpi-label">Tổng số bàn</span>
            <strong className="lecker-kpi-value">{totalTablesCount === null ? "—" : totalTablesCount}</strong>
            <span className="lecker-kpi-sub">{live ? "Đang quản lý trong quán" : "Trong bản thử"}</span>
          </div>
        </div>
        {live && <>
          <div className="lecker-kpi-card">
            <span className="lecker-kpi-icon is-green"><AdminIcon name="table" size={20} /></span>
            <div className="lecker-kpi-meta">
              <span className="lecker-kpi-label">Bàn trống</span>
              <strong className="lecker-kpi-value">{emptyCount === null ? "—" : emptyCount}</strong>
              <span className="lecker-kpi-sub">Sẵn sàng mở phiên</span>
            </div>
          </div>
          <div className="lecker-kpi-card">
            <span className="lecker-kpi-icon is-amber"><AdminIcon name="sales" size={20} /></span>
            <div className="lecker-kpi-meta">
              <span className="lecker-kpi-label">Bàn có khách</span>
              <strong className="lecker-kpi-value">{occupiedCount === null ? "—" : occupiedCount}</strong>
              <span className="lecker-kpi-sub">Phiên phục vụ đang mở</span>
            </div>
          </div>
          <div className="lecker-kpi-card">
            <span className="lecker-kpi-icon is-red"><AdminIcon name="edit" size={20} /></span>
            <div className="lecker-kpi-meta">
              <span className="lecker-kpi-label">Bảo trì / Lỗi</span>
              <strong className="lecker-kpi-value">{maintenanceCount === null ? "—" : maintenanceCount}</strong>
              <span className="lecker-kpi-sub">Tạm ngừng phục vụ</span>
            </div>
          </div>
        </>}
      </section>

      {loading && tables.length === 0 && <p role="status">Đang tải danh sách bàn…</p>}
      {live && error && <button type="button" className="lecker-btn-outline" style={{ marginBottom: 14 }} disabled={busy} onClick={reloadList}>Tải lại danh sách</button>}
      {busy && <p role="status">Đang lưu thay đổi…</p>}

      <fieldset disabled={busy || loading || mustReload} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        {notice ? <p className="table-feedback" role="status">{notice}</p> : null}
        {error && !adding && !editingTable && !removing ? <p className="table-error" role="alert">{error}</p> : null}

        <DeleteBar
          count={selectedIds.length}
          noun="bàn"
          busy={busy}
          onClear={clearSelected}
          onDelete={() => {
            setBulkError("");
            setOpenBulk(true);
          }}
        />

        <section className="mfilm-table-wrapper" aria-labelledby="table-list-title" style={{ minWidth: 0 }}>
          <div className="mfilm-table-container">
            <span id="table-list-title" className="table-sr-only">Danh sách bàn</span>
            <div className="mfilm-table-scroll">
              <table className="mfilm-table">
                <caption className="table-sr-only">Danh sách bàn. Bấm biểu tượng mắt để xem chi tiết và mã QR.</caption>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: "44px", textAlign: "center" }}>
                      <input
                        type="checkbox"
                        className="mfilm-checkbox"
                        aria-label="Chọn tất cả bàn trên trang này"
                        checked={isAllSelected}
                        disabled={busy || selectableCount === 0}
                        ref={el => { if (el) el.indeterminate = isIndeterminate; }}
                        onChange={handleSelectAll}
                      />
                    </th>
                    <th scope="col" style={{ width: "62px" }}>STT</th>
                    <th scope="col">Mã bàn</th>
                    <th scope="col">Tên bàn</th>
                    <th scope="col">Tình trạng</th>
                    <th scope="col">Trạng thái phục vụ</th>
                    <th scope="col">Hỗ trợ QR</th>
                    <th scope="col" style={{ textAlign: "right" }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.length === 0 && !loading && !fetchFailed ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: "center", padding: "36px 16px", color: "#b4a390" }}>
                        {query.trim() || stateFilter !== "ALL" ? "Không tìm thấy bàn phù hợp." : "Chưa có bàn nào."}
                      </td>
                    </tr>
                  ) : (
                    visible.map((table, idx) => {
                      const isChecked = selectedIds.includes(table.key);
                      const rowNumber = currentPage * PAGE_SIZE + idx + 1;
                      const tableName = table.name || `Bàn ${table.displayId}`;
                      const qrReady = live ? table.status === "ACTIVE" : table.state === "Tốt";
                      return (
                        <tr
                          key={table.key}
                          className={isChecked ? "is-checked" : undefined}
                          onClick={() => openDetail(table)}
                          style={{ cursor: "pointer" }}
                        >
                          <td style={{ textAlign: "center" }} onClick={event => event.stopPropagation()}>
                            <input
                              type="checkbox"
                              className="mfilm-checkbox"
                              aria-label={`Chọn bàn ${table.displayId}`}
                              checked={isChecked}
                              disabled={busy}
                              onChange={() => handleSelectRow(table.key)}
                            />
                          </td>
                          <td style={{ color: "#b9aa98", fontVariantNumeric: "tabular-nums" }}>{rowNumber}</td>
                          <th scope="row">
                            <span style={{ color: "#fae2a3", fontWeight: 700, letterSpacing: "0.03em" }}>
                              {table.displayId}
                            </span>
                          </th>
                          <td style={{ fontWeight: 600, color: "#f6efe4" }}>{tableName}</td>
                          <td>
                            <span className={`table-state-pill ${table.state === "Tốt" ? "is-good" : "is-bad"}`}>
                              {table.state}
                            </span>
                          </td>
                          <td>
                            <span className={`table-pending ${live ? (table.empty ? "is-empty" : "is-occupied") : ""}`}>
                              {live ? (table.empty ? "Trống" : "Đang phục vụ") : "Chưa chốt"}
                            </span>
                          </td>
                          <td>
                            <span style={{ fontSize: "12.5px", color: qrReady ? "#9ce6bc" : "#b9aa98", fontWeight: 600 }}>
                              {qrReady ? "Sẵn sàng tạo mã" : "Tạm ngưng"}
                            </span>
                          </td>
                          <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                            <div className="lecker-icon-actions" onClick={(event) => event.stopPropagation()}>
                              <button
                                type="button"
                                className="lecker-icon-btn is-view"
                                aria-label={`Xem chi tiết và mã QR bàn ${table.displayId}`}
                                title="Xem chi tiết & Mã QR"
                                onClick={() => openDetail(table)}
                              >
                                <AdminIcon name="eye" size={16} />
                              </button>
                              <button
                                type="button"
                                className="lecker-icon-btn is-edit"
                                aria-label={`Sửa bàn ${table.displayId}`}
                                title="Chỉnh sửa bàn"
                                onClick={() => openEdit(table)}
                              >
                                <AdminIcon name="write" size={15} />
                              </button>
                              <button
                                type="button"
                                className="lecker-icon-btn is-delete"
                                aria-label={`Xóa bàn ${table.displayId}`}
                                title="Xóa bàn"
                                onClick={() => {
                                  clearFeedback();
                                  leaveDraft(() => setRemoving(table));
                                }}
                              >
                                <AdminIcon name="trash" size={15} />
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
              page={currentPage}
              totalPages={pageCount}
              totalElements={total}
              pageSize={PAGE_SIZE}
              noun="bàn"
              disabled={busy}
              onPageChange={nextPage => leaveDraft(() => { setPage(nextPage); resetSelection(); clearFeedback(); })}
            />
          </div>
        </section>
      </fieldset>

      {viewingTable && (
        <TableDetailModal
          table={viewingTable}
          live={live}
          authorization={authorization}
          busy={busy}
          onAccessDenied={status => accessFailure({ status })}
          onOpened={() => {
            const wasEmpty = viewingTable.empty;
            setTables(current => current.map(table => table.id === viewingTable.id && table.empty ? { ...table, empty: false } : table));
            if (wasEmpty) {
              setServerPage(prev => prev?.summary ? {
                ...prev,
                summary: {
                  ...prev.summary,
                  occupiedTables: (prev.summary.occupiedTables ?? 0) + 1,
                  emptyTables: Math.max(0, (prev.summary.emptyTables ?? 0) - 1),
                },
              } : prev);
            }
          }}
          canOpen={() => !dirty.current && !operation.current}
          onClose={() => {
            setViewingKey(null);
            if (live) navigateHash("#admin-tables");
          }}
          onEdit={() => openEdit(viewingTable)}
        />
      )}

      {(adding || editingTable) && (
        <TableFormModal
          key={`${adding ? "new" : editingTable.key}:${editorRevision}`}
          table={adding ? null : editingTable}
          returnFocus={formTrigger.current}
          live={live}
          busy={busy}
          onSave={save}
          mustReload={mustReload}
          onReload={live && error ? reloadList : undefined}
          onDirtyChange={markDraft}
          onClose={() => leaveDraft(() => {
            resetSelection();
            clearFeedback();
          })}
        />
      )}

      {removing && (
        <RemoveTableDialog
          live={live}
          busy={busy}
          mustReload={mustReload}
          error={error}
          table={removing}
          onClose={() => !busy && setRemoving(null)}
          onConfirm={() => {
            if (live) { void mutate(`/${removing.id}?expectedVersion=${removing.version}`, { method: "DELETE" }); return; }
            setTables(current => current.filter(table => table.key !== removing.key));
            resetSelection(); setRemoving(null); clearFeedback();
            setNotice(`Đã xóa bàn ${removing.displayId} khỏi bản thử.`);
          }}
        />
      )}

      {pendingAction && <DiscardDraftDialog onClose={() => setPendingAction(null)} onConfirm={discardDraft} />}

      <BulkDeleteDialog
        open={openBulk}
        count={selectedIds.length}
        noun="bàn"
        note="Các bàn đang có khách phục vụ sẽ không thể xóa."
        pending={busy}
        error={bulkError}
        onClose={() => { setBulkError(""); setOpenBulk(false); }}
        onConfirm={() => void confirmBulkRemove()}
      />
    </div>
  );

  if (live && layout) {
    return (
      <AdminShell
        role="ADMIN"
        activeHref="#admin-tables"
        layout={layout}
        expiryNotice={expiryNotice}
        backHref="#admin"
        backLabel="Quay lại bảng điều khiển"
        onBack={() => leaveDraft(() => layout.onNavigate ? layout.onNavigate("#admin") : (window.location.hash = "#admin"))}
        crumbs={[
          { label: "Quản trị", href: "#admin" },
          { label: "Quản lý bàn & QR" },
        ]}
      >
        {innerContent}
      </AdminShell>
    );
  }

  return <main>{innerContent}</main>;
}

function TableDetailModal({ table, live, authorization, busy, onAccessDenied, onOpened, canOpen, onClose, onEdit }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previous = document.activeElement;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  const tableName = table.name || `Bàn ${table.displayId}`;
  const isGood = table.state === "Tốt";

  return createPortal(
    <dialog
      ref={dialogRef}
      className="lecker-detail-dialog is-wide"
      aria-labelledby="table-detail-modal-title"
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
          <div className={`lecker-detail-photo-fallback${isGood ? " is-emerald" : " is-danger"}`} aria-hidden="true">
            <AdminIcon name="table" size={26} />
          </div>
          <div style={{ minWidth: 0 }}>
            <span className="lecker-detail-eyebrow">Chi tiết bàn & Mã QR</span>
            <h2 id="table-detail-modal-title">{tableName} · {table.displayId}</h2>
            <div className="lecker-detail-sub">
              <span className={`table-state-pill ${isGood ? "is-good" : "is-bad"}`}>
                Tình trạng: {table.state}
              </span>
              <span className={`table-pending ${live ? (table.empty ? "is-empty" : "is-occupied") : ""}`}>
                {live ? (table.empty ? "Đang trống" : "Đang phục vụ") : "Chế độ thử"}
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          className="lecker-icon-btn"
          aria-label="Đóng chi tiết bàn"
          title="Đóng"
          onClick={onClose}
        >
          <AdminIcon name="close" size={16} />
        </button>
      </div>

      <h3 className="lecker-detail-section-title">Thông tin vận hành</h3>
      <dl className="lecker-detail-grid" style={{ marginTop: 0 }}>
        <div className="lecker-detail-item">
          <dt className="lecker-detail-label">Mã bàn</dt>
          <dd className="lecker-detail-value is-gold" style={{ margin: 0 }}>{table.displayId}</dd>
        </div>
        <div className="lecker-detail-item">
          <dt className="lecker-detail-label">Tên hiển thị</dt>
          <dd className="lecker-detail-value" style={{ margin: 0 }}>{tableName}</dd>
        </div>
        <div className="lecker-detail-item">
          <dt className="lecker-detail-label">Tình trạng thiết bị</dt>
          <dd className="lecker-detail-value" style={{ margin: 0 }}>
            {isGood ? "Tốt — Đang hoạt động bình thường" : "Lỗi — Tạm ngưng / Đang bảo trì"}
          </dd>
        </div>
        <div className="lecker-detail-item">
          <dt className="lecker-detail-label">Trạng thái phục vụ</dt>
          <dd className="lecker-detail-value" style={{ margin: 0 }}>
            {live ? (table.empty ? "Bàn trống, sẵn sàng đón khách" : "Đang có phiên phục vụ mở") : "Chưa kết nối máy chủ"}
          </dd>
        </div>
      </dl>

      {live ? (
        <>
          <h3 className="lecker-detail-section-title">Phiên gọi món & Mã QR tại bàn</h3>
          <div className="lecker-detail-qr-box">
            <TableGuestSession
              key={table.key}
              authorization={authorization}
              table={table}
              onAccessDenied={onAccessDenied}
              onOpened={onOpened}
              canOpen={canOpen}
            />
          </div>
        </>
      ) : null}

      <div className="lecker-detail-footer">
        <button type="button" className="lecker-btn-outline" onClick={onClose}>
          Đóng
        </button>
        <button type="button" className="lecker-btn-gold" disabled={busy} onClick={onEdit}>
          <AdminIcon name="write" size={15} />
          <span>Chỉnh sửa bàn</span>
        </button>
      </div>
    </dialog>,
    document.body,
  );
}

function TableFormModal({ table, live, busy, mustReload, onSave, onReload, onDirtyChange, onClose, returnFocus }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previous = returnFocus instanceof HTMLElement ? returnFocus : document.activeElement;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      requestAnimationFrame(() => {
        if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
        else document.querySelector("#table-main h1")?.focus();
      });
    };
  }, [returnFocus]);

  const isEditing = Boolean(table);

  return createPortal(
    <dialog
      ref={dialogRef}
      className="lecker-detail-dialog is-compact"
      aria-labelledby="table-form-modal-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current && !busy) onClose();
      }}
    >
      <div className="lecker-detail-head">
        <div className="lecker-detail-identity">
          <div className="lecker-detail-photo-fallback" aria-hidden="true">
            <AdminIcon name={isEditing ? "write" : "plus"} size={22} />
          </div>
          <div style={{ minWidth: 0 }}>
            <span className="lecker-detail-eyebrow">{isEditing ? "Cập nhật thông tin" : "Thêm bàn vào sơ đồ"}</span>
            <h2 id="table-form-modal-title">{isEditing ? `Chỉnh sửa bàn ${table.displayId}` : "Thêm bàn mới"}</h2>
          </div>
        </div>
        <button
          type="button"
          className="lecker-icon-btn"
          aria-label="Đóng biểu mẫu bàn"
          disabled={busy}
          onClick={onClose}
        >
          <AdminIcon name="close" size={16} />
        </button>
      </div>

      <div style={{ marginTop: 20 }}>
        <TableEditor
          table={table}
          onSave={onSave}
          mustReload={mustReload}
          onReload={onReload}
          onDirtyChange={onDirtyChange}
          onCancel={onClose}
          live={live}
          busy={busy}
        />
      </div>
    </dialog>,
    document.body,
  );
}

function TableEditor({ table, onSave, onCancel, onReload, live, busy, mustReload, onDirtyChange }) {
  const [displayId, setDisplayId] = useState(table?.displayId ?? "");
  const [state, setState] = useState(table?.state ?? (live ? "Tốt" : ""));
  const [errors, setErrors] = useState({});
  const form = useRef(null);

  const isEditing = Boolean(table);
  useEffect(() => { form.current?.querySelector(isEditing ? "[name=state]" : "input[name=displayId]")?.focus(); }, [isEditing]);

  function changeDraft(nextId, nextState) {
    setDisplayId(nextId); setState(nextState);
    onDirtyChange(nextId !== (table?.displayId ?? "") || nextState !== (table?.state ?? (live ? "Tốt" : "")));
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || mustReload) return;
    const nextErrors = {};
    const trimmedId = displayId.trim();
    const normalizedId = live && !isEditing ? trimmedId.toUpperCase() : trimmedId;
    if (!normalizedId) nextErrors.displayId = "Vui lòng nhập mã bàn.";
    else if (live && !isEditing && !/^TB\d{3}$/.test(normalizedId)) {
      nextErrors.displayId = "Mã bàn phải đúng định dạng TB + 3 chữ số (VD: TB007, TB012).";
    }
    if (!state.trim()) nextErrors.state = "Vui lòng nhập tình trạng bàn (Tốt hoặc Lỗi).";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      form.current.elements.namedItem(Object.keys(nextErrors)[0])?.focus();
      return;
    }
    const message = await onSave({ displayId: normalizedId, state: state.trim() });
    if (message && form.current) {
      setErrors({ displayId: message });
      form.current.elements.namedItem("displayId")?.focus();
    }
  }

  return (
    <form ref={form} className="table-editor" onSubmit={submit} noValidate>
      <label htmlFor="table-display-id">Mã bàn *</label>
      <input
        id="table-display-id"
        name="displayId"
        value={displayId}
        readOnly={Boolean(table)}
        required
        placeholder="VD: TB007"
        aria-invalid={Boolean(errors.displayId)}
        aria-describedby={errors.displayId ? "table-id-error" : undefined}
        onChange={event => changeDraft(event.target.value, state)}
      />
      {errors.displayId && <p id="table-id-error" className="table-error" role="alert">{errors.displayId}</p>}

      <label htmlFor="table-state">Tình trạng *</label>
      {live ? (
        <select
          id="table-state"
          name="state"
          value={state}
          required
          aria-invalid={Boolean(errors.state)}
          aria-describedby={errors.state ? "table-state-error" : undefined}
          onChange={event => changeDraft(displayId, event.target.value)}
        >
          <option value="Tốt">Tốt — Đang hoạt động</option>
          <option value="Lỗi">Lỗi — Tạm ngưng / Bảo trì</option>
        </select>
      ) : (
        <input
          id="table-state"
          name="state"
          value={state}
          required
          aria-invalid={Boolean(errors.state)}
          placeholder="Tốt hoặc Lỗi"
          aria-describedby={errors.state ? "table-state-error" : undefined}
          onChange={event => changeDraft(displayId, event.target.value)}
        />
      )}
      {errors.state && <p id="table-state-error" className="table-error" role="alert">{errors.state}</p>}

      <div className="lecker-detail-footer" style={{ marginTop: 18 }}>
        <button type="button" className="lecker-btn-outline" disabled={busy} onClick={onCancel}>
          Hủy
        </button>
        {onReload && <button type="button" className="lecker-btn-outline" disabled={busy} onClick={onReload}>Tải lại danh sách</button>}
        <button className="lecker-btn-gold" type="submit" disabled={busy || mustReload}>
          <AdminIcon name={table ? "write" : "plus"} size={15} />
          <span>{busy ? "Đang lưu…" : table ? "Lưu thay đổi" : "Lưu bàn mới"}</span>
        </button>
      </div>
    </form>
  );
}

function RemoveTableDialog({ table, onClose, onConfirm, live, busy, mustReload, error }) {
  return (
    <TableDialog
      eyebrow="Xác nhận xóa"
      title={`Xóa bàn ${table.displayId}?`}
      description={live
        ? "Bàn sẽ được ẩn khỏi danh sách vận hành nhưng toàn bộ lịch sử hóa đơn và phiên cũ vẫn được giữ nguyên."
        : "Chỉ xóa khỏi danh sách thử trên trang này."}
      note={live ? "Lưu ý: Không thể xóa bàn đang có phiên phục vụ mở hoặc đang chờ thanh toán." : ""}
      danger
      busy={busy}
      confirmDisabled={mustReload}
      error={error}
      cancelText="Hủy xóa"
      confirmText={busy ? "Đang xóa…" : "Xác nhận xóa"}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}

function DiscardDraftDialog({ onClose, onConfirm }) {
  return (
    <TableDialog
      eyebrow="Thay đổi chưa lưu"
      title="Bỏ thay đổi chưa lưu?"
      description="Nội dung bạn đang nhập chưa được lưu. Nếu tiếp tục, các thay đổi vừa nhập sẽ bị hủy bỏ."
      cancelText="Tiếp tục chỉnh sửa"
      confirmText="Bỏ thay đổi"
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}

function TableDialog({ eyebrow, title, description, note, danger = false, cancelText, confirmText, onClose, onConfirm, busy = false, confirmDisabled = false, error }) {
  const dialog = useRef(null);
  const cancelRef = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const element = dialog.current;
    if (!element.open) element.showModal();
    cancelRef.current?.focus();
    return () => {
      if (element.open) element.close();
      requestAnimationFrame(() => {
        if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
        else if (danger) document.querySelector("#table-main h1")?.focus();
      });
    };
  }, []);

  function keepFocus(event) {
    if (event.key !== "Tab") return;
    const buttons = dialog.current.querySelectorAll("button:not(:disabled)");
    if (!buttons.length) { event.preventDefault(); return; }
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  return createPortal(
    <dialog
      ref={dialog}
      className={`lecker-detail-dialog is-compact${danger ? " is-danger" : ""}`}
      aria-labelledby="table-confirm-title"
      aria-describedby="table-confirm-description"
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
      onClick={event => { if (event.target === dialog.current && !busy) onClose(); }}
      onKeyDown={keepFocus}
    >
      <div className="lecker-detail-head">
        <div className="lecker-detail-identity">
          <div className={`lecker-detail-photo-fallback${danger ? " is-danger" : ""}`} aria-hidden="true">
            <AdminIcon name={danger ? "trash" : "edit"} size={22} />
          </div>
          <div style={{ minWidth: 0 }}>
            {eyebrow ? <span className="lecker-detail-eyebrow">{eyebrow}</span> : null}
            <h2 id="table-confirm-title">{title}</h2>
          </div>
        </div>
        <button
          type="button"
          className="lecker-icon-btn"
          aria-label="Đóng"
          disabled={busy}
          onClick={onClose}
        >
          <AdminIcon name="close" size={16} />
        </button>
      </div>

      <p id="table-confirm-description" className="mfilm-bulk-body">{description}</p>
      {note ? <p className="lecker-detail-note">{note}</p> : null}
      {error ? (
        <div className="staff-banner error" role="alert" style={{ marginTop: 14, marginBottom: 0 }}>
          <span>{error}</span>
        </div>
      ) : null}

      <div className="lecker-detail-footer">
        <button type="button" className="lecker-btn-outline" disabled={busy} ref={cancelRef} onClick={onClose}>
          {cancelText}
        </button>
        <button
          type="button"
          className={danger ? "lecker-btn-danger" : "lecker-btn-gold"}
          disabled={busy || confirmDisabled}
          onClick={onConfirm}
        >
          {danger ? <AdminIcon name="trash" size={15} /> : null}
          <span>{confirmText}</span>
        </button>
      </div>
    </dialog>,
    document.body,
  );
}
