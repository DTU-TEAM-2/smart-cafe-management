import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../auth/AuthContext.jsx";
import SiteLayout from "../layout/SiteLayout.jsx";
import StaffDeleteDialog from "./StaffDeleteDialog.jsx";
import StaffEditor from "./StaffEditor.jsx";
import StaffList from "./StaffList.jsx";
import { deleteStaff, getStaffDetail, listStaff, saveStaff } from "./staffApi.js";
import { STAFF_PAGE_SIZE } from "./staffValidation.js";
import "./staff.css";

const EMPTY_QUERY = { keyword: "", page: 0 };
const ADMIN_NAV = [
  { label: "Tổng quan quản trị", href: "#admin" },
  { label: "Quản lý món", href: "#admin-menu" },
  { label: "Danh sách nhân viên", href: "#admin-staff", current: true },
  { label: "Quản lý bàn", href: "#sale" },
  { label: "Hóa đơn", href: "#bills" },
  { label: "Thống kê doanh thu", href: "#statistics" },
  { label: "Quản lý tin tức", href: "#news" },
];

export default function StaffWorkspace({ layout, account, authorization: header, expiryNotice, onDirtyChange }) {
  const { captureSession, isCurrentSession, expireSession, sessionGeneration } = useAuth();
  const authorization = useMemo(() => {
    const snapshot = captureSession();
    return {
      header,
      onUnauthorized: () => {
        if (header === `Bearer ${snapshot.token}` && isCurrentSession(snapshot)) {
          expireSession(snapshot);
        }
      },
    };
  }, [header, sessionGeneration, captureSession, isCurrentSession, expireSession]);

  const [query, setQuery] = useState(EMPTY_QUERY);
  const [listState, setListState] = useState({ loading: true, data: null, error: "" });
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const [deleteUncertain, setDeleteUncertain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");

  const actionLockRef = useRef(null);
  const uploadedImagesRef = useRef(new WeakMap());
  const headingRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    setListState(prev => ({ ...prev, loading: true, error: "" }));

    listStaff({ ...query, size: STAFF_PAGE_SIZE }, authorization, controller.signal)
      .then(data => {
        if (controller.signal.aborted) return;
        const lastPage = Math.max(0, data.totalPages - 1);
        if (data.totalElements > 0 && query.page > lastPage) {
          setQuery(current => (current.page > lastPage ? { ...current, page: lastPage } : current));
          return;
        }
        setListState({ loading: false, data, error: "" });
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        setListState({ loading: false, data: null, error: error.message });
      });

    return () => controller.abort();
  }, [query, revision, authorization]);

  useEffect(() => () => actionLockRef.current?.abort(), []);

  useEffect(() => {
    if (!editor) {
      headingRef.current?.focus();
    }
  }, [editor]);

  const runAction = useCallback(async work => {
    if (actionLockRef.current) return null;
    const controller = new AbortController();
    actionLockRef.current = controller;
    setBusy(true);
    try {
      return await work(controller.signal);
    } finally {
      actionLockRef.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }, []);

  function reloadList(message = "") {
    setActionError("");
    setNotice(message);
    setRevision(value => value + 1);
  }

  function isSelfAccount(row) {
    if (!row || !account) return false;
    return (
      (account.id && String(row.id) === String(account.id)) ||
      (account.username && row.username?.toLowerCase() === account.username.toLowerCase())
    );
  }

  async function openEdit(row) {
    setActionError("");
    setNotice("");
    if (!row) {
      setActionError("Vui lòng chọn nhân viên trước khi sửa.");
      return;
    }
    try {
      await runAction(async signal => {
        const detail = await getStaffDetail(row.id, authorization, signal);
        if (!signal.aborted) {
          setEditor({ value: detail });
        }
      });
    } catch (error) {
      if (error.name !== "AbortError") setActionError(error.message);
    }
  }

  function requestDelete(row) {
    setActionError("");
    setNotice("");
    if (!row) {
      setActionError("Vui lòng chọn nhân viên cần xóa.");
      return;
    }
    if (isSelfAccount(row)) {
      setActionError("Không thể tự xóa tài khoản đang đăng nhập.");
      return;
    }
    if (row.role === "ADMIN") {
      setActionError("Không được phép xóa tài khoản Quản trị viên (ADMIN) theo quy định hệ thống.");
      return;
    }
    setDeleteError("");
    setDeleteUncertain(false);
    setDeleteTarget(row);
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleteUncertain) return;
    setDeleteError("");
    try {
      await runAction(async signal => {
        await deleteStaff(deleteTarget.id, authorization, signal);
        if (signal.aborted) return;
        const deletedName = deleteTarget.fullName;
        setDeleteTarget(null);
        reloadList(`Đã chuyển nhân viên ${deletedName} sang trạng thái Ngừng hoạt động (INACTIVE).`);
      });
    } catch (error) {
      if (error.name === "AbortError") return;
      if (error.uncertain) {
        setDeleteUncertain(true);
        setDeleteError("Chưa xác nhận được kết quả xóa trên máy chủ. Hãy đóng hộp thoại và tải lại danh sách để kiểm tra.");
      } else {
        setDeleteError(error.message);
      }
    }
  }

  function handleCloseDelete() {
    const needsRefresh = deleteUncertain;
    setDeleteTarget(null);
    setDeleteError("");
    setDeleteUncertain(false);
    if (needsRefresh) reloadList();
  }

  async function handleSaveEditor(formData) {
    await runAction(async signal => {
      const editing = Boolean(editor?.value);
      const saved = await saveStaff(
        formData,
        {
          editing,
          id: editor?.value?.id ?? null,
          version: formData.version ?? editor?.value?.version ?? null,
        },
        authorization,
        signal,
        uploadedImagesRef.current,
      );
      if (signal.aborted) return;
      setEditor(null);
      onDirtyChange?.(false);
      reloadList(
        editing
          ? `Đã cập nhật thông tin nhân viên ${saved.fullName} (@${saved.username}).`
          : `Đã thêm nhân viên ${saved.fullName} (@${saved.username}). Hướng dẫn nhân viên dùng chức năng Quên mật khẩu trên màn hình đăng nhập để đặt mật khẩu lần đầu.`,
      );
    });
  }

  async function handleReloadEditorDetail() {
    if (!editor?.value?.id) return;
    try {
      await runAction(async signal => {
        const fresh = await getStaffDetail(editor.value.id, authorization, signal);
        if (!signal.aborted) {
          setEditor({ value: fresh });
        }
      });
    } catch (error) {
      if (error.name !== "AbortError") {
        setActionError(error.message);
        setEditor(null);
        reloadList();
      }
    }
  }

  return (
    <div className="staff-workspace">
      <aside className="staff-sidebar" aria-label="Điều hướng quản trị">
        <a className="staff-brand" href="#top">
          <strong>LECKER</strong>{" "}
          <span>COFFEE CAFE</span>
          <span className="staff-sr-only"> — Trang chủ</span>
        </a>
        <nav aria-label="Chức năng quản trị">
          {ADMIN_NAV.map(item => (
            <a
              key={item.href}
              href={item.href}
              aria-current={item.current ? "page" : undefined}
              onClick={event => {
                if (item.current && editor) {
                  event.preventDefault();
                  setEditor(null);
                }
              }}
            >
              {item.label}
            </a>
          ))}
        </nav>
        <small className="staff-sidebar-caption">SMART CAFÉ MANAGEMENT</small>
      </aside>

      <div className="staff-main">
        <SiteLayout {...layout} management>
          {expiryNotice}
          <div className="staff-content">
            <div className="staff-page-heading">
              <h1 id="staff-page-title" ref={headingRef} tabIndex={-1}>
                Danh sách nhân viên
              </h1>
              <p>LECKER Coffee Cafe • Smart Café Management System</p>
            </div>

            {notice ? (
              <div className="staff-banner success" role="status">
                <span>{notice}</span>
                <button
                  type="button"
                  className="staff-banner-dismiss"
                  aria-label="Đóng thông báo"
                  onClick={() => setNotice("")}
                >
                  ×
                </button>
              </div>
            ) : null}

            {actionError ? (
              <div className="staff-banner error" role="alert">
                <span>{actionError}</span>
                <button
                  type="button"
                  className="staff-banner-dismiss"
                  aria-label="Đóng cảnh báo"
                  onClick={() => setActionError("")}
                >
                  ×
                </button>
              </div>
            ) : null}

            {editor ? (
              <StaffEditor
                key={editor.value ? `${editor.value.id}:${editor.value.version}` : "create-staff"}
                initialValue={editor.value}
                isSelf={isSelfAccount(editor.value)}
                saving={busy}
                onSave={handleSaveEditor}
                onReloadDetail={editor.value ? () => void handleReloadEditorDetail() : undefined}
                onBack={() => {
                  onDirtyChange?.(false);
                  setEditor(null);
                  setActionError("");
                }}
                onDirtyChange={onDirtyChange}
              />
            ) : (
              <StaffList
                query={query}
                data={listState.data}
                loading={listState.loading}
                busy={busy}
                error={listState.error}
                currentUserId={account?.id}
                currentUsername={account?.username}
                onSearch={keyword => {
                  setActionError("");
                  setNotice("");
                  setQuery({ keyword, page: 0 });
                }}
                onShowAll={() => {
                  setActionError("");
                  setNotice("");
                  setQuery({ ...EMPTY_QUERY });
                }}
                onPageChange={page => {
                  setActionError("");
                  setQuery(current => ({ ...current, page }));
                }}
                onRetry={() => reloadList()}
                onAdd={() => {
                  setActionError("");
                  setNotice("");
                  setEditor({ value: null });
                }}
                onEdit={row => void openEdit(row)}
                onDelete={requestDelete}
              />
            )}
          </div>
        </SiteLayout>
      </div>

      {deleteTarget ? (
        <StaffDeleteDialog
          target={deleteTarget}
          pending={busy}
          uncertain={deleteUncertain}
          error={deleteError}
          onClose={handleCloseDelete}
          onConfirm={() => void handleConfirmDelete()}
        />
      ) : null}
    </div>
  );
}
