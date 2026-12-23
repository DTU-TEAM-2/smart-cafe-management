import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AdminIcon } from "./AdminChrome.jsx";

export function normalizeViNoAccent(value) {
  if (value == null) return "";
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}

export function matchesViSearch(target, query) {
  const rawQuery = String(query ?? "").trim();
  if (!rawQuery) return true;
  const rawTarget = String(target ?? "");
  if (!rawTarget) return false;
  const lowerQuery = rawQuery.normalize("NFC").toLocaleLowerCase("vi");
  const lowerTarget = rawTarget.normalize("NFC").toLocaleLowerCase("vi");
  const hasDiacritics = /[\u0300-\u036f]/.test(rawQuery.normalize("NFD")) || /[đĐ]/.test(rawQuery);
  if (hasDiacritics) {
    return lowerTarget.includes(lowerQuery);
  }
  return normalizeViNoAccent(lowerTarget).includes(normalizeViNoAccent(lowerQuery));
}

export function matchesAnyViField(fields, query) {
  const rawQuery = String(query ?? "").trim();
  if (!rawQuery) return true;
  return fields.some((field) => matchesViSearch(field, rawQuery));
}

export function useSelectRows(rows, getId, resetKey, isSelectable = () => true) {
  const [selectedIds, setSelectedIds] = useState([]);
  const [openBulk, setOpenBulk] = useState(false);

  useEffect(() => {
    setSelectedIds([]);
    setOpenBulk(false);
  }, [resetKey]);

  const selectableIds = rows.filter(isSelectable).map(getId);
  const visibleSelected = selectedIds.filter((id) => selectableIds.includes(id));
  const isAllSelected = selectableIds.length > 0 && selectableIds.every((id) => visibleSelected.includes(id));
  const isIndeterminate = visibleSelected.length > 0 && !isAllSelected;

  function handleSelectAll(event) {
    if (event.target.checked) {
      setSelectedIds(selectableIds);
    } else {
      setSelectedIds([]);
    }
  }

  function handleSelectRow(id) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function clearSelected() {
    setSelectedIds([]);
  }

  return {
    selectedIds: visibleSelected,
    openBulk,
    setOpenBulk,
    isAllSelected,
    isIndeterminate,
    selectableCount: selectableIds.length,
    handleSelectAll,
    handleSelectRow,
    clearSelected,
  };
}

export function AdminSearchBar({
  title,
  subtitle,
  headingRef,
  placeholder = "Tìm kiếm…",
  searchLabel = placeholder,
  value = "",
  onChange,
  onSubmit,
  onClear,
  onAdd,
  addLabel = "Thêm mới",
  addHref,
  addButtonRef,
  disabled = false,
  extraControls = null,
  filterSummary = null,
}) {
  function handleFormSubmit(event) {
    event.preventDefault();
    onSubmit?.(value);
  }

  return (
    <div className="mfilm-header-stack">
      <div className="mfilm-top-bar">
        <div className="mfilm-top-title">
          <h1 ref={headingRef} tabIndex={-1}>{title}</h1>
          {subtitle ? <p className="mfilm-top-subtitle">{subtitle}</p> : null}
        </div>

        <form className="mfilm-search-form" onSubmit={handleFormSubmit}>
          <div className="mfilm-search-box">
            <input
              type="text"
              role="searchbox"
              className="mfilm-search-input"
              placeholder={placeholder}
              value={value}
              maxLength={160}
              disabled={disabled}
              onChange={(event) => onChange?.(event.target.value)}
              aria-label={searchLabel}
            />
            {value ? (
              <button
                type="button"
                className="mfilm-search-clear"
                aria-label="Xóa từ khóa tìm kiếm"
                title="Xóa từ khóa"
                onClick={() => {
                  onChange?.("");
                  onClear?.();
                }}
              >
                <AdminIcon name="close" size={14} />
              </button>
            ) : null}
            <button
              type="submit"
              className="mfilm-search-submit"
              aria-label="Tìm kiếm"
              title="Tìm kiếm"
              disabled={disabled}
            >
              <AdminIcon name="search" size={16} />
            </button>
          </div>
        </form>

        {(addHref || onAdd) ? (
          <div className="mfilm-top-actions">
            {addHref ? (
              <a href={addHref} className="mfilm-btn-add">
                <AdminIcon name="plus" size={15} />
                <span>{addLabel}</span>
              </a>
            ) : (
              <button
                ref={addButtonRef}
                type="button"
                className="mfilm-btn-add"
                disabled={disabled}
                onClick={onAdd}
              >
                <AdminIcon name="plus" size={15} />
                <span>{addLabel}</span>
              </button>
            )}
          </div>
        ) : null}
      </div>

      {(extraControls || filterSummary) ? (
        <div className="mfilm-sub-toolbar">
          <div className="mfilm-sub-toolbar-left">{filterSummary}</div>
          <div className="mfilm-sub-toolbar-right">{extraControls}</div>
        </div>
      ) : null}
    </div>
  );
}

export function DeleteBar({ count, noun = "mục", onDelete, onClear, busy = false }) {
  if (!count) return null;

  return (
    <div className="mfilm-delete-bar" role="region" aria-label="Thao tác hàng loạt">
      <div className="mfilm-delete-bar-info">
        <span className="mfilm-delete-dot" aria-hidden="true" />
        <span>
          Đã chọn <strong>{count}</strong> {noun}
        </span>
      </div>
      <div className="mfilm-delete-bar-actions">
        {onClear ? (
          <button type="button" className="mfilm-delete-clear" disabled={busy} onClick={onClear}>
            Bỏ chọn
          </button>
        ) : null}
        <button type="button" className="mfilm-delete-confirm" disabled={busy} onClick={onDelete}>
          <AdminIcon name="trash" size={15} />
          <span>Xóa đã chọn ({count})</span>
        </button>
      </div>
    </div>
  );
}

export function BulkDeleteDialog({ open, count, noun = "mục", note, pending = false, error = "", onClose, onConfirm }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      className="lecker-detail-dialog is-compact is-danger mfilm-bulk-dialog"
      aria-labelledby="mfilm-bulk-delete-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current && !pending) onClose();
      }}
    >
      <div className="lecker-detail-head">
        <div className="lecker-detail-identity">
          <div className="lecker-detail-photo-fallback is-danger" aria-hidden="true">
            <AdminIcon name="trash" size={22} />
          </div>
          <div>
            <span className="lecker-detail-eyebrow">Xóa hàng loạt</span>
            <h2 id="mfilm-bulk-delete-title">Xác nhận xóa {count} {noun}</h2>
            <p className="lecker-detail-sub">Thao tác áp dụng cho toàn bộ các dòng bạn đã đánh dấu.</p>
          </div>
        </div>
        <button
          type="button"
          className="lecker-icon-btn"
          aria-label="Đóng"
          disabled={pending}
          onClick={onClose}
        >
          <AdminIcon name="close" size={16} />
        </button>
      </div>

      <p className="mfilm-bulk-body">
        Bạn có chắc chắn muốn xóa <strong>{count}</strong> {noun} đã chọn không?
        {note ? ` ${note}` : ""}
      </p>

      {error ? (
        <div className="staff-banner error" role="alert" style={{ marginTop: "12px", marginBottom: 0 }}>
          <span>{error}</span>
        </div>
      ) : null}

      <div className="lecker-detail-footer">
        <button type="button" className="lecker-btn-outline" disabled={pending} onClick={onClose}>
          Hủy
        </button>
        <button type="button" className="lecker-btn-danger" disabled={pending} onClick={onConfirm}>
          <AdminIcon name="trash" size={15} />
          <span>{pending ? "Đang xóa…" : `Xóa ${count} ${noun}`}</span>
        </button>
      </div>
    </dialog>,
    document.body,
  );
}

function buildPageList(currentPage, totalPages) {
  if (totalPages <= 1) return [0];
  const pages = new Set([0, totalPages - 1, currentPage - 1, currentPage, currentPage + 1]);
  return [...pages].filter((p) => p >= 0 && p < totalPages).sort((a, b) => a - b);
}

export function AdminPagination({
  page = 0,
  totalPages = 1,
  totalElements = 0,
  pageSize = 10,
  noun = "mục",
  onPageChange,
  disabled = false,
}) {
  const [jumpValue, setJumpValue] = useState("");
  const [jumpError, setJumpError] = useState("");
  const safeTotalPages = Math.max(1, totalPages || 1);
  const from = totalElements === 0 ? 0 : page * pageSize + 1;
  const to = Math.min((page + 1) * pageSize, totalElements);
  const pages = buildPageList(page, safeTotalPages);

  function executeJump() {
    const raw = jumpValue.trim();
    if (!raw) return;
    const target = Number.parseInt(raw, 10);
    if (!Number.isInteger(target) || target < 1 || target > safeTotalPages) {
      setJumpError(`Nhập từ 1 đến ${safeTotalPages}`);
      setTimeout(() => setJumpError(""), 2600);
      return;
    }
    setJumpError("");
    setJumpValue("");
    onPageChange(target - 1);
  }

  return (
    <div className="mfilm-pagination-bar">
      <div className="mfilm-pagination-summary">
        <span className="mfilm-pag-line" aria-hidden="true" />
        <span>
          Hiển thị <strong>{from}</strong> – <strong>{to}</strong> / <strong>{totalElements}</strong> {noun}
        </span>
        <span className="mfilm-pag-line is-right" aria-hidden="true" />
      </div>

      <div className="mfilm-pagination-right">
        <nav className="mfilm-page-pills" aria-label={`Phân trang ${noun}`}>
          <button
            type="button"
            className="mfilm-page-btn"
            aria-label="Trang trước"
            disabled={disabled || page <= 0}
            onClick={() => onPageChange(page - 1)}
          >
            ‹
          </button>
          {pages.map((pIdx, idx) => {
            const prev = pages[idx - 1];
            const showGap = idx > 0 && pIdx - prev > 1;
            return (
              <span key={pIdx} className="mfilm-page-group">
                {showGap ? <span className="mfilm-page-ellipsis" aria-hidden="true">…</span> : null}
                <button
                  type="button"
                  className={`mfilm-page-btn${pIdx === page ? " is-active" : ""}`}
                  aria-current={pIdx === page ? "page" : undefined}
                  aria-label={`Trang ${pIdx + 1}`}
                  disabled={disabled}
                  onClick={() => onPageChange(pIdx)}
                >
                  {pIdx + 1}
                </button>
              </span>
            );
          })}
          <button
            type="button"
            className="mfilm-page-btn"
            aria-label="Trang sau"
            disabled={disabled || page + 1 >= safeTotalPages}
            onClick={() => onPageChange(page + 1)}
          >
            ›
          </button>
        </nav>

        {safeTotalPages > 1 ? (
          <div className="mfilm-page-jump">
            <span className="mfilm-jump-label">Trang</span>
            {jumpError ? <span className="mfilm-jump-error" role="alert">{jumpError}</span> : null}
            <input
              type="text"
              inputMode="numeric"
              className="mfilm-jump-input"
              aria-label="Nhập số trang"
              value={jumpValue}
              onChange={(event) => {
                setJumpValue(event.target.value.replace(/\D/g, ""));
                if (jumpError) setJumpError("");
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  executeJump();
                }
              }}
            />
            <button type="button" className="mfilm-jump-go" disabled={disabled} onClick={executeJump}>
              Đi
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
