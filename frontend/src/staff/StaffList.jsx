import { useMemo, useState } from "react";
import AccountAvatar from "../layout/AccountAvatar.jsx";
import { AdminIcon } from "../layout/AdminChrome.jsx";
import {
  AdminPagination,
  AdminSearchBar,
  BulkDeleteDialog,
  DeleteBar,
  matchesAnyViField,
  useSelectRows,
} from "../layout/AdminTableKit.jsx";
import {
  formatSalary,
  ROLE_LABELS,
  STAFF_PAGE_SIZE,
  STATUS_LABELS,
} from "./staffValidation.js";

export default function StaffList({
  headingRef,
  query,
  data,
  loading,
  busy,
  error,
  currentUserId,
  currentUsername,
  onShowAll,
  onPageChange,
  onRetry,
  onAdd,
  onView,
  onEdit,
  onDelete,
  onBulkDelete,
}) {
  const [draftKeyword, setDraftKeyword] = useState(query.keyword ?? "");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [localPage, setLocalPage] = useState(0);
  const [bulkError, setBulkError] = useState("");

  const allRows = data?.content ?? [];
  const filteredRows = useMemo(() => {
    return allRows.filter((row) => {
      if (roleFilter !== "ALL" && row.role !== roleFilter) return false;
      return matchesAnyViField(
        [row.username, row.fullName, row.phone, row.email, row.address, ROLE_LABELS[row.role]],
        draftKeyword,
      );
    });
  }, [allRows, roleFilter, draftKeyword]);

  const totalElements = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalElements / STAFF_PAGE_SIZE));
  const currentPage = Math.min(localPage, totalPages - 1);
  const rows = useMemo(
    () => filteredRows.slice(currentPage * STAFF_PAGE_SIZE, (currentPage + 1) * STAFF_PAGE_SIZE),
    [filteredRows, currentPage],
  );
  const hasFilter = Boolean(draftKeyword.trim()) || roleFilter !== "ALL";

  const isRowDeletable = (row) => {
    const isSelf =
      (currentUserId && String(row.id) === String(currentUserId)) ||
      (currentUsername && row.username.toLowerCase() === currentUsername.toLowerCase());
    return !isSelf && row.role !== "ADMIN";
  };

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
  } = useSelectRows(rows, (row) => row.id, `${query.keyword}:${currentPage}:${roleFilter}:${rows.length}`, isRowDeletable);

  function handleReset() {
    setDraftKeyword("");
    setRoleFilter("ALL");
    setLocalPage(0);
    onShowAll();
  }

  async function handleConfirmBulkDelete() {
    if (!onBulkDelete || selectedIds.length === 0) return;
    setBulkError("");
    const targets = rows.filter((row) => selectedIds.includes(row.id));
    try {
      await onBulkDelete(targets);
      clearSelected();
      setOpenBulk(false);
    } catch (err) {
      setBulkError(err?.message || "Không thể xóa các nhân viên đã chọn.");
    }
  }

  return (
    <section aria-labelledby="staff-list-heading">
      <AdminSearchBar
        title="Quản lý nhân viên"
        subtitle="Gõ để lọc tức thì theo tên, tài khoản, SĐT hoặc email (hỗ trợ tiếng Việt có/không dấu)"
        headingRef={headingRef}
        placeholder="Tìm nhanh nhân viên theo tên, tài khoản, SĐT…"
        value={draftKeyword}
        disabled={busy}
        onChange={(val) => {
          setDraftKeyword(val);
          setLocalPage(0);
        }}
        onSubmit={(val) => {
          setDraftKeyword(val);
          setLocalPage(0);
        }}
        onClear={() => {
          setDraftKeyword("");
          setLocalPage(0);
        }}
        onAdd={onAdd}
        addLabel="Thêm nhân viên"
        filterSummary={
          <span className="mfilm-count-pill">
            <span className="mfilm-count-dot" aria-hidden="true" />
            <span>{totalElements} nhân viên{hasFilter ? " phù hợp" : " đang hoạt động"}</span>
          </span>
        }
        extraControls={
          <div className="mfilm-filter-pills" role="group" aria-label="Lọc theo vai trò">
            {[
              ["ALL", "Tất cả"],
              ["ADMIN", "Quản trị viên"],
              ["STAFF", "Nhân viên"],
            ].map(([val, label]) => (
              <button
                key={val}
                type="button"
                className="mfilm-filter-pill"
                aria-pressed={roleFilter === val}
                onClick={() => {
                  setRoleFilter(val);
                  setLocalPage(0);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      {error ? (
        <div className="staff-banner error" role="alert">
          <span>{error}</span>
          <button type="button" className="staff-button secondary" disabled={loading || busy} onClick={onRetry}>
            Thử lại
          </button>
        </div>
      ) : null}

      <DeleteBar
        count={selectedIds.length}
        noun="nhân viên"
        busy={busy}
        onClear={clearSelected}
        onDelete={() => {
          setBulkError("");
          setOpenBulk(true);
        }}
      />

      <div className="mfilm-table-wrapper">
        <div className="mfilm-table-container">
          <div className="mfilm-table-scroll" role="region" aria-label="Bảng danh sách nhân viên" tabIndex={0}>
            <table className="mfilm-table" aria-label="Bảng danh sách nhân viên">
              <caption className="staff-sr-only">Danh sách nhân viên đang hoạt động</caption>
              <thead>
                <tr>
                  <th scope="col" style={{ width: "44px", textAlign: "center" }}>
                    <input
                      type="checkbox"
                      className="mfilm-checkbox"
                      aria-label="Chọn tất cả nhân viên có thể xóa trên trang này"
                      checked={isAllSelected}
                      disabled={busy || selectableCount === 0}
                      ref={(el) => {
                        if (el) el.indeterminate = isIndeterminate;
                      }}
                      onChange={handleSelectAll}
                    />
                  </th>
                  <th scope="col" style={{ width: "52px" }}>STT</th>
                  <th scope="col">Nhân viên</th>
                  <th scope="col">Liên hệ</th>
                  <th scope="col">Vị trí</th>
                  <th scope="col">Lương</th>
                  <th scope="col">Trạng thái</th>
                  <th scope="col" style={{ textAlign: "right" }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {loading && rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="staff-loading-state">
                      <span role="status">Đang tải danh sách nhân viên…</span>
                    </td>
                  </tr>
                ) : error ? null : rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="staff-empty-state">
                      <div role="status">
                        <h3>{hasFilter ? "Không tìm thấy nhân viên phù hợp" : "Chưa có nhân viên nào"}</h3>
                        <p>
                          {hasFilter
                            ? "Thử thay đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc."
                            : "Nhấn Thêm nhân viên để tạo tài khoản nhân sự mới."}
                        </p>
                        {hasFilter ? (
                          <button type="button" className="staff-button secondary" onClick={handleReset}>
                            Hiển thị tất cả
                          </button>
                        ) : (
                          <button type="button" className="mfilm-btn-add" onClick={onAdd}>
                            <AdminIcon name="plus" size={15} />
                            <span>Thêm nhân viên</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  rows.map((row, index) => {
                    const isSelf =
                      (currentUserId && String(row.id) === String(currentUserId)) ||
                      (currentUsername && row.username.toLowerCase() === currentUsername.toLowerCase());
                    const deleteDisabledReason = isSelf
                      ? "Không thể tự xóa tài khoản đang đăng nhập"
                      : row.role === "ADMIN"
                        ? "Không thể xóa tài khoản Quản trị viên"
                        : "";
                    const isChecked = selectedIds.includes(row.id);

                    return (
                      <tr
                        key={row.id}
                        className={isChecked ? "is-checked" : undefined}
                        onClick={() => onView?.(row)}
                        style={{ cursor: "pointer" }}
                      >
                        <td style={{ textAlign: "center" }} onClick={(event) => event.stopPropagation()}>
                          <input
                            type="checkbox"
                            className="mfilm-checkbox"
                            aria-label={`Chọn nhân viên ${row.fullName}`}
                            title={deleteDisabledReason || `Chọn ${row.fullName}`}
                            checked={isChecked}
                            disabled={busy || Boolean(deleteDisabledReason)}
                            onChange={() => handleSelectRow(row.id)}
                          />
                        </td>
                        <td style={{ color: "#b9aa98", fontVariantNumeric: "tabular-nums" }}>{currentPage * STAFF_PAGE_SIZE + index + 1}</td>
                        <td>
                          <div className="staff-user-cell">
                            <AccountAvatar name={row.fullName} url={row.avatarUrl} />
                            <div className="staff-user-meta">
                              <strong className="staff-user-name">
                                {row.fullName}
                                {isSelf ? <span className="staff-self-pill">Bạn</span> : null}
                              </strong>
                              <span className="staff-user-handle">@{row.username}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="staff-contact-cell">
                            <span className="staff-contact-phone">{row.phone ?? "—"}</span>
                            <span className="staff-contact-email">{row.email}</span>
                          </div>
                        </td>
                        <td>
                          <span className={`staff-badge ${row.role.toLowerCase()}`}>
                            {ROLE_LABELS[row.role] ?? row.role}
                          </span>
                        </td>
                        <td className="staff-salary-cell">{formatSalary(row.salary)}</td>
                        <td>
                          <span className={`staff-badge ${row.status.toLowerCase()}`}>
                            {STATUS_LABELS[row.status] ?? row.status}
                          </span>
                        </td>
                        <td style={{ textAlign: "right", whiteSpace: "nowrap" }} onClick={(event) => event.stopPropagation()}>
                          <div className="lecker-icon-actions">
                            <button
                              type="button"
                              className="lecker-icon-btn is-view"
                              aria-label={`Xem chi tiết ${row.fullName}`}
                              title="Xem đầy đủ hồ sơ"
                              disabled={busy}
                              onClick={() => onView?.(row)}
                            >
                              <AdminIcon name="eye" size={16} />
                            </button>
                            <button
                              type="button"
                              className="lecker-icon-btn is-edit"
                              aria-label={`Sửa ${row.fullName}`}
                              title="Chỉnh sửa"
                              disabled={busy}
                              onClick={() => onEdit(row)}
                            >
                              <AdminIcon name="write" size={15} />
                            </button>
                            <button
                              type="button"
                              className="lecker-icon-btn is-delete"
                              aria-label={`Xóa ${row.fullName}`}
                              title={deleteDisabledReason || "Xóa nhân viên"}
                              disabled={busy || Boolean(deleteDisabledReason)}
                              onClick={() => onDelete(row)}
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
            totalPages={totalPages}
            totalElements={totalElements}
            pageSize={STAFF_PAGE_SIZE}
            noun="nhân viên"
            disabled={loading || busy}
            onPageChange={(nextPage) => {
              setLocalPage(nextPage);
              onPageChange?.(nextPage);
            }}
          />
        </div>
      </div>

      <BulkDeleteDialog
        open={openBulk}
        count={selectedIds.length}
        noun="nhân viên"
        note="Tài khoản sẽ chuyển sang trạng thái Ngừng hoạt động để bảo toàn lịch sử hóa đơn."
        pending={busy}
        error={bulkError}
        onClose={() => {
          setBulkError("");
          setOpenBulk(false);
        }}
        onConfirm={() => void handleConfirmBulkDelete()}
      />
    </section>
  );
}
