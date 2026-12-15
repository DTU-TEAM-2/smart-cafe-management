import { useEffect, useRef, useState } from "react";
import "./tables.css";
import { tableRequest, tableWriteBody } from "./tableApi.js";
import TableGuestSession from "./TableGuestSession.jsx";

const normalize = value => value.trim().toLocaleLowerCase("vi");
const PAGE_SIZE = 10;

// The standalone preview and integrated page share the existing layout.
export default function TableManagementPreview({ authorization, onGuardChange, onNavigateHome, onAccessDenied }) {
  const live = Boolean(authorization);
  const [tables, setTables] = useState([]);
  const [selectedKey, setSelectedKey] = useState(null);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [searchField, setSearchField] = useState("displayId");
  const [filter, setFilter] = useState(null);
  const [page, setPage] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [mustReload, setMustReload] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [serverPage, setServerPage] = useState(null);
  const lifetime = useRef(null);
  const operation = useRef(false);
  const [pendingAction, setPendingAction] = useState(null);
  const [editorRevision, setEditorRevision] = useState(0);
  const dirty = useRef(false);
  const editor = useRef(null);
  const addButton = useRef(null);
  const selected = tables.find(table => table.key === selectedKey) ?? null;
  const filtered = !live && filter ? tables.filter(table => normalize(table[filter.field]).includes(filter.keyword)) : tables;
  const total = live ? serverPage?.total ?? 0 : filtered.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = live ? tables : filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

  useEffect(() => { onGuardChange?.({ dirty: dirty.current, busy, mustReload }); }, [busy, mustReload, onGuardChange]);
  useEffect(() => () => onGuardChange?.({ dirty: false, busy: false, mustReload: false }), [onGuardChange]);

  function accessFailure(failure) {
    if (![401, 403].includes(failure.status)) return false;
    setTables([]); setServerPage(null); resetSelection(); setRemoving(null); setPendingAction(null);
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
    const params = new URLSearchParams({ page, size: PAGE_SIZE });
    if (filter) { params.set("field", filter.field === "displayId" ? "code" : "state"); params.set("keyword", filter.keyword); }
    tableRequest(authorization, `?${params}`, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return;
        if (page > 0 && page * PAGE_SIZE >= result.total) { setPage(0); return; }
        setTables(result.items.map(table => ({ ...table, key: table.id, displayId: table.code })));
        setServerPage({ total: result.total, page, filter, attempt });
      }).catch(failure => {
        if (controller.signal.aborted) return;
        if (!accessFailure(failure)) { setTables([]); setServerPage(null); setError(failure.message); }
      });
    return () => controller.abort();
  }, [authorization, live, page, filter, attempt]);

  const loading = live && (serverPage?.page !== page || serverPage?.filter !== filter || serverPage?.attempt !== attempt);

  async function mutate(path, options) {
    if (operation.current || mustReload) return false;
    const signal = lifetime.current.signal;
    operation.current = true; setBusy(true);
    try {
      const result = await tableRequest(authorization, path, { ...options, signal });
      if (signal.aborted) return false;
      resetSelection(); setRemoving(null); setAttempt(value => value + 1);
      if (options.method === "POST") {
        setPage(0); setQuery(result.code); setFilter({ field: "displayId", keyword: normalize(result.code) });
      }
      setNotice("Đã lưu thay đổi."); return true;
    } catch (failure) {
      if (!signal.aborted) {
        if (accessFailure(failure)) return false;
        const uncertain = !failure.status || failure.status >= 500;
        setMustReload(uncertain);
        setError(uncertain ? "Chưa xác định kết quả lưu. Vui lòng tải lại danh sách trước khi thao tác tiếp." : failure.message);
      }
      return false;
    } finally { operation.current = false; setBusy(false); }
  }

  function clearFeedback() { setError(""); setNotice(""); }
  function markDraft(value) {
    dirty.current = value;
    onGuardChange?.({ dirty: value, busy: operation.current, mustReload });
  }
  function resetSelection() { markDraft(false); setSelectedKey(null); setAdding(false); }

  function leaveDraft(action) {
    if (dirty.current) setPendingAction(() => action);
    else action();
  }

  function discardDraft() {
    const action = pendingAction;
    markDraft(false);
    setEditorRevision(value => value + 1);
    setPendingAction(null);
    action();
  }

  function choose(table) {
    if (!adding && table.key === selectedKey) return;
    leaveDraft(() => {
      clearFeedback();
      setAdding(false);
      setSelectedKey(table.key);
    });
  }

  function startAdd() {
    if (adding) return;
    leaveDraft(() => {
      clearFeedback();
      setSelectedKey(null);
      setAdding(true);
    });
  }

  async function save(values) {
    clearFeedback();
    if (!adding && !selected) return "No table is chosen. Vui lòng chọn một bàn.";
    if (live) {
      await mutate(adding ? "" : `/${selected.id}`, {
        method: adding ? "POST" : "PATCH",
        expectedTable: selected,
        body: tableWriteBody(adding ? { code: values.displayId, state: values.state }
          : { state: values.state, expectedVersion: selected.version }),
      });
      return null;
    }
    if (tables.some(table => table.key !== selectedKey && normalize(table.displayId) === normalize(values.displayId))) {
      return "ID đã tồn tại trong danh sách thử. Vui lòng nhập lại.";
    }
    const key = adding ? crypto.randomUUID() : selected.key;
    dirty.current = false;
    setTables(current => adding
      ? [...current, { key, ...values }]
      : current.map(table => table.key === key ? { ...table, state: values.state } : table));
    setSelectedKey(key);
    setAdding(false);
    setFilter(null);
    setQuery("");
    setPage(Math.floor((adding ? tables.length : tables.findIndex(table => table.key === key)) / PAGE_SIZE));
    setNotice(adding ? "Đã thêm bàn vào bản thử." : "Đã lưu thay đổi trong bản thử.");
    return null;
  }

  function search(event) {
    event.preventDefault();
    clearFeedback();
    if (!query.trim()) { setError(live ? "Please enter a keyword! Vui lòng nhập từ khóa tìm kiếm." : "Vui lòng nhập từ khóa tìm kiếm."); return; }
    leaveDraft(() => {
      setFilter({ field: searchField, keyword: normalize(query) });
      setPage(0);
      resetSelection();
    });
  }

  return <main className="table-preview" id="table-main">
    <header className="table-preview-header">
      <div><p className="table-eyebrow">MANAGE / TABLE · DT2-11</p><h1>Quản lý bàn</h1><p>Danh sách bàn và thông tin của bàn đang chọn.</p></div>
      <a href={onNavigateHome ? "#top" : "/"} onClick={event => {
        if (onNavigateHome && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
          event.preventDefault(); onNavigateHome(); return;
        }
        if (!dirty.current || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault(); leaveDraft(() => { window.location.href = "/"; });
      }}>Về trang chủ</a>
    </header>
    {!live && <aside className="table-preview-note" aria-label="Phạm vi bản thử">
      <strong>Bản thử giao diện độc lập</strong>
      <p>Dữ liệu chỉ nằm trong trang này và mất khi tải lại. Các thao tác không thay đổi dữ liệu của quán.</p>
      <p>ID và State đang là nội dung nhập thử; ý nghĩa ID, State/On và quy tắc xóa còn chờ xác nhận. On chưa có thao tác mở hoặc reset phiên.</p>
    </aside>}
    {!live && <details className="table-permission-preview">
      <summary>Xem trạng thái bị giới hạn theo quyền</summary>
      <section className="table-panel" aria-labelledby="table-restricted-title">
        <h2 id="table-restricted-title">Không có quyền quản lý bàn</h2>
        <p id="table-restricted-reason">Chỉ ADMIN được mở màn quản lý bàn và thêm, sửa, xóa bàn. STAFF xem bàn tại màn bán hàng.</p>
        <div className="table-preview-actions" aria-describedby="table-restricted-reason">
          <button type="button" disabled aria-describedby="table-restricted-reason">Thêm bàn (bị giới hạn)</button>
          <button type="button" disabled aria-describedby="table-restricted-reason">Sửa bàn (bị giới hạn)</button>
          <button type="button" disabled aria-describedby="table-restricted-reason">Xóa bàn (bị giới hạn)</button>
        </div>
        <p>Minh họa trạng thái UI để QA xem xét, không xác định tài khoản hoặc kiểm tra quyền thực tế. Các thao tác thử bên dưới là luồng thiết kế riêng.</p>
      </section>
    </details>}
    {loading && <p role="status">Đang tải danh sách bàn…</p>}
    {live && error && <button disabled={busy} onClick={() => leaveDraft(() => {
      resetSelection(); clearFeedback(); setMustReload(false); setAttempt(value => value + 1);
    })}>Tải lại danh sách</button>}
    {busy && <p role="status">Đang lưu thay đổi…</p>}
    <fieldset disabled={busy || loading || mustReload} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
    <div className="table-preview-toolbar">
      <p><strong>{live ? total : tables.length}</strong> {live ? "bàn" : "bàn trong bản thử"}</p>
      <div className="table-preview-actions">
        <button ref={addButton} className="table-primary" onClick={startAdd}>Thêm bàn (Add)</button>
        <button onClick={() => {
          clearFeedback();
          if (!selected) { setError("No table is chosen! Vui lòng chọn một bàn."); return; }
          editor.current?.querySelector("input[name=state]")?.focus();
        }}>Sửa bàn (Edit)</button>
        <button className="table-danger" onClick={() => {
          clearFeedback();
          if (!selected) { setError("No table is chosen! Vui lòng chọn một bàn."); return; }
          leaveDraft(() => setRemoving(selected));
        }}>Xóa bàn (Remove)</button>
      </div>
    </div>
    <p className="table-feedback" role="status">{notice}</p>
    {error && <p className="table-error" role="alert">{error}</p>}
    <div className="table-preview-grid">
      <section className="table-panel" aria-labelledby="table-list-title">
        <h2 id="table-list-title">Danh sách bàn</h2>
        <form className="table-search" onSubmit={search}>
          <label>Tìm theo<select value={searchField} onChange={event => setSearchField(event.target.value)}><option value="displayId">ID</option><option value="state">State</option></select></label>
          <label>Từ khóa<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
          <button type="submit">Tìm kiếm</button>
          <button type="button" onClick={() => leaveDraft(() => {
            clearFeedback(); setFilter(null); setQuery(""); setPage(0); resetSelection();
            if (live) setAttempt(value => value + 1);
            setNotice("Đã hiển thị danh sách đầy đủ.");
          })}>Show List Table</button>
        </form>
        <p className="table-list-summary" role="status">{total} kết quả{filter ? ` · Tìm theo ${filter.field === "displayId" ? "ID" : "State"}: ${filter.keyword}` : ""}</p>
        <div className="table-list-scroll">
          <table>
            <caption className="table-sr-only">Danh sách bàn. Chọn một bàn để xem Table’s Info.</caption>
            <thead><tr><th scope="col">ID</th><th scope="col">State</th><th scope="col">On</th></tr></thead>
            <tbody>{visible.map(table => <tr key={table.key} className={table.key === selectedKey ? "table-selected" : ""}>
              <th scope="row"><button aria-label={`Chọn bàn ${table.displayId}`} aria-pressed={table.key === selectedKey} onClick={() => choose(table)}>{table.displayId}</button></th>
              <td>{table.state}</td><td><span className="table-pending">{live ? table.empty ? "Trống" : "Đang phục vụ" : "Chưa chốt"}</span></td>
            </tr>)}</tbody>
          </table>
        </div>
        {filtered.length === 0 && !loading && <div className="table-empty"><h3>{filter ? "Không tìm thấy bàn" : live ? "Chưa có bàn" : "Chưa có bàn trong bản thử"}</h3><p>{filter ? `${live ? "Not found! " : ""}Thử từ khóa khác hoặc chọn Show List Table.` : "Chọn Thêm bàn để bắt đầu."}</p></div>}
        <nav className="table-pagination" aria-label="Phân trang danh sách bàn">
          <button disabled={currentPage === 0} onClick={() => leaveDraft(() => { setPage(currentPage - 1); resetSelection(); clearFeedback(); })}>Trang trước</button>
          <span>Trang {currentPage + 1} / {pageCount}</span>
          <button disabled={currentPage + 1 >= pageCount} onClick={() => leaveDraft(() => { setPage(currentPage + 1); resetSelection(); clearFeedback(); })}>Trang sau</button>
        </nav>
      </section>
      <section ref={editor} className="table-panel table-info" aria-labelledby="table-info-title">
        <p className="table-eyebrow">TABLE’S INFO</p><h2 id="table-info-title">{adding ? "Thêm bàn mới" : "Thông tin bàn"}</h2>
        {adding || selected ? <TableEditor key={`${adding ? "new" : selected.key}:${editorRevision}`} table={selected} onSave={save}
          onDirtyChange={markDraft} onCancel={() => leaveDraft(() => {
          resetSelection(); clearFeedback(); addButton.current?.focus();
        })} live={live} /> : <p className="table-empty-info">Chọn một bàn trong danh sách để sửa State, hoặc chọn Thêm bàn.</p>}
        {live && selected && !adding && <TableGuestSession key={selected.key} authorization={authorization} table={selected}
          onAccessDenied={status => accessFailure({ status })}
          onOpened={() => setTables(current => current.map(table => table.id === selected.id && table.empty ? { ...table, empty: false } : table))}
          canOpen={() => !dirty.current && !operation.current} />}
      </section>
    </div>
    </fieldset>
    {removing && <RemoveTableDialog live={live} busy={busy} mustReload={mustReload} error={error} table={removing} onClose={() => !busy && setRemoving(null)} onConfirm={() => {
      if (live) { void mutate(`/${removing.id}?expectedVersion=${removing.version}`, { method: "DELETE" }); return; }
      setTables(current => current.filter(table => table.key !== removing.key));
      resetSelection(); setRemoving(null); clearFeedback();
      setNotice(`Đã xóa bàn ${removing.displayId} khỏi bản thử.`);
    }} />}
    {pendingAction && <DiscardDraftDialog onClose={() => setPendingAction(null)} onConfirm={discardDraft} />}
  </main>;
}

function TableEditor({ table, onSave, onCancel, live, onDirtyChange }) {
  const [displayId, setDisplayId] = useState(table?.displayId ?? "");
  const [state, setState] = useState(table?.state ?? "");
  const [errors, setErrors] = useState({});
  const form = useRef(null);

  const isEditing = Boolean(table);
  useEffect(() => { form.current?.querySelector(isEditing ? "input[name=state]" : "input[name=displayId]")?.focus(); }, [isEditing]);

  function changeDraft(nextId, nextState) {
    setDisplayId(nextId); setState(nextState);
    onDirtyChange(nextId !== (table?.displayId ?? "") || nextState !== (table?.state ?? ""));
  }

  async function submit(event) {
    event.preventDefault();
    const nextErrors = {};
    if (!displayId.trim()) nextErrors.displayId = `${live ? "Some of fields are invalid! " : ""}Vui lòng nhập ID.`;
    if (!state.trim()) nextErrors.state = `${live ? "Some of fields are invalid! " : ""}Vui lòng nhập State.`;
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      form.current.elements.namedItem(Object.keys(nextErrors)[0])?.focus();
      return;
    }
    const message = await onSave({ displayId: displayId.trim(), state: state.trim() });
    if (message) { setErrors({ displayId: message }); form.current.elements.namedItem("displayId")?.focus(); }
  }

  return <form ref={form} className="table-editor" onSubmit={submit} noValidate>
    <label htmlFor="table-display-id">ID *</label>
    <input id="table-display-id" name="displayId" value={displayId} readOnly={Boolean(table)} required
      aria-invalid={Boolean(errors.displayId)} aria-describedby={`table-id-help${errors.displayId ? " table-id-error" : ""}`}
      onChange={event => changeDraft(event.target.value, state)} />
    <small id="table-id-help">{live ? "Mã dạng TB001; giữ nguyên khi sửa." : table ? "ID giữ nguyên khi sửa trong bản thử." : "Nhãn nhập thử, chưa ánh xạ sang mã hoặc số bàn trong database."}</small>
    {errors.displayId && <p id="table-id-error" className="table-error" role="alert">{errors.displayId}</p>}
    <label htmlFor="table-state">State *</label>
    <input id="table-state" name="state" value={state} required aria-invalid={Boolean(errors.state)}
      aria-describedby={`table-state-help${errors.state ? " table-state-error" : ""}`} onChange={event => changeDraft(displayId, event.target.value)} />
    <small id="table-state-help">{live ? "Nhập Tốt hoặc Lỗi. Độ trống do phiên phục vụ quyết định." : "Nhập nội dung để thử layout; chưa chốt tập trạng thái nghiệp vụ."}</small>
    {errors.state && <p id="table-state-error" className="table-error" role="alert">{errors.state}</p>}
    <div className="table-preview-actions"><button className="table-primary" type="submit">{table ? "Lưu thay đổi" : "Lưu bàn mới"}</button><button type="button" onClick={onCancel}>Hủy</button></div>
    <small>* Trường bắt buộc{live ? "." : " trong bản thử."}</small>
  </form>;
}

function RemoveTableDialog({ table, onClose, onConfirm, live, busy, mustReload, error }) {
  return <TableDialog title={`Xóa bàn ${table.displayId}?`}
    description={live ? "Ẩn bàn khỏi danh sách, giữ nguyên lịch sử. Không thể xóa bàn còn phiên mở hoặc đang thanh toán." : "Chỉ xóa khỏi danh sách thử trên trang này. Quy tắc xóa bàn thật và bảo toàn lịch sử còn chờ xác nhận."}
    busy={busy} confirmDisabled={mustReload} error={error} cancelText="Hủy xóa" confirmText="Xác nhận xóa" onClose={onClose} onConfirm={onConfirm} />;
}

function DiscardDraftDialog({ onClose, onConfirm }) {
  return <TableDialog title="Bỏ thay đổi chưa lưu?"
    description="Nội dung đang nhập chưa được lưu. Tiếp tục sẽ bỏ nội dung này."
    cancelText="Tiếp tục chỉnh sửa" confirmText="Bỏ thay đổi" onClose={onClose} onConfirm={onConfirm} />;
}

function TableDialog({ title, description, cancelText, confirmText, onClose, onConfirm, busy = false, confirmDisabled = false, error }) {
  const dialog = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const element = dialog.current;
    element.showModal();
    return () => { element.close(); if (previous?.isConnected) previous.focus(); };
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
  return <dialog ref={dialog} className="table-remove-dialog table-preview" aria-labelledby="table-confirm-title" aria-describedby="table-confirm-description" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }} onKeyDown={keepFocus}>
    <h2 id="table-confirm-title">{title}</h2>
    <p id="table-confirm-description">{description}</p>
    {error && <p role="alert">{error}</p>}
    <div className="table-preview-actions"><button disabled={busy} autoFocus onClick={onClose}>{cancelText}</button><button disabled={busy || confirmDisabled} className="table-danger" onClick={onConfirm}>{confirmText}</button></div>
  </dialog>;
}
