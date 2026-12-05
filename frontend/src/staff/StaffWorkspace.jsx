import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import LeaveProfileDialog from "../account/LeaveProfileDialog.jsx";
import { useAuth } from "../auth/AuthContext.jsx";
import SiteLayout from "../layout/SiteLayout.jsx";
import StaffDeleteDialog from "./StaffDeleteDialog.jsx";
import StaffEditor from "./StaffEditor.jsx";
import StaffList from "./StaffList.jsx";
import { deleteStaff, getStaffDetail, listStaff, reconcileStaffSave, saveStaff } from "./staffApi.js";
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

export default function StaffWorkspace({
  layout,
  account,
  suspended = false,
  verificationFailed = false,
  onRetryVerification,
  recheckIdentity,
  getVerifiedAccount,
  authorization: header,
  expiryNotice,
  onDirtyChange,
}) {
  const { captureSession, isCurrentSession, expireSession, sessionGeneration } = useAuth();
  const sessionRef = useRef(null);
  const suspendedRef = useRef(suspended);
  suspendedRef.current = suspended;
  const editorDirtyRef = useRef(false);
  const editorUncertainRef = useRef(false);

  const authorization = useMemo(() => {
    const snapshot = captureSession();
    sessionRef.current = snapshot;
    return {
      header,
      onUnauthorized: () => {
        if (header === `Bearer ${snapshot.token}` && isCurrentSession(snapshot)) {
          expireSession(snapshot);
        }
      },
      onForbidden: () => {
        if (header === `Bearer ${snapshot.token}` && isCurrentSession(snapshot)) {
          recheckIdentity?.();
        }
      },
    };
  }, [header, sessionGeneration, captureSession, isCurrentSession, expireSession, recheckIdentity]);

  const [query, setQuery] = useState(EMPTY_QUERY);
  const [listState, setListState] = useState({ loading: true, data: null, error: "" });
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState(null);
  const [confirmLeaveEditor, setConfirmLeaveEditor] = useState(false);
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
    const requestSnapshot = sessionRef.current;
    setListState(prev => ({ ...prev, loading: true, error: "" }));

    listStaff({ ...query, size: STAFF_PAGE_SIZE }, authorization, controller.signal)
      .then(data => {
        if (controller.signal.aborted || !isCurrentSession(requestSnapshot)) return;
        const lastPage = Math.max(0, data.totalPages - 1);
        if (data.totalElements > 0 && query.page > lastPage) {
          setQuery(current => (current.page > lastPage ? { ...current, page: lastPage } : current));
          return;
        }
        setListState({ loading: false, data, error: "" });
      })
      .catch(error => {
        if (controller.signal.aborted || !isCurrentSession(requestSnapshot)) return;
        setListState({ loading: false, data: null, error: error.message });
      });

    return () => controller.abort();
  }, [query, revision, authorization, isCurrentSession]);

  useEffect(() => () => actionLockRef.current?.abort(), []);

  useEffect(() => {
    if (!editor && !suspended) {
      headingRef.current?.focus();
    }
  }, [editor, suspended]);

  const handleEditorDirtyChange = useCallback(
    value => {
      editorDirtyRef.current = Boolean(value);
      onDirtyChange?.(Boolean(value));
    },
    [onDirtyChange],
  );

  const handleEditorUncertainChange = useCallback(value => {
    editorUncertainRef.current = Boolean(value);
  }, []);

  const assertVerifiedAdmin = useCallback(() => {
    const verified = getVerifiedAccount ? getVerifiedAccount() : account;
    if (
      suspendedRef.current ||
      !verified ||
      verified.role !== "ADMIN" ||
      !isCurrentSession(sessionRef.current)
    ) {
      recheckIdentity?.();
      throw Object.assign(new Error("Phiên quản trị đang được xác minh lại. Vui lòng đợi trước khi thao tác."), {
        status: 403,
      });
    }
  }, [account, getVerifiedAccount, isCurrentSession, recheckIdentity]);

  const closeEditor = useCallback(
    (shouldRefresh = false) => {
      setConfirmLeaveEditor(false);
      editorDirtyRef.current = false;
      editorUncertainRef.current = false;
      onDirtyChange?.(false);
      setEditor(null);
      setActionError("");
      if (shouldRefresh) {
        setRevision(value => value + 1);
      }
    },
    [onDirtyChange],
  );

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
    if (busy || suspended) return;
    setActionError("");
    setNotice("");
    if (!row) {
      setActionError("Vui lòng chọn nhân viên trước khi sửa.");
      return;
    }
    try {
      await runAction(async signal => {
        assertVerifiedAdmin();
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
    if (busy || suspended) return;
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
        assertVerifiedAdmin();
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
      assertVerifiedAdmin();
      const editing = Boolean(editor?.value);
      const saved = await saveStaff(
        formData,
        {
          editing,
          id: editor?.value?.id ?? null,
          version: formData.version ?? editor?.value?.version ?? null,
          expectedUsername: editor?.value?.username ?? null,
        },
        authorization,
        signal,
        uploadedImagesRef.current,
      );
      if (signal.aborted) return;
      closeEditor(false);
      reloadList(
        editing
          ? `Đã cập nhật thông tin nhân viên ${saved.fullName} (@${saved.username}).`
          : `Đã thêm nhân viên ${saved.fullName} (@${saved.username}). Hướng dẫn nhân viên dùng chức năng Quên mật khẩu trên màn hình đăng nhập để đặt mật khẩu lần đầu.`,
      );
    });
  }

  async function handleReconcileSave(pendingSave) {
    const verified = await runAction(async signal => {
      assertVerifiedAdmin();
      return reconcileStaffSave(pendingSave, authorization, signal);
    });
    if (!verified) return;
    closeEditor(false);
    reloadList(
      pendingSave.editing
        ? `Đã kiểm tra: thông tin nhân viên ${verified.fullName} (@${verified.username}) đã được cập nhật trên máy chủ.`
        : `Đã kiểm tra: nhân viên ${verified.fullName} (@${verified.username}) đã được tạo trên máy chủ. Hướng dẫn nhân viên dùng chức năng Quên mật khẩu trên màn hình đăng nhập để đặt mật khẩu lần đầu.`,
    );
  }

  async function handleReloadEditorDetail() {
    if (!editor?.value?.id) return null;
    return runAction(async signal => {
      assertVerifiedAdmin();
      return getStaffDetail(editor.value.id, authorization, signal);
    });
  }

  function handleRebaseEditor(nextSnapshot) {
    if (!nextSnapshot) return;
    setEditor(current => (current ? { value: nextSnapshot } : current));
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
                if (!item.current || !editor) return;
                event.preventDefault();
                if (busy || suspended) return;
                if (editorDirtyRef.current) {
                  setConfirmLeaveEditor(true);
                  return;
                }
                closeEditor(false);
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

            {!suspended && notice ? (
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

            {!suspended && actionError ? (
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
                key={editor.value ? `edit:${editor.value.id}` : "create-staff"}
                initialValue={editor.value}
                isSelf={isSelfAccount(editor.value)}
                saving={busy}
                paused={suspended}
                verificationFailed={verificationFailed}
                onRetryVerification={onRetryVerification}
                onSave={handleSaveEditor}
                onReconcileSave={handleReconcileSave}
                onReloadDetail={editor.value ? handleReloadEditorDetail : undefined}
                onRebaseEditor={handleRebaseEditor}
                onBack={closeEditor}
                onDirtyChange={handleEditorDirtyChange}
                onUncertainChange={handleEditorUncertainChange}
              />
            ) : suspended ? (
              <section className="staff-panel" aria-live="polite">
                <p role={verificationFailed ? "alert" : "status"}>
                  {verificationFailed
                    ? "Chưa xác minh được quyền quản trị. Dữ liệu nhân sự tạm thời được ẩn để bảo vệ thông tin."
                    : "Đang xác minh lại quyền quản trị…"}
                </p>
                {verificationFailed && onRetryVerification ? (
                  <button type="button" className="staff-button secondary" onClick={onRetryVerification}>
                    Thử xác minh lại
                  </button>
                ) : null}
              </section>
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

      {!suspended && confirmLeaveEditor ? (
        <LeaveProfileDialog
          onCancel={() => setConfirmLeaveEditor(false)}
          onLeave={() => closeEditor(editorUncertainRef.current)}
        />
      ) : null}

      {!suspended && deleteTarget ? (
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
