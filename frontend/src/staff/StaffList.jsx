import { useState } from "react";
import AccountAvatar from "../layout/AccountAvatar.jsx";
import {
  formatBirthday,
  formatSalary,
  GENDER_LABELS,
  ROLE_LABELS,
  STAFF_PAGE_SIZE,
  STATUS_LABELS,
} from "./staffValidation.js";

function pageNumbers(currentPage, totalPages) {
  if (totalPages <= 1) return [0];
  const pages = new Set([0, totalPages - 1, currentPage - 1, currentPage, currentPage + 1]);
  return [...pages].filter(p => p >= 0 && p < totalPages).sort((a, b) => a - b);
}

export default function StaffList({
  query,
  data,
  loading,
  busy,
  error,
  currentUserId,
  currentUsername,
  onSearch,
  onShowAll,
  onPageChange,
  onRetry,
  onAdd,
  onEdit,
  onDelete,
}) {
  const [draftKeyword, setDraftKeyword] = useState(query.keyword ?? "");

  const rows = data?.content ?? [];
  const totalElements = data?.totalElements ?? 0;
  const totalPages = data?.totalPages ?? 0;
  const currentPage = data?.page ?? query.page ?? 0;
  const hasFilter = Boolean(query.keyword);
  const pages = pageNumbers(currentPage, totalPages);

  function handleSubmit(event) {
    event.preventDefault();
    onSearch(draftKeyword.trim());
  }

  function handleReset() {
    setDraftKeyword("");
    onShowAll();
  }

  return (
    <section className="staff-panel" aria-labelledby="staff-list-title">
      <div className="staff-panel-header">
        <div>
          <h2 id="staff-list-title">Danh sách nhân viên</h2>
          <p className="staff-panel-description">
            Tra cứu dữ liệu nghiệp vụ theo quyền • Hiển thị tối đa {STAFF_PAGE_SIZE} nhân viên/trang
          </p>
        </div>
      </div>

      <form className="staff-search-form" onSubmit={handleSubmit}>
        <div className="staff-search-row">
          <div className="staff-search-field">
            <label htmlFor="staff-search-keyword">Tìm kiếm nhân viên</label>
            <input
              id="staff-search-keyword"
              name="keyword"
              type="search"
              className="staff-input"
              placeholder="Nhập tên tài khoản, họ và tên hoặc số điện thoại..."
              maxLength={160}
              value={draftKeyword}
              onChange={event => setDraftKeyword(event.target.value)}
            />
          </div>

          <div className="staff-search-buttons">
            <button type="submit" className="staff-button primary" disabled={loading || busy}>
              Tìm kiếm
            </button>
            <button type="button" className="staff-button secondary" disabled={loading || busy} onClick={handleReset}>
              Hiển thị tất cả
            </button>
          </div>
        </div>

        <div className="staff-search-actions">
          <p className="staff-search-hint">
            Tìm theo điều kiện HOẶC theo tên tài khoản (username), họ và tên hoặc số điện thoại.
          </p>
        </div>
      </form>

      {error ? (
        <div className="staff-banner error" role="alert">
          <span>{error}</span>
          <button type="button" className="staff-button secondary" disabled={loading || busy} onClick={onRetry}>
            Thử lại
          </button>
        </div>
      ) : null}

      <div className="staff-table-scroll" role="region" aria-label="Bảng danh sách nhân viên" tabIndex={0}>
        <table className="staff-table" aria-label="Bảng danh sách nhân viên">
          <caption className="staff-sr-only">Danh sách nhân viên đang hoạt động</caption>
          <thead>
            <tr>
              <th scope="col">STT</th>
              <th scope="col">Tên tài khoản</th>
              <th scope="col">Họ và tên</th>
              <th scope="col">Email</th>
              <th scope="col">Số điện thoại</th>
              <th scope="col">Địa chỉ</th>
              <th scope="col">Giới tính</th>
              <th scope="col">Ngày sinh</th>
              <th scope="col">Lương</th>
              <th scope="col">Vị trí</th>
              <th scope="col">Trạng thái</th>
              <th scope="col">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={12} className="staff-loading-state">
                  <span role="status">Đang tải danh sách nhân viên…</span>
                </td>
              </tr>
            ) : error ? null : rows.length === 0 ? (
              <tr>
                <td colSpan={12} className="staff-empty-state">
                  <div role="status">
                    <h3>{hasFilter ? "Không tìm thấy nhân viên phù hợp" : "Chưa có nhân viên nào"}</h3>
                    <p>
                      {hasFilter
                        ? "Thử thay đổi từ khóa tìm kiếm hoặc hiển thị lại toàn bộ danh sách."
                        : "Nhấn Thêm nhân viên để tạo tài khoản nhân sự mới."}
                    </p>
                    {hasFilter ? (
                      <button type="button" className="staff-button secondary" onClick={handleReset}>
                        Hiển thị tất cả
                      </button>
                    ) : (
                      <button type="button" className="staff-button primary" onClick={onAdd}>
                        Thêm nhân viên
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
                    ? "Không thể xóa tài khoản Quản trị viên (ADMIN)"
                    : "";

                return (
                  <tr key={row.id}>
                    <td>{currentPage * STAFF_PAGE_SIZE + index + 1}</td>
                    <td>
                      <div className="staff-user-cell">
                        <AccountAvatar name={row.fullName} url={row.avatarUrl} />
                        <span>
                          {row.username}
                          {isSelf ? <span className="staff-self-pill">Bạn</span> : null}
                        </span>
                      </div>
                    </td>
                    <td>{row.fullName}</td>
                    <td>{row.email}</td>
                    <td>{row.phone ?? "—"}</td>
                    <td>{row.address || "—"}</td>
                    <td>{GENDER_LABELS[row.gender] ?? "—"}</td>
                    <td>{formatBirthday(row.birthday)}</td>
                    <td className="staff-salary-cell">{formatSalary(row.salary)}</td>
                    <td>
                      <span className={`staff-badge ${row.role.toLowerCase()}`}>
                        {ROLE_LABELS[row.role] ?? row.role}
                      </span>
                    </td>
                    <td>
                      <span className={`staff-badge ${row.status.toLowerCase()}`}>
                        {STATUS_LABELS[row.status] ?? row.status}
                      </span>
                    </td>
                    <td>
                      <div className="staff-row-actions">
                        <button
                          type="button"
                          className="staff-row-action edit"
                          aria-label={`Sửa ${row.fullName}`}
                          disabled={busy}
                          onClick={() => onEdit(row)}
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          className="staff-row-action delete"
                          aria-label={`Xóa ${row.fullName}`}
                          disabled={busy || Boolean(deleteDisabledReason)}
                          title={deleteDisabledReason || undefined}
                          onClick={() => onDelete(row)}
                        >
                          Xóa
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

      <div className="staff-footer-bar">
        <div className="staff-footer-actions">
          <button type="button" className="staff-button primary" disabled={busy} onClick={onAdd}>
            THÊM NHÂN VIÊN
          </button>
        </div>

        <div className="staff-pagination-wrap">
          <span className="staff-pagination-info">
            Hiển thị {rows.length} / {totalElements} nhân viên
            {totalPages > 0 ? ` · Trang ${currentPage + 1}/${totalPages}` : ""}
          </span>

          <nav className="staff-pagination" aria-label="Phân trang danh sách nhân viên">
            <button
              type="button"
              className="staff-page-btn"
              disabled={loading || busy || currentPage <= 0}
              onClick={() => onPageChange(currentPage - 1)}
            >
              Trước
            </button>
            {pages.map((pageIndex, position) => {
              const previousPage = pages[position - 1];
              const showGap = position > 0 && pageIndex - previousPage > 1;
              return (
                <span key={pageIndex} style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  {showGap ? <span aria-hidden="true">…</span> : null}
                  <button
                    type="button"
                    className="staff-page-btn"
                    aria-current={pageIndex === currentPage ? "page" : undefined}
                    aria-label={`Trang ${pageIndex + 1}`}
                    disabled={loading || busy}
                    onClick={() => onPageChange(pageIndex)}
                  >
                    {pageIndex + 1}
                  </button>
                </span>
              );
            })}
            <button
              type="button"
              className="staff-page-btn"
              disabled={loading || busy || currentPage >= totalPages - 1}
              onClick={() => onPageChange(currentPage + 1)}
            >
              Sau
            </button>
          </nav>
        </div>
      </div>
    </section>
  );
}
