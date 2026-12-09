import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth/useAuth.js";
import { fetchFeedbackImageContent, imageUrl, readFeedback } from "./feedbackApi.js";
import "./feedback.css";

const PAGE_SIZE = 20;
const MIN_FEEDBACK_DATE = "1000-01-01";
const MAX_FEEDBACK_DATE = "9998-12-31";
function dateLabel(value) {
  return value?.split("-").reverse().join("/") || "—";
}

export default function FeedbackManagement({ onForbidden }) {
  const { token, captureSession, isCurrentSession, expireSession } = useAuth();
  const [date, setDate] = useState("");
  const [sort, setSort] = useState("newest");
  const [query, setQuery] = useState({ date: "", page: 0, sort: "newest", revision: 0 });
  const [validation, setValidation] = useState("");

  function search(event) {
    event.preventDefault();
    const dateInput = event.currentTarget.elements.namedItem("date");
    if (!date || !dateInput.validity.valid) {
      setValidation(date
        ? `Enter a date from ${MIN_FEEDBACK_DATE} to ${MAX_FEEDBACK_DATE}.`
        : "Please enter a keyword!");
      setQuery(null);
      return;
    }
    setValidation("");
    setQuery({ date, page: 0, sort, revision: Date.now() });
  }
  return <section className="feedback-management" aria-labelledby="feedback-title">
    <p className="eyebrow">ADMIN · MANAGE · FEEDBACK</p>
    <h2 id="feedback-title">Feedback Management</h2>
    <form className="feedback-toolbar" onSubmit={search} noValidate>
      <label htmlFor="feedback-date">Search by Date<input id="feedback-date" name="date" type="date" min={MIN_FEEDBACK_DATE} max={MAX_FEEDBACK_DATE}
        value={date} onChange={event => { setDate(event.target.value); setValidation(""); }} aria-invalid={Boolean(validation)}
        aria-describedby={validation ? "feedback-date-error" : "feedback-date-help"} /></label>
      <label htmlFor="feedback-sort">Thứ tự<select id="feedback-sort" value={sort} onChange={event => {
        setSort(event.target.value);
        const nextSort = event.target.value;
        setQuery(current => current && ({ ...current, page: 0, sort: nextSort, revision: Date.now() }));
      }}><option value="newest">Mới nhất</option><option value="oldest">Cũ nhất</option></select></label>
      <button type="submit" className="btn-primary">Search</button>
      <button type="button" className="btn-secondary" onClick={() => {
        setDate(""); setValidation(""); setQuery({ date: "", page: 0, sort, revision: Date.now() });
      }}>Show All</button>
    </form>
    <p id="feedback-date-help" className="feedback-muted">Ngày tại quán (Asia/Ho_Chi_Minh).</p>
    {validation && <p id="feedback-date-error" role="alert" className="feedback-error">{validation}</p>}
    {query && (
      <FeedbackResults
        key={`${token}:${JSON.stringify(query)}`}
        token={token}
        query={query}
        onPage={page => setQuery({ ...query, page })}
        captureSession={captureSession}
        isCurrentSession={isCurrentSession}
        expireSession={expireSession}
        onForbidden={onForbidden}
      />
    )}
  </section>;
}

function FeedbackResults({ token, query, onPage, captureSession, isCurrentSession, expireSession, onForbidden }) {
  const [resource, setResource] = useState({ loading: true });
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState(null);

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
    setResource({ loading: true });
    const params = new URLSearchParams({ page: String(query.page), size: String(PAGE_SIZE), sort: query.sort });
    if (query.date) params.set("date", query.date);
    // Skip requests for effects already cancelled by navigation or StrictMode cleanup.
    Promise.resolve().then(() => {
      if (!controller.signal.aborted) return readFeedback(`?${params}`, token, controller.signal);
    }).then(data => {
      if (controller.signal.aborted || !isCurrentSession(snapshot)) return;
      if (!Array.isArray(data?.content) || !Number.isSafeInteger(data.totalElements) || data.totalElements < 0) throw new Error("Phản hồi máy chủ không hợp lệ.");
      setResource({ data });
    }).catch(error => {
      if (!controller.signal.aborted && isCurrentSession(snapshot) && !handleAccessDenied(error, snapshot)) {
        setResource({ error });
      }
    });
    return () => controller.abort();
  }, [token, query, retry, captureSession, isCurrentSession, handleAccessDenied]);
  return <div className="feedback-columns">
    <section className="feedback-panel" aria-label="Danh sách phản hồi" aria-busy={Boolean(resource.loading)}>
      {resource.loading && <p role="status">Đang tải phản hồi…</p>}
      {resource.error && <FeedbackError error={resource.error} retry={() => { setSelected(null); setRetry(value => value + 1); }} />}
      {resource.data && <>
        <p className="feedback-muted">{resource.data.totalElements} phản hồi · Trang {query.page + 1}</p>
        <div className="feedback-table-wrap" role="region" aria-label="Bảng phản hồi, cuộn ngang trên màn hình nhỏ" tabIndex={0}><table className="feedback-table">
          <caption className="feedback-sr-only">Danh sách Feedback — chọn một hàng hoặc nút ID để xem chi tiết</caption>
          <thead><tr>{["ID", "Creator", "Email", "Date", "Feedback"].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{resource.data.content.map(item => <tr
            key={item.id}
            className={`feedback-row ${selected === item.id ? "is-selected" : ""}`}
            onClick={() => setSelected(item.id)}
          >
            <th scope="row">
              <button
                type="button"
                className="feedback-select"
                aria-pressed={selected === item.id}
                aria-label={`Xem phản hồi ${item.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelected(item.id);
                }}
              >
                #{item.id}
              </button>
            </th>
            <td className="feedback-cell-creator">{item.creator}</td>
            <td className="feedback-cell-email">{item.email}</td>
            <td className="feedback-cell-date">{dateLabel(item.date)}</td>
            <td className="feedback-cell-content"><span className="feedback-preview">{item.content}</span></td>
          </tr>)}</tbody>
        </table></div>
        {resource.data.content.length === 0 && <p role="status">{query.date ? "Not found!" : "Chưa có phản hồi."}</p>}
        <nav className="feedback-pagination" aria-label="Phân trang phản hồi">
          <button type="button" disabled={query.page === 0} onClick={() => onPage(query.page - 1)}>Trang trước</button>
          <button type="button" disabled={(query.page + 1) * PAGE_SIZE >= resource.data.totalElements} onClick={() => onPage(query.page + 1)}>Trang sau</button>
        </nav>
      </>}
    </section>
    <aside className="feedback-panel feedback-detail" aria-label="Chi tiết phản hồi">
      <h3>Feedback's Info</h3>
      {selected && resource.data ? (
        <FeedbackDetail
          key={selected}
          id={selected}
          token={token}
          captureSession={captureSession}
          isCurrentSession={isCurrentSession}
          onAccessDenied={handleAccessDenied}
        />
      ) : (
        <p className="feedback-muted">Chọn một phản hồi để xem thông tin.</p>
      )}
    </aside>
  </div>;
}

function FeedbackError({ error, retry }) {
  return <div role="alert" className="feedback-error"><p>{error.message}</p>
    {[401, 403].includes(error.status) ? <a href="#login">Đăng nhập lại</a> : <button type="button" onClick={retry}>Thử lại</button>}
  </div>;
}

function FeedbackDetail({ id, token, captureSession, isCurrentSession, onAccessDenied }) {
  const [resource, setResource] = useState({ loading: true });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const snapshot = captureSession ? captureSession() : null;
    const controller = new AbortController();
    setResource({ loading: true });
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
  return <div aria-busy={Boolean(resource.loading)}>
    {resource.loading && <p role="status">Đang tải chi tiết…</p>}
    {resource.error && <FeedbackError error={resource.error} retry={() => setRetry(value => value + 1)} />}
    {data && <><dl>{[["ID", data.id], ["Creator", data.creator], ["Email", data.email], ["Date", dateLabel(data.date)], ["Rating", `${data.rating}/5`]].map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <h4>Content</h4><p className="feedback-content">{data.content}</p><h4>Ảnh đính kèm</h4>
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
        <p>Không có ảnh đính kèm.</p>
      )}
    </>}
  </div>;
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
      // Skip the request when an effect was already cleaned up (including StrictMode).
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
    return <p role="status">Đang tải ảnh…</p>;
  }

  if (!src || failure) {
    return (
      <div className="feedback-image-state">
        <p>Ảnh chưa khả dụng hoặc chưa được cấp quyền xem.</p>
        {failure === "retryable" && token && (
          <button
            type="button"
            className="feedback-image-retry"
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
