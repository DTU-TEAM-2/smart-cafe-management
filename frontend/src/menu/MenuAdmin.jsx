import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import AdminShell, { AdminIcon } from '../layout/AdminChrome.jsx';
import {
  AdminPagination,
  AdminSearchBar,
  BulkDeleteDialog,
  DeleteBar,
  matchesAnyViField,
  matchesViSearch,
  useSelectRows,
} from '../layout/AdminTableKit.jsx';
import MenuEditor from './MenuEditor.jsx';
import DeleteDialog from './DeleteDialog.jsx';
import { deleteMenu, listMenu, loadCategories, readMenu, reconcileMenuSave, saveMenu } from './menuApi.js';
import { navigateHash, useHashRoute } from '../utils/hashNavigation.js';
import './menu.css';

const money = new Intl.NumberFormat('vi-VN');
const pageSize = 10;
const blankQuery = { field: 'all', keyword: '', categoryCode: '', page: 0 };

function parseMenuHash(hash) {
  const editMatch = /^#admin-menu\/(items|categories)\/edit\/([^/?#]+)$/.exec(hash || '');
  if (editMatch) {
    let code = editMatch[2];
    try { code = decodeURIComponent(code); } catch { /* keep raw */ }
    return { kind: editMatch[1], mode: 'edit', code };
  }
  const newMatch = /^#admin-menu\/(items|categories)\/new$/.exec(hash || '');
  if (newMatch) return { kind: newMatch[1], mode: 'new', code: null };
  if (hash === '#admin-menu/categories') return { kind: 'categories', mode: 'list', code: null };
  return { kind: 'items', mode: 'list', code: null };
}

function menuListHash(kind) {
  return kind === 'categories' ? '#admin-menu/categories' : '#admin-menu';
}

function formatMenuPrice(value) {
  const raw = String(value ?? '').trim();
  if (!/^\d+$/.test(raw)) return raw || '0';
  try {
    return money.format(BigInt(raw));
  } catch {
    return raw;
  }
}

export default function MenuAdmin({ authorization: header, layout, expiryNotice, onDirtyChange }) {
  const { captureSession, isCurrentSession, expireSession, sessionGeneration } = useAuth();
  const authorization = useMemo(() => {
    const snapshot = captureSession();
    return { header, onUnauthorized: () => {
      if (header === `Bearer ${snapshot.token}` && isCurrentSession(snapshot)) expireSession(snapshot);
    } };
  }, [header, sessionGeneration, captureSession, isCurrentSession, expireSession]);
  const hash = useHashRoute();
  const routeState = useMemo(() => parseMenuHash(hash), [hash]);
  const kind = routeState.kind;
  const [query, setQuery] = useState(blankQuery);
  const [keyword, setKeyword] = useState('');
  const [result, setResult] = useState(null);
  const [categoryResult, setCategoryResult] = useState(null);
  const [categoryAttempt, setCategoryAttempt] = useState(0);
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState(() => (routeState.mode === 'new' ? { value: null } : null));
  const [target, setTarget] = useState(null);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [bulkError, setBulkError] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
  const [busy, setBusy] = useState(false);
  const [brokenThumbs, setBrokenThumbs] = useState(() => new Set());
  const action = useRef(null);
  const uploadedImages = useRef(new WeakMap());
  const heading = useRef(null);
  const itemView = kind === 'items';
  const noun = itemView ? 'món' : 'nhóm món';
  const exactResult = result?.kind === kind && result?.revision === revision ? result : null;
  const current = exactResult ?? (result?.kind === kind && result?.data ? result : null);
  const refreshing = Boolean(current && !exactResult);
  const currentCategories = categoryResult?.revision === revision && categoryResult.attempt === categoryAttempt ? categoryResult : null;
  const categories = currentCategories?.data ?? categoryResult?.data ?? null;
  const allRows = current?.data?.content ?? [];
  const filteredRows = useMemo(() => {
    return allRows.filter(row => {
      if (itemView && query.categoryCode && row.categoryCode !== query.categoryCode) return false;
      const term = keyword.trim();
      if (!term) return true;
      if (!itemView) {
        return matchesAnyViField([row.code, row.name, row.description], term);
      }
      if (query.field === 'code') return matchesViSearch(row.code, term);
      if (query.field === 'name') return matchesViSearch(row.name, term);
      if (query.field === 'price') return matchesAnyViField([String(row.price ?? ''), formatMenuPrice(row.price)], term);
      if (query.field === 'category') return matchesAnyViField([row.categoryName, row.categoryCode], term);
      return matchesAnyViField([row.code, row.name, row.categoryName, String(row.price ?? ''), row.available ? 'Có sẵn' : 'Hết món'], term);
    });
  }, [allRows, itemView, query.categoryCode, query.field, keyword]);

  const totalElements = filteredRows.length;
  const pageCount = Math.max(1, Math.ceil(totalElements / pageSize));
  const safePage = Math.min(query.page, pageCount - 1);
  const rows = useMemo(
    () => filteredRows.slice(safePage * pageSize, (safePage + 1) * pageSize),
    [filteredRows, safePage],
  );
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
  } = useSelectRows(rows, row => row.code, `${kind}:${query.field}:${keyword}:${query.categoryCode}:${safePage}:${rows.length}`);

  useEffect(() => {
    const controller = new AbortController();
    const params = { page: 0, size: 100, keyword: '' };
    listMenu(kind, params, authorization, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      setResult({ kind, revision, data });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ kind, revision, error: error.message });
    });
    return () => controller.abort();
  }, [authorization, kind, revision]);

  useEffect(() => {
    const controller = new AbortController();
    loadCategories(authorization, controller.signal).then(data => {
      if (!controller.signal.aborted) setCategoryResult({ revision, attempt: categoryAttempt, data });
    }).catch(error => {
      if (!controller.signal.aborted) setCategoryResult({ revision, attempt: categoryAttempt, error: error.message });
    });
    return () => controller.abort();
  }, [authorization, revision, categoryAttempt]);

  useEffect(() => {
    if (routeState.mode === 'list') {
      setEditor(null);
      return;
    }
    if (routeState.mode === 'new') {
      setEditor(current => (current && !current.value ? current : { value: null }));
      return;
    }
    if (routeState.mode === 'edit' && routeState.code) {
      if (editor?.value?.code === routeState.code) return;
      const controller = new AbortController();
      readMenu(routeState.kind, routeState.code, authorization, controller.signal)
        .then(latest => {
          if (!controller.signal.aborted) setEditor({ value: latest });
        })
        .catch(error => {
          if (!controller.signal.aborted) {
            setActionError(error.message);
            navigateHash(menuListHash(routeState.kind));
          }
        });
      return () => controller.abort();
    }
  }, [routeState.mode, routeState.kind, routeState.code, authorization, editor?.value?.code]);

  useEffect(() => {
    if (!editor) onDirtyChange?.(false);
    return () => onDirtyChange?.(false);
  }, [editor, onDirtyChange]);

  useEffect(() => () => action.current?.abort(), []);
  useEffect(() => { if (!editor) heading.current?.focus(); }, [editor, kind]);

  function changeQuery(next) {
    setQuery(next);
    setActionError('');
    setNotice('');
  }

  function showAll() {
    setKeyword('');
    changeQuery({ ...blankQuery });
  }

  function closeEditorToList(targetKind = kind) {
    onDirtyChange?.(false);
    setEditor(null);
    navigateHash(menuListHash(targetKind));
  }

  function switchKind(next) {
    onDirtyChange?.(false);
    setEditor(null);
    showAll();
    navigateHash(menuListHash(next));
  }

  function refresh(message = '') {
    setActionError('');
    setNotice(message);
    setBrokenThumbs(new Set());
    setRevision(current => current + 1);
  }

  async function runAction(work) {
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setBusy(true);
    try {
      return await work(controller.signal);
    } finally {
      action.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function openAction(row, editing) {
    setActionError('');
    if (!row) {
      setActionError(`Vui lòng chọn ${noun} trước khi ${editing ? 'sửa' : 'xóa'}.`);
      return;
    }
    try {
      await runAction(async signal => {
        const latest = await readMenu(kind, row.code, authorization, signal);
        if (signal.aborted) return;
        if (editing) {
          setEditor({ value: latest });
          navigateHash(`#admin-menu/${kind}/edit/${encodeURIComponent(latest.code)}`);
        } else {
          setDeleteError('');
          setPendingDelete(null);
          setTarget(latest);
        }
      });
    } catch (error) {
      if (error.name !== 'AbortError') setActionError(error.message);
    }
  }

  async function save(value) {
    await runAction(async signal => {
      const editing = Boolean(editor.value);
      const saved = await saveMenu(kind, value, editing, authorization, signal, uploadedImages.current);
      if (signal.aborted) return;
      setResult(prev => {
        if (!prev?.data?.content || prev.kind !== kind) return prev;
        const list = prev.data.content;
        const nextContent = editing
          ? list.map(item => (item.code === saved.code ? { ...item, ...saved } : item))
          : [saved, ...list.filter(item => item.code !== saved.code)];
        return {
          ...prev,
          data: {
            ...prev.data,
            content: nextContent,
            totalElements: editing ? prev.data.totalElements : prev.data.totalElements + 1,
          },
        };
      });
      closeEditorToList();
      refresh(`Đã lưu ${noun}.`);
    });
    return null;
  }

  async function reconcile(pending) {
    await runAction(async signal => {
      await reconcileMenuSave(pending, authorization, signal);
      if (signal.aborted) return;
      closeEditorToList();
      refresh(`Đã kiểm tra: ${noun} đã được lưu trên máy chủ.`);
    });
  }

  async function confirmDelete() {
    if (pendingDelete) return;
    setDeleteError('');
    try {
      await runAction(async signal => {
        const removedCode = target.code;
        await deleteMenu(kind, target, authorization, signal);
        if (signal.aborted) return;
        setResult(prev => {
          if (!prev?.data?.content || prev.kind !== kind) return prev;
          const nextContent = prev.data.content.filter(item => item.code !== removedCode);
          return {
            ...prev,
            data: { ...prev.data, content: nextContent, totalElements: Math.max(0, prev.data.totalElements - 1) },
          };
        });
        setTarget(null);
        refresh(`Đã ẩn ${noun}${itemView ? '' : ' và các món thuộc nhóm'}.`);
      });
    } catch (error) {
      if (error.name !== 'AbortError') {
        if (error.uncertain) {
          setPendingDelete({ kind, row: target });
          setDeleteError('Chưa xác nhận được kết quả xóa. Không gửi lại; hãy kiểm tra trạng thái hoặc hủy để tải lại danh sách.');
        } else setDeleteError(error.message);
      }
    }
  }

  function closeDelete() {
    setTarget(null);
    if (pendingDelete) refresh();
    setPendingDelete(null);
  }

  async function checkDelete() {
    if (!pendingDelete) return;
    setDeleteError('');
    try {
      await runAction(async signal => {
        let latest;
        try { latest = await readMenu(pendingDelete.kind, pendingDelete.row.code, authorization, signal); }
        catch (error) {
          if (error.status !== 404) throw error;
          if (!signal.aborted) {
            setTarget(null);
            setPendingDelete(null);
            refresh('Đã kiểm tra: mục không còn hoạt động trong thực đơn.');
          }
          return;
        }
        if (signal.aborted) return;
        setDeleteError(String(latest.version) !== String(pendingDelete.row.version)
          ? 'Dữ liệu đã thay đổi. Hãy hủy và mở lại xác nhận với dữ liệu mới; chưa gửi lại yêu cầu xóa.'
          : 'Mục vẫn đang hoạt động; kết quả yêu cầu xóa chưa xác định. Kiểm tra lại hoặc hủy để tải lại; chưa gửi lại yêu cầu xóa.');
      });
    } catch (error) {
      if (error.name !== 'AbortError') setDeleteError(error.message);
    }
  }

  async function confirmBulkDelete() {
    if (selectedIds.length === 0) return;
    setBulkError('');
    try {
      await runAction(async signal => {
        for (const code of selectedIds) {
          if (signal.aborted) return;
          const latest = await readMenu(kind, code, authorization, signal);
          if (signal.aborted) return;
          await deleteMenu(kind, latest, authorization, signal);
        }
        if (!signal.aborted) {
          const count = selectedIds.length;
          clearSelected();
          setOpenBulk(false);
          refresh(`Đã ẩn ${count} ${noun} đã chọn.`);
        }
      });
    } catch (error) {
      if (error.name !== 'AbortError') setBulkError(error.message);
    }
  }

  function submitSearchValue(rawTerm) {
    const term = String(rawTerm ?? '').trim();
    if (!term) {
      changeQuery({ ...query, keyword: '', page: 0 });
      return;
    }
    if (itemView && query.field === 'price' && !/^\d{1,18}$/.test(term)) {
      setActionError('Giá tìm kiếm phải là số VND nguyên, tối đa 18 chữ số.');
      return;
    }
    changeQuery({ ...query, keyword: term, page: 0 });
  }

  const categoryError = currentCategories?.error;
  const canEdit = !busy;
  const menuBody = (
    <div className={`menu-preview${layout ? ' menu-integrated' : ' admin-shell'}`}>
      <div className="workspace">
        {!layout && <header className="topbar"><a href="#admin" className="lecker-arrow-btn" aria-label="Về bảng điều khiển" title="Về bảng điều khiển"><AdminIcon name="arrowLeft" size={16} /></a></header>}
        <div className="menu-stage" id="main-content" aria-busy={busy}>
          {editor ? (
            <>
              <div className="page-heading">
                <h1 ref={heading} tabIndex={-1}>{editor.value ? `Chỉnh sửa ${noun}` : `Thêm ${noun} mới`}</h1>
                <p>LECKER Coffee Cafe • Danh mục đồ uống, bánh ngọt, giá bán và trạng thái phục vụ</p>
              </div>
              <MenuEditor key={editor.value?.code ?? 'new'} kind={kind} value={editor.value}
                categories={categories ?? []} categoriesLoading={!categories && !categoryError} categoryError={categoryError}
                onReloadCategories={() => setCategoryAttempt(current => current + 1)}
                onDirtyChange={onDirtyChange}
                onSave={save} onReconcile={reconcile} onCancel={uncertain => {
                  closeEditorToList();
                  if (uncertain) refresh();
                }} />
            </>
          ) : (
            <section aria-label={`Danh sách ${noun}`}>
              <AdminSearchBar
                title="Quản lý thực đơn"
                subtitle="Danh mục món, đơn giá và trạng thái phục vụ"
                headingRef={heading}
                placeholder={`Tìm nhanh ${noun}…`}
                value={keyword}
                disabled={busy}
                onChange={(val) => {
                  setKeyword(val);
                  setQuery(prev => ({ ...prev, page: 0 }));
                  setActionError('');
                }}
                onSubmit={submitSearchValue}
                onClear={showAll}
                onAdd={() => {
                  if (itemView) setCategoryAttempt(current => current + 1);
                  setEditor({ value: null });
                  navigateHash(`#admin-menu/${kind}/new`);
                }}
                addLabel={itemView ? 'Thêm món mới' : 'Thêm nhóm món'}
                filterSummary={
                  <span className="mfilm-count-pill">
                    <span className="mfilm-count-dot" aria-hidden="true" />
                    <span>{totalElements} {noun}</span>
                  </span>
                }
                extraControls={
                  <>
                    <div className="mfilm-filter-pills" role="group" aria-label="Loại danh sách">
                      <button type="button" className="mfilm-filter-pill" disabled={busy} aria-pressed={itemView} onClick={() => switchKind('items')}>Món</button>
                      <button type="button" className="mfilm-filter-pill" disabled={busy} aria-pressed={!itemView} onClick={() => switchKind('categories')}>Nhóm món</button>
                    </div>
                    {itemView ? (
                      <select
                        className="mfilm-filter-select"
                        aria-label="Tiêu chí tìm kiếm"
                        disabled={busy}
                        value={query.field}
                        onChange={event => {
                          changeQuery({ ...query, field: event.target.value, page: 0 });
                        }}
                      >
                        <option value="all">Tất cả trường</option>
                        <option value="name">Theo tên</option>
                        <option value="code">Theo mã</option>
                        <option value="price">Theo giá</option>
                        <option value="category">Theo nhóm</option>
                      </select>
                    ) : null}
                    {itemView ? (
                      <select
                        className="mfilm-filter-select"
                        aria-label="Lọc nhóm món"
                        disabled={busy || !categories}
                        value={query.categoryCode}
                        onChange={event => changeQuery({ ...query, categoryCode: event.target.value, page: 0 })}
                      >
                        <option value="">Tất cả nhóm món</option>
                        {categories?.map(row => <option key={row.code} value={row.code}>{row.name}</option>)}
                      </select>
                    ) : null}
                  </>
                }
              />

              {itemView && categoryError ? <p role="alert" className="error">{categoryError}</p> : null}
              {itemView && !categories && !categoryError ? <p role="status">Đang tải nhóm món…</p> : null}
              {!current ? <p role="status">Đang tải {noun}…</p> : null}
              {exactResult?.error ? <p role="alert" className="error">{exactResult.error} <button disabled={busy} onClick={() => refresh()}>Thử lại</button></p> : null}
              {notice ? <p className="notice" role="status" style={{ marginBottom: '12px' }}>{notice}</p> : null}
              {actionError ? <p className="error" role="alert" style={{ marginBottom: '12px' }}>{actionError}</p> : null}

              <DeleteBar
                count={selectedIds.length}
                noun={noun}
                busy={busy}
                onClear={clearSelected}
                onDelete={() => {
                  setBulkError('');
                  setOpenBulk(true);
                }}
              />

              {current?.data ? (
                <div className="mfilm-table-wrapper" style={refreshing ? { opacity: 0.68, transition: 'opacity 0.15s ease' } : { transition: 'opacity 0.15s ease' }}>
                  <div className="mfilm-table-container">
                    <div className="mfilm-table-scroll" role="region" aria-label={`Bảng ${noun}`} tabIndex={0}>
                      <table className="mfilm-table">
                        <caption className="sr-only">Danh sách {noun}</caption>
                        <thead>
                          <tr>
                            <th scope="col" style={{ width: '44px', textAlign: 'center' }}>
                              <input
                                type="checkbox"
                                className="mfilm-checkbox"
                                aria-label={`Chọn tất cả ${noun} trên trang này`}
                                checked={isAllSelected}
                                disabled={busy || selectableCount === 0}
                                ref={el => { if (el) el.indeterminate = isIndeterminate; }}
                                onChange={handleSelectAll}
                              />
                            </th>
                            <th scope="col" style={{ width: '52px' }}>STT</th>
                            <th scope="col">Mã</th>
                            <th scope="col">{itemView ? 'Tên món' : 'Tên nhóm món'}</th>
                            {itemView ? <><th scope="col">Danh mục</th><th scope="col">Đơn giá</th><th scope="col">Trạng thái</th></> : <th scope="col">Số món trong nhóm</th>}
                            <th scope="col" style={{ textAlign: 'right' }}>Thao tác</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.length === 0 ? (
                            <tr>
                              <td colSpan={itemView ? 8 : 6} style={{ textAlign: 'center', padding: '36px 16px', color: '#b4a390' }}>
                                Không tìm thấy {noun} nào.
                              </td>
                            </tr>
                          ) : (
                            rows.map((row, idx) => {
                              const isChecked = selectedIds.includes(row.code);
                              return (
                                <tr
                                  key={row.code}
                                  className={isChecked ? 'is-checked' : undefined}
                                >
                                  <td style={{ textAlign: 'center' }} onClick={event => event.stopPropagation()}>
                                    <input
                                      type="checkbox"
                                      className="mfilm-checkbox"
                                      aria-label={`Chọn ${row.name}`}
                                      checked={isChecked}
                                      disabled={busy}
                                      onChange={() => handleSelectRow(row.code)}
                                    />
                                  </td>
                                  <td style={{ color: '#b9aa98', fontVariantNumeric: 'tabular-nums' }}>{safePage * pageSize + idx + 1}</td>
                                  <th scope="row" style={{ color: '#fae2a3', fontWeight: 700 }}>{row.code}</th>
                                  <td>
                                    <div className="menu-name-cell">
                                      {itemView && (row.imageUrl && !brokenThumbs.has(row.imageUrl)
                                        ? <img
                                            key={row.imageUrl}
                                            className="menu-row-thumb"
                                            src={row.imageUrl}
                                            alt=""
                                            onError={() => setBrokenThumbs((prev) => new Set(prev).add(row.imageUrl))}
                                          />
                                        : <span className="menu-row-thumb-fallback" aria-hidden="true"><AdminIcon name="menu" size={16} /></span>)}
                                      <span style={{ fontWeight: 600 }}>{row.name}</span>
                                    </div>
                                  </td>
                                  {itemView ? (
                                    <>
                                      <td>{row.categoryName}</td>
                                      <td className="price" style={{ color: '#f3cc7b', fontWeight: 700 }}>{formatMenuPrice(row.price)} đ</td>
                                      <td><span className={`menu-status-pill ${row.available ? 'is-available' : 'is-out'}`}>{row.available ? 'Có sẵn' : 'Hết món'}</span></td>
                                    </>
                                  ) : (
                                    <td><strong style={{ color: '#f3cc7b' }}>{row.itemCount}</strong> món</td>
                                  )}
                                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }} onClick={event => event.stopPropagation()}>
                                    <div className="lecker-icon-actions">
                                      <button type="button" className="lecker-icon-btn is-edit" disabled={!canEdit} aria-label={`Sửa ${row.name}`} title="Chỉnh sửa" onClick={() => void openAction(row, true)}><AdminIcon name="write" size={15} /></button>
                                      <button type="button" className="lecker-icon-btn is-delete" disabled={busy} aria-label={`Xóa ${row.name}`} title="Xóa" onClick={() => void openAction(row, false)}><AdminIcon name="trash" size={15} /></button>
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
                      page={safePage}
                      totalPages={pageCount}
                      totalElements={totalElements}
                      pageSize={pageSize}
                      noun={noun}
                      disabled={busy}
                      onPageChange={nextPage => changeQuery({ ...query, page: nextPage })}
                    />
                  </div>
                </div>
              ) : null}
            </section>
          )}
        </div>
      </div>
      {target ? <DeleteDialog target={target} kind={kind} itemCount={target.itemCount} preview={false} pending={busy}
        uncertain={Boolean(pendingDelete)} onCheck={() => void checkDelete()}
        error={deleteError} onClose={closeDelete} onConfirm={() => void confirmDelete()} /> : null}
      <BulkDeleteDialog
        open={openBulk}
        count={selectedIds.length}
        noun={noun}
        note={itemView ? 'Các món đã chọn sẽ được ẩn khỏi thực đơn.' : 'Các nhóm món và món thuộc nhóm sẽ được ẩn.'}
        pending={busy}
        error={bulkError}
        onClose={() => { setBulkError(''); setOpenBulk(false); }}
        onConfirm={() => void confirmBulkDelete()}
      />
    </div>
  );

  if (layout) {
    return (
      <AdminShell
        role="ADMIN"
        activeHref="#admin-menu"
        layout={layout}
        expiryNotice={expiryNotice}
        backHref="#admin"
        backLabel={editor ? "Quay lại danh sách thực đơn" : "Quay lại bảng điều khiển"}
        onBack={editor ? () => { if (!busy) closeEditorToList(); } : undefined}
        crumbs={
          editor
            ? [
                { label: "Quản trị", href: "#admin" },
                { label: "Thực đơn", href: menuListHash(kind), onClick: () => { if (!busy) closeEditorToList(); } },
                { label: editor.value ? `Sửa ${editor.value.name}` : `Thêm ${noun}` },
              ]
            : [
                { label: "Quản trị", href: "#admin" },
                { label: "Quản lý thực đơn" },
              ]
        }
      >
        {menuBody}
      </AdminShell>
    );
  }
  return menuBody;
}
