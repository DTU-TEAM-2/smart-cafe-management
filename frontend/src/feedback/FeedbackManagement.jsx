import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "../auth/useAuth.js";
import { AdminIcon } from "../layout/AdminChrome.jsx";
import { AdminPagination, AdminSearchBar } from "../layout/AdminTableKit.jsx";
import { fetchFeedbackImageContent, imageUrl, readFeedback } from "./feedbackApi.js";
import { navigateHash, useHashRoute } from "../utils/hashNavigation.js";
import "./feedback.css";

const PAGE_SIZE = 20;

function parseFeedbackHashId(hash) {
  const match = /^#admin-feedback\/([^/?#]+)$/.exec(hash || "");
  if (!match) return null;
  try { return decodeURIComponent(match[1]); } catch { return match[1]; }
}
const MIN_FEEDBACK_DATE = "1000-01-01";
const MAX_FEEDBACK_DATE = "9998-12-31";
function dateLabel(value) {
  return value?.split("-").reverse().join("/") || "—";
}

function renderStars(rating) {
  const n = Math.max(0, Math.min(5, Number(rating) || 0));
  return "★".repeat(n) + "☆".repeat(5 - n);
}

export default function FeedbackManagement({ onForbidden }) {
  const { token, captureSession, isCurrentSession, expireSession } = useAuth();
  const [keyword, setKeyword] = useState("");
  const [date, setDate] = useState("");
  const [sort, setSort] = useState("newest");
  const [query, setQuery] = useState({ date: "", sort: "newest", q: "", revision: 0 });
  const [validation, setValidation] = useState("");

  function applyFilters(nextDate, nextSort, nextKeyword) {
    if (parseFeedbackHashId(window.location.hash)) navigateHash("#admin-feedback");
    if (nextDate && (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate) || nextDate < MIN_FEEDBACK_DATE || nextDate > MAX_FEEDBACK_DATE)) {
      setValidation("Vui lòng chọn ngày hợp lệ từ 1000-01-01 đến 9998-12-31.");
      setQuery(null);
      return;
    }
    setValidation("");
    setQuery(current => ({ date: nextDate, sort: nextSort, q: nextKeyword.trim(), revision: (current?.revision ?? 0) + 1 }));
  }

  return <section className="feedback-management" aria-label="Quản lý phản hồi">
    <AdminSearchBar
      title="Quản lý phản hồi"
      subtitle="Đánh giá và góp ý từ khách hàng"
      placeholder="Tìm nhanh phản hồi theo tên khách, email, nội dung…"
      value={keyword}
      onChange={setKeyword}
      onSubmit={value => applyFilters(date, sort, value)}
      onClear={() => applyFilters(date, sort, "")}
      extraControls={
        <>
          <input
            id="feedback-date"
            name="date"
            type="date"
            className="mfilm-filter-select"
            aria-label="Lọc theo ngày gửi"
            min={MIN_FEEDBACK_DATE}
            max={MAX_FEEDBACK_DATE}
            value={date}
            onChange={event => {
              const next = event.target.value;
              setDate(next);
              applyFilters(next, sort, query?.q ?? "");
            }}
          />
          <select
            id="feedback-sort"
            className="mfilm-filter-select"
            aria-label="Thứ tự sắp xếp"
            value={sort}
            onChange={event => {
              const nextSort = event.target.value;
              setSort(nextSort);
              applyFilters(date, nextSort, query?.q ?? "");
            }}
          >
            <option value="newest">Mới nhất</option>
            <option value="oldest">Cũ nhất</option>
          </select>
          <button
            type="button"
            className="mfilm-filter-pill"
            onClick={() => {
              setKeyword("");
              setDate("");
              setSort("newest");
              applyFilters("", "newest", "");
            }}
          >
            {date || keyword || sort !== "newest" ? "Đặt lại" : "Tải lại phản hồi"}
          </button>
        </>
      }
    />
    {validation && <p id="feedback-date-error" role="alert" className="feedback-error">{validation}</p>}
    {query && (
      <FeedbackResults
        key={`${token}:${JSON.stringify(query)}`}
        token={token}
        query={query}
        captureSession={captureSession}
        isCurrentSession={isCurrentSession}
        expireSession={expireSession}
        onForbidden={onForbidden}
      />
    )}
  </section>;
}

function FeedbackResults({ token, query, captureSession, isCurrentSession, expireSession, onForbidden }) {
  const hash = useHashRoute();
  const [resource, setResource] = useState({ loading: true });
  const [retry, setRetry] = useState(0);
  const selected = parseFeedbackHashId(hash);
  const setSelected = useCallback((nextId) => {
    if (nextId === null || nextId === undefined || nextId === "") {
      navigateHash("#admin-feedback");
    } else {
      navigateHash(`#admin-feedback/${encodeURIComponent(String(nextId))}`);
    }
  }, []);
  const [page, setPage] = useState(0);

  const handleAccessDenied = useCallback((error, snapshot) => {
    if (![401, 403].includes(error.status) || !isCurrentSession(snapshot)) return false;
    setSelected(null);
    setResource({ error });
    if (error.status === 401) expireSession(snapshot);
    else onForbidden?.();
    return true;
  }, [expireSession, isCurrentSession, onForbidden]);

  useEffect(() => {
    const snapshot = captureSession();
    const controller = new AbortController();
    setResource(prev => (prev.data ? { ...prev, loading: true, error: null } : { loading: true }));
    const params = new URLSearchParams({ page: String(page), size: String(PAGE_SIZE), sort: query.sort });
    if (query.date) params.set("date", query.date);
    if (query.q) params.set("q", query.q);
    Promise.resolve().then(() => {
      if (!controller.signal.aborted) return readFeedback(`?${params}`, token, controller.signal);
    }).then(data => {
      if (controller.signal.aborted || !isCurrentSession(snapshot)) return;
      if (!Array.isArray(data?.content) || !Number.isSafeInteger(data.totalElements) || data.totalElements < 0
          || data.page !== page || data.size !== PAGE_SIZE) throw new Error("Phản hồi máy chủ không hợp lệ.");
      const lastPage = Math.max(0, Math.ceil(data.totalElements / PAGE_SIZE) - 1);
      if (page > lastPage && !data.content.length) {
        setPage(lastPage);
        return;
      }
      setResource({ data });
    }).catch(error => {
      if (!controller.signal.aborted && isCurrentSession(snapshot) && !handleAccessDenied(error, snapshot)) {
        setResource({ error });
      }
    });
    return () => controller.abort();
  }, [token, query, page, retry, captureSession, isCurrentSession, handleAccessDenied]);

  const visibleItems = resource.data?.content ?? [];
  const totalElements = resource.data?.totalElements ?? 0;
  const totalPages = Math.ceil(totalElements / PAGE_SIZE);
  const selectedPreview = visibleItems.find(item => item.id === selected);

  return (
    <section aria-label="Danh sách phản hồi" aria-busy={Boolean(resource.loading)}>
      {resource.loading && !resource.data && <p role="status">Đang tải phản hồi…</p>}
      {resource.error && <FeedbackError error={resource.error} retry={() => { setSelected(null); setRetry(value => value + 1); }} />}
      {resource.data && (
        <div style={resource.loading ? { opacity: 0.68, transition: "opacity 0.15s ease" } : { transition: "opacity 0.15s ease" }}>
          <div className="mfilm-table-wrapper">
            <div className="mfilm-table-container">
              <div className="mfilm-table-scroll" role="region" aria-label="Bảng phản hồi" tabIndex={0}>
                <table className="mfilm-table">
                  <caption className="feedback-sr-only">Danh sách phản hồi — bấm biểu tượng mắt để xem chi tiết</caption>
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: "76px" }}>Mã</th>
                      <th scope="col">Khách hàng</th>
                      <th scope="col">Email</th>
                      <th scope="col" style={{ width: "120px" }}>Ngày gửi</th>
                      <th scope="col">Nội dung phản hồi</th>
                      <th scope="col" style={{ textAlign: "right", width: "96px" }}>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleItems.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: "center", padding: "36px 16px", color: "#b4a390" }}>
                          {query.q || query.date ? "Không tìm thấy phản hồi phù hợp." : "Chưa có phản hồi."}
                        </td>
                      </tr>
                    ) : (
                      visibleItems.map(item => (
                        <tr
                          key={item.id}
                          style={{ cursor: "pointer" }}
                          onClick={() => setSelected(item.id)}
                        >
                          <th scope="row">
                            <span className="feedback-code-id">#{item.id}</span>
                          </th>
                          <td>
                            <strong style={{ color: "#f9efe0", fontWeight: 600 }}>{item.creator}</strong>
                          </td>
                          <td style={{ color: "#bfb09e" }}>{item.email || "—"}</td>
                          <td style={{ whiteSpace: "nowrap", color: "#d5c6b4" }}>{dateLabel(item.date)}</td>
                          <td><span className="feedback-preview">{item.content}</span></td>
                          <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                            <div className="lecker-icon-actions" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                className="lecker-icon-btn is-view"
                                aria-label={`Xem phản hồi ${item.id}`}
                                title="Xem đầy đủ phản hồi"
                                onClick={() => setSelected(item.id)}
                              >
                                <AdminIcon name="eye" size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <AdminPagination
                page={resource.data.page}
                totalPages={totalPages}
                totalElements={totalElements}
                pageSize={PAGE_SIZE}
                noun="phản hồi"
                disabled={Boolean(resource.loading)}
                onPageChange={nextPage => {
                  setSelected(null);
                  setPage(nextPage);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {selected && resource.data ? (
        <FeedbackDetailModal
          key={selected}
          id={selected}
          preview={selectedPreview}
          token={token}
          captureSession={captureSession}
          isCurrentSession={isCurrentSession}
          onAccessDenied={handleAccessDenied}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </section>
  );
}

function FeedbackError({ error, retry }) {
  return <div role="alert" className="feedback-error"><p>{error.message}</p>
    {[401, 403].includes(error.status)
      ? <a className="lecker-btn-outline" href="#login">Đăng nhập lại</a>
      : <button type="button" className="lecker-btn-outline" onClick={retry}>Thử lại</button>}
  </div>;
}

function FeedbackDetailModal({ id, preview, token, captureSession, isCurrentSession, onAccessDenied, onClose }) {
  const dialogRef = useRef(null);
  const [resource, setResource] = useState({ loading: true });
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  useEffect(() => {
    const snapshot = captureSession ? captureSession() : null;
    const controller = new AbortController();
    setResource(prev => (prev.data ? { ...prev, loading: true, error: null } : { loading: true }));
    readFeedback(`/${encodeURIComponent(id)}`, token, controller.signal).then(data => {
      if (data.id !== id || !Array.isArray(data.images)) throw new Error("Phản hồi máy chủ không hợp lệ.");
      if (!controller.signal.aborted && isCurrentSession(snapshot)) setResource({ data });
    }).catch(error => {
      if (!controller.signal.aborted && isCurrentSession(snapshot) && !onAccessDenied(error, snapshot)) {
        setResource({ error });
      }
    });
    return () => controller.abort();
  }, [id, token, retry, captureSession, isCurrentSession, onAccessDenied]);

  const data = resource.data;
  const displayName = data?.creator || preview?.creator || `Phản hồi #${id}`;
  const displayInitial = displayName.trim().charAt(0).toUpperCase() || "K";
  const formattedTime = data?.createdAt
    ? new Date(data.createdAt).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" })
    : dateLabel(data?.date || preview?.date);

  return createPortal(
    <dialog
      ref={dialogRef}
      className="lecker-detail-dialog is-wide"
      aria-labelledby="feedback-detail-modal-title"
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
          <div className="lecker-detail-photo-fallback" aria-hidden="true" style={{ fontSize: 22, fontWeight: 700, fontFamily: "Playfair Display, Georgia, serif" }}>
            {displayInitial}
          </div>
          <div style={{ minWidth: 0 }}>
            <span className="lecker-detail-eyebrow">Chi tiết phản hồi khách hàng</span>
            <h2 id="feedback-detail-modal-title">{displayName}</h2>
            <div className="lecker-detail-sub">
              <span>Mã #{id}</span>
              {data?.rating != null ? (
                <span className="lecker-detail-stars" aria-label={`Đánh giá ${data.rating} trên 5 sao`}>
                  <span>{renderStars(data.rating)}</span>
                  <span>{data.rating}/5</span>
                </span>
              ) : null}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="lecker-icon-btn"
          aria-label="Đóng chi tiết phản hồi"
          title="Đóng"
          onClick={onClose}
        >
          <AdminIcon name="close" size={16} />
        </button>
      </div>

      <div aria-busy={Boolean(resource.loading)} style={resource.loading && data ? { opacity: 0.7, transition: "opacity 0.15s ease" } : { transition: "opacity 0.15s ease" }}>
        {resource.loading && !data && <p role="status" style={{ marginTop: 18, color: "#c2b29e" }}>Đang tải chi tiết phản hồi…</p>}
        {resource.error && <div style={{ marginTop: 18 }}><FeedbackError error={resource.error} retry={() => setRetry(value => value + 1)} /></div>}

        {data && (
          <>
            <dl className="lecker-detail-grid">
              <div className="lecker-detail-item">
                <dt className="lecker-detail-label">Mã phản hồi</dt>
                <dd className="lecker-detail-value is-gold" style={{ margin: 0 }}>#{data.id}</dd>
              </div>
              <div className="lecker-detail-item">
                <dt className="lecker-detail-label">Thời gian gửi</dt>
                <dd className="lecker-detail-value" style={{ margin: 0 }}>{formattedTime}</dd>
              </div>
              <div className="lecker-detail-item">
                <dt className="lecker-detail-label">Khách hàng</dt>
                <dd className="lecker-detail-value" style={{ margin: 0 }}>{data.creator}</dd>
              </div>
              <div className="lecker-detail-item">
                <dt className="lecker-detail-label">Email liên hệ</dt>
                <dd className="lecker-detail-value" style={{ margin: 0 }}>{data.email || "—"}</dd>
              </div>
            </dl>

            <h3 className="lecker-detail-section-title">Nội dung phản hồi</h3>
            <p className="lecker-detail-quote">{data.content}</p>

            <h3 className="lecker-detail-section-title">Ảnh đính kèm ({data.images.length})</h3>
            {data.images.length ? (
              <div className="feedback-images">
                {data.images.map(image => (
                  <FeedbackImage
                    key={image.id}
                    feedbackId={id}
                    image={image}
                    token={token}
                    captureSession={captureSession}
                    isCurrentSession={isCurrentSession}
                    onAccessDenied={onAccessDenied}
                  />
                ))}
              </div>
            ) : (
              <p className="lecker-detail-note" style={{ marginTop: 0 }}>Khách hàng không đính kèm hình ảnh cho phản hồi này.</p>
            )}
          </>
        )}
      </div>

      <div className="lecker-detail-footer">
        <button type="button" className="lecker-btn-gold" onClick={onClose}>
          Đóng
        </button>
      </div>
    </dialog>,
    document.body,
  );
}

function FeedbackImage({ feedbackId, image, token, captureSession, isCurrentSession, onAccessDenied }) {
  const [src, setSrc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let objectUrl = null;
    let cancelled = false;
    const snapshot = captureSession ? captureSession() : null;
    const controller = new AbortController();

    setLoading(true);
    setFailure(null);
    setSrc(null);

    if (token && feedbackId && image.id) {
      Promise.resolve()
        .then(() => controller.signal.aborted ? null : fetchFeedbackImageContent(feedbackId, image.id, token, controller.signal))
        .then(url => {
          if (!cancelled && isCurrentSession(snapshot)) {
            objectUrl = url;
            setSrc(url);
            setLoading(false);
          } else if (url && typeof URL.revokeObjectURL === "function") {
            URL.revokeObjectURL(url);
          }
        })
        .catch((error) => {
          if (cancelled || !isCurrentSession(snapshot)) return;
          if (onAccessDenied(error, snapshot)) return;
          const fallback = imageUrl(image.url);
          if (fallback && !fallback.includes("storage.googleapis.com")) {
            setSrc(fallback);
            setLoading(false);
          } else {
            const retryable = !error.status || error.status === 408 || error.status === 429 || error.status >= 500;
            setFailure(retryable ? "retryable" : "unavailable");
            setLoading(false);
          }
        });
    } else {
      const fallback = imageUrl(image.url);
      if (fallback) {
        setSrc(fallback);
        setLoading(false);
      } else {
        setFailure("unavailable");
        setLoading(false);
      }
    }

    return () => {
      cancelled = true;
      controller.abort();
      if (objectUrl && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [feedbackId, image.id, image.url, token, captureSession, isCurrentSession, onAccessDenied, retry]);

  if (loading) {
    return <p role="status" className="feedback-muted">Đang tải ảnh…</p>;
  }

  if (!src || failure) {
    return (
      <div className="feedback-image-state">
        <p className="feedback-muted">Ảnh chưa khả dụng hoặc chưa được cấp quyền xem.</p>
        {failure === "retryable" && token && (
          <button
            type="button"
            className="lecker-btn-outline"
            aria-label={`Thử tải lại ảnh ${image.id}`}
            onClick={() => {
              setLoading(true);
              setRetry(value => value + 1);
            }}
          >
            Thử tải lại ảnh
          </button>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`Ảnh đính kèm phản hồi ${image.id}`}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailure("retryable")}
    />
  );
}
