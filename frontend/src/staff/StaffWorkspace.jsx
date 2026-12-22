import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import LeaveProfileDialog from "../account/LeaveProfileDialog.jsx";
import { useAuth } from "../auth/AuthContext.jsx";
import AdminShell from "../layout/AdminChrome.jsx";
import StaffDeleteDialog from "./StaffDeleteDialog.jsx";
import StaffDetailModal from "./StaffDetailModal.jsx";
import StaffEditor from "./StaffEditor.jsx";
import StaffList from "./StaffList.jsx";
import { deleteStaff, getStaffDetail, listStaff, reconcileStaffSave, saveStaff } from "./staffApi.js";
import { navigateHash, useHashRoute } from "../utils/hashNavigation.js";
import { STAFF_PAGE_SIZE } from "./staffValidation.js";
import "./staff.css";

const EMPTY_QUERY = { keyword: "", role: "", page: 0 };

function parseStaffHash(hash) {
  if (hash === "#admin-staff/new") return { mode: "new", id: null };
  const editMatch = /^#admin-staff\/edit\/([1-9][0-9]{0,18})$/.exec(hash || "");
  if (editMatch) return { mode: "edit", id: editMatch[1] };
  const detailMatch = /^#admin-staff\/detail\/([1-9][0-9]{0,18})$/.exec(hash || "");
  if (detailMatch) return { mode: "detail", id: detailMatch[1] };
  return { mode: "list", id: null };
}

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

  const hash = useHashRoute();
  const routeState = useMemo(() => parseStaffHash(hash), [hash]);
  const [query, setQuery] = useState(EMPTY_QUERY);
  const [listState, setListState] = useState({ loading: true, data: null, error: "" });
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState(() => (routeState.mode === "new" ? { value: null } : null));
  const [detailTarget, setDetailTarget] = useState(null);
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
        if (query.page > lastPage) {
          setQuery(current => current === query ? { ...current, page: lastPage } : current);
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

  useEffect(() => {
    if (routeState.mode === "list") {
      setEditor(null);
      setDetailTarget(null);
      return;
    }
    if (routeState.mode === "new") {
      setDetailTarget(null);
      setEditor(current => (current && !current.value ? current : { value: null }));
      return;
    }
    if (routeState.mode === "detail" && routeState.id) {
      setEditor(null);
      if (detailTarget?.id === routeState.id) return;
      setDetailTarget(null);
      const controller = new AbortController();
      getStaffDetail(routeState.id, authorization, controller.signal)
        .then(detail => {
          if (!controller.signal.aborted) setDetailTarget(detail);
        })
        .catch(error => {
          if (!controller.signal.aborted) {
            setActionError(error.message);
            navigateHash("#admin-staff");
          }
        });
      return () => controller.abort();
    }
    if (routeState.mode === "edit" && routeState.id) {
      setDetailTarget(null);
      if (editor?.value && String(editor.value.id) === String(routeState.id)) return;
      const controller = new AbortController();
      getStaffDetail(routeState.id, authorization, controller.signal)
        .then(detail => {
          if (!controller.signal.aborted) setEditor({ value: detail });
        })
        .catch(error => {
          if (!controller.signal.aborted) {
            setActionError(error.message);
            navigateHash("#admin-staff");
          }
        });
      return () => controller.abort();
    }
  }, [routeState.mode, routeState.id, authorization, detailTarget?.id, editor?.value]);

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
      navigateHash("#admin-staff");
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
          setDetailTarget(null);
          setEditor({ value: detail });
          navigateHash(`#admin-staff/edit/${encodeURIComponent(String(detail.id))}`);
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
      setActionError("Không được phép xóa tài khoản Quản trị viên theo quy định hệ thống.");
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
        const removedId = String(deleteTarget.id);
        await deleteStaff(deleteTarget.id, authorization, signal);
        if (signal.aborted) return;
        const deletedName = deleteTarget.fullName;
        setListState(prev => {
          if (!prev.data?.content) return prev;
          const nextContent = prev.data.content.filter(row => String(row.id) !== removedId);
          return {
            ...prev,
            data: { ...prev.data, content: nextContent, totalElements: Math.max(0, prev.data.totalElements - 1) },
          };
        });
        setDeleteTarget(null);
        reloadList(`Đã ngừng hoạt động: ${deletedName}.`);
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

  async function handleBulkDelete(targets) {
    if (!targets || targets.length === 0) return;
    await runAction(async (signal) => {
      assertVerifiedAdmin();
      const removedIds = new Set();
      for (const row of targets) {
        if (signal.aborted) return;
        await deleteStaff(row.id, authorization, signal);
        removedIds.add(String(row.id));
      }
      if (!signal.aborted) {
        setListState(prev => {
          if (!prev.data?.content) return prev;
          const nextContent = prev.data.content.filter(row => !removedIds.has(String(row.id)));
          return {
            ...prev,
            data: { ...prev.data, content: nextContent, totalElements: Math.max(0, prev.data.totalElements - removedIds.size) },
          };
        });
        reloadList(`Đã ngừng hoạt động ${targets.length} nhân viên.`);
      }
    });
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
      setListState(prev => {
        if (!prev.data?.content) return prev;
        const list = prev.data.content;
        const nextContent = editing
          ? list.map(row => (String(row.id) === String(saved.id) ? { ...row, ...saved } : row))
          : [saved, ...list.filter(row => String(row.id) !== String(saved.id))];
        return {
          ...prev,
          data: {
            ...prev.data,
            content: nextContent,
            totalElements: editing ? prev.data.totalElements : prev.data.totalElements + 1,
          },
        };
      });
      if (isSelfAccount(saved)) {
        recheckIdentity?.();
      }
      closeEditor(false);
      reloadList(
        editing
          ? `Đã cập nhật nhân viên ${saved.fullName}.`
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
        ? `Đã xác nhận cập nhật ${verified.fullName}.`
        : `Đã xác nhận thêm mới ${verified.fullName}. Hướng dẫn nhân viên dùng chức năng Quên mật khẩu trên màn hình đăng nhập để đặt mật khẩu lần đầu.`,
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

  function handleBackFromStaff() {
    if (editor) {
      if (busy || suspended) return;
      if (editorDirtyRef.current) {
        setConfirmLeaveEditor(true);
        return;
      }
      closeEditor(false);
      return;
    }
    if (layout?.onNavigate) layout.onNavigate("#admin");
    else window.location.hash = "#admin";
  }

  return (
    <>
      <AdminShell
        role="ADMIN"
        activeHref="#admin-staff"
        layout={layout}
        expiryNotice={expiryNotice}
        className="staff-workspace-host"
        backHref="#admin"
        backLabel={editor ? "Quay lại danh sách nhân viên" : "Quay lại bảng điều khiển"}
        onBack={handleBackFromStaff}
        onNavSelect={(event, href) => {
          if (href !== "#admin-staff" || !editor) return false;
          event.preventDefault();
          if (busy || suspended) return true;
          if (editorDirtyRef.current) {
            setConfirmLeaveEditor(true);
            return true;
          }
          closeEditor(false);
          return true;
        }}
        crumbs={
          editor
            ? [
                { label: "Quản trị", href: "#admin" },
                { label: "Nhân viên", href: "#admin-staff", onClick: handleBackFromStaff },
                { label: editor.value ? `Chỉnh sửa @${editor.value.username}` : "Thêm nhân viên" },
              ]
            : [
                { label: "Quản trị", href: "#admin" },
                { label: "Quản lý nhân viên" },
              ]
        }
      >
        <div className="staff-workspace-inner">
          <div className="staff-content">
            {editor ? (
              <div className="staff-page-heading">
                <h1 id="staff-page-title" ref={headingRef} tabIndex={-1}>
                  {editor.value ? "Chỉnh sửa nhân viên" : "Thêm mới nhân viên"}
                </h1>
                <p>LECKER Coffee Cafe • Hệ thống quản lý quán cà phê</p>
              </div>
            ) : null}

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
                onBack={(uncertain) => {
                  if (uncertain) {
                    closeEditor(true);
                    return;
                  }
                  handleBackFromStaff();
                }}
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
                headingRef={headingRef}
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
                  setQuery(current => ({ ...current, keyword: keyword.trim(), page: 0 }));
                }}
                onRoleChange={role => setQuery(current => ({ ...current, role, page: 0 }))}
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
                  navigateHash("#admin-staff/new");
                }}
                onView={row => {
                  setDetailTarget(row);
                  navigateHash(`#admin-staff/detail/${encodeURIComponent(String(row.id))}`);
                }}
                onEdit={row => void openEdit(row)}
                onDelete={requestDelete}
                onBulkDelete={handleBulkDelete}
              />
            )}
          </div>
        </div>
      </AdminShell>

      {!suspended && confirmLeaveEditor ? (
        <LeaveProfileDialog
          onCancel={() => setConfirmLeaveEditor(false)}
          onLeave={() => closeEditor(editorUncertainRef.current)}
        />
      ) : null}

      {!suspended && routeState.mode === "detail" && detailTarget?.id === routeState.id ? (
        <StaffDetailModal
          staff={detailTarget}
          isSelf={isSelfAccount(detailTarget)}
          busy={busy}
          onClose={() => {
            setDetailTarget(null);
            navigateHash("#admin-staff");
          }}
          onEdit={row => void openEdit(row)}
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
    </>
  );
}
