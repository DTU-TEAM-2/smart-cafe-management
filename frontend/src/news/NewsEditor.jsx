import { useCallback, useEffect, useRef, useState } from "react";
import { stripJavaText } from "../javaText.js";
import { NavArrows } from "../layout/AdminChrome.jsx";
import { prepareUploadImage } from "../utils/prepareUploadImage.js";
import NewsArchiveDialog from "./NewsArchiveDialog.jsx";
import NewsImage from "./NewsImage.jsx";
import AutoGrowTextarea from "../components/AutoGrowTextarea.jsx";
import NewsRichEditor from "./NewsRichEditor.jsx";
import { audienceNames, hasNewsVersion, isNewsDetail, isNewsId, newsError, isUncertainNewsWrite } from "./newsApi.js";

const emptyDraft = () => ({ title: "", summary: "", body: "", slug: "", status: "DRAFT", audiences: [], images: [] });
const length = value => [...value].length;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const sameList = (first, second) => Array.isArray(first) && first.length === second.length
  && first.every((value, index) => value === second[index]);

function canPreviewRecovery({ slug, body }) {
  return body?.slug === slug && typeof body.title === "string" && typeof body.body === "string"
    && (body.summary == null || typeof body.summary === "string")
    && (body.status === "DRAFT" || body.status === "PUBLISHED")
    && Array.isArray(body.audiences) && body.audiences.length > 0
    && body.audiences.every(audience => typeof audience === "string" && Object.hasOwn(audienceNames, audience))
    && Array.isArray(body.imageMediaIds) && body.imageMediaIds.every(isNewsId);
}

function matchesWrite(post, { body, slug, version }) {
  return post.version === version && post.slug === slug && post.title === body.title
    && (post.summary || null) === (body.summary || null) && post.body === body.body && post.status === body.status
    && Array.isArray(post.audiences) && sameList(post.audiences.slice().sort(), body.audiences.slice().sort())
    && Array.isArray(post.images) && sameList(post.images.map(image => image?.mediaId), body.imageMediaIds);
}

function toDraft(post) {
  return { title: post.title, summary: post.summary || "", body: post.body, slug: post.slug, status: post.status,
    audiences: post.audiences, images: post.images.map(image => ({ mediaId: image.mediaId, url: image.secureUrl })) };
}

function autoSlug(title) {
  const stem = title.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("đ", "d")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 140).replace(/-$/, "");
  const suffix = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
  return `${stem || "news"}-${suffix}`;
}

export default function NewsEditor({ id, accountId, authorization, request, setNavigationGuard, paused, verificationFailed, inShell = false }) {
  const [destination, setDestination] = useState(null);
  useEffect(() => {
    if (!paused && destination) location.hash = destination;
  }, [paused, destination]);
  const [draft, setDraft] = useState(emptyDraft), [original, setOriginal] = useState(() => JSON.stringify(emptyDraft()));
  const [etag, setEtag] = useState(null), [state, setState] = useState(id ? "loading" : "ready");
  const [busy, setBusy] = useState(false), [uploading, setUploading] = useState(false), [error, setError] = useState("");
  const [errorFocus, setErrorFocus] = useState(0);
  const [invalid, setInvalid] = useState({}), [conflict, setConflict] = useState(false);
  const controller = useRef(null), errorRef = useRef(null), blocked = useRef(false);
  const deleteDialog = useRef(null);
  const storageKey = `lecker_news_pending:${accountId}`;
  const [pending, setPending] = useState(() => {
    if (id) return null;
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey));
      if (typeof saved?.slug !== "string" || saved.slug.length > 180 || !slugPattern.test(saved.slug)) return null;
      return { slug: saved.slug, body: saved.body ?? null };
    } catch { return null; }
  });
  const [uploadUncertain, setUploadUncertain] = useState(false);
  const [editUncertain, setEditUncertain] = useState(null);
  const [saveNotice, setSaveNotice] = useState("");
  const [found, setFound] = useState(null);
  const operation = useRef(null);
  function beginOperation() {
    const signal = controller.current?.signal;
    if (!signal || signal.aborted || operation.current) return null;
    operation.current = signal;
    return signal;
  }
  function endOperation(signal) {
    if (operation.current === signal) operation.current = null;
  }
  function clearPending() {
    try { sessionStorage.removeItem(storageKey); } catch { /* A stale record can still be checked by slug. */ }
    setPending(null);
    setFound(null);
  }
  const dirty = JSON.stringify(draft) !== original;
  const loadPost = useCallback(async (signal) => {
    if (signal.aborted || operation.current) return;
    operation.current = signal;
    setState("loading");
    setError("");
    try {
      const { data, etag: tag } = await request(`/${id}`, { signal });
      if (signal.aborted) return;
      if (!isNewsDetail(data, id) || !hasNewsVersion(data, tag)) throw new Error("Invalid news detail response");
      const loaded = toDraft(data);
      setDraft(loaded); setOriginal(JSON.stringify(loaded)); setEtag(tag); setState("ready"); setConflict(false); setInvalid({});
      setUploadUncertain(false); setEditUncertain(null); setSaveNotice("");
    } catch (error) {
      if (!signal.aborted) { setState("error"); setError(newsError(error)); }
    } finally {
      if (operation.current === signal) operation.current = null;
    }
  }, [id, request]);
  const initialLoaded = useRef(false);
  useEffect(() => {
    const abort = new AbortController();
    controller.current = abort;
    initialLoaded.current = false;
    return () => {
      abort.abort();
      if (operation.current === abort.signal) operation.current = null;
    };
  }, [id, loadPost]);
  useEffect(() => {
    if (id && !paused && !initialLoaded.current && controller.current && !controller.current.signal.aborted) {
      initialLoaded.current = true;
      void loadPost(controller.current.signal);
    }
  }, [id, paused, loadPost]);
  useEffect(() => {
    blocked.current = dirty || busy || uploading || Boolean(editUncertain);
    const guard = () => !blocked.current || window.confirm("Bạn có thay đổi chưa lưu. Rời khỏi trang và bỏ các thay đổi này?");
    setNavigationGuard?.(guard);
    function beforeUnload(event) { if (blocked.current) { event.preventDefault(); event.returnValue = ""; } }
    window.addEventListener("beforeunload", beforeUnload);
    return () => { setNavigationGuard?.(null); window.removeEventListener("beforeunload", beforeUnload); };
  }, [dirty, busy, uploading, editUncertain, setNavigationGuard]);
  function reloadPost(confirmDiscard) {
    if (operation.current || !controller.current) return;
    if (confirmDiscard && !window.confirm("Tải bản mới sẽ thay nội dung bạn đang soạn. Bạn đã sao chép phần cần giữ chưa?")) return;
    void loadPost(controller.current.signal);
  }
  function field(key, value) { setDraft(current => ({ ...current, [key]: value })); setInvalid(current => ({ ...current, [key]: null })); }
  function showError(message) { setError(message); setErrorFocus(value => value + 1); }
  useEffect(() => {
    if (errorFocus > 0 && error && !paused) errorRef.current?.focus();
  }, [errorFocus, error, paused]);
  function leaveEditor(route) {
    setOriginal(JSON.stringify(draft));
    blocked.current = false;
    setNavigationGuard?.(null);
    setDestination(route);
  }
  async function lookupCreation(creation, signal) {
    const { data, etag: tag } = await request(`/by-slug/${creation.slug}`, { signal });
    if (signal.aborted) return;
    if (!isNewsDetail(data) || !hasNewsVersion(data, tag) || data.slug !== creation.slug) throw new Error("Invalid news lookup response");
    if (canPreviewRecovery(creation) && matchesWrite(data, { ...creation, version: 0 })) {
      clearPending();
      leaveEditor(`#news/${data.id}`);
    } else {
      setError("");
      setFound(data);
    }
  }

  async function resolvePending() {
    if (!pending) return;
    const signal = beginOperation();
    if (!signal) return;
    setBusy(true);
    setFound(null);
    setError("");
    try {
      await lookupCreation(pending, signal);
    } catch (error) {
      if (!signal.aborted) showError(error.status === 404
        ? "Chưa tìm thấy bài qua đường dẫn cũ. Hãy đối chiếu danh sách, kể cả bài đã lưu trữ hoặc đã đổi đường dẫn."
        : newsError(error));
    } finally {
      endOperation(signal);
      if (!signal.aborted) setBusy(false);
    }
  }

  function downloadRecovery(record) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "tin-tuc-can-doi-soat.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function discardRecovery() {
    if (!window.confirm("Bỏ nội dung đối soát trong tab này và soạn bài khác? Nếu đã tải bản sao, hãy kiểm tra tệp trước khi xác nhận. Bài trước vẫn có thể đã được lưu trên máy chủ.")) return;
    const blank = emptyDraft();
    setDraft(blank);
    setOriginal(JSON.stringify(blank));
    setInvalid({});
    setError("");
    setUploadUncertain(false);
    clearPending();
  }
  async function submit(event) {
    event.preventDefault();
    if (state !== "ready" || operation.current || busy || uploading || conflict || pending || editUncertain) return;
    const title = stripJavaText(draft.title);
    const summary = stripJavaText(draft.summary);
    const content = stripJavaText(draft.body);
    const slug = stripJavaText(draft.slug).toLowerCase();
    const errors = {};
    if (!title || length(title) > 200) errors.title = "Nhập tiêu đề từ 1 đến 200 ký tự.";
    if (length(summary) > 500) errors.summary = "Tóm tắt tối đa 500 ký tự.";
    if (!content) errors.body = "Nhập nội dung bài viết.";
    if (!draft.audiences.length) errors.audiences = "Chọn ít nhất một nhóm người nhận.";
    if (slug && (slug.length > 180 || !slugPattern.test(slug))) {
      errors.slug = "Đường dẫn chỉ gồm chữ thường, chữ số và dấu gạch ngang, tối đa 180 ký tự.";
    }
    if (Object.keys(errors).length) { setInvalid(errors); showError("Vui lòng kiểm tra các trường được đánh dấu."); return; }
    const creationSlug = id ? null : slug || autoSlug(title);
    const body = { title, summary: summary || null, body: content,
      slug: creationSlug || slug || null, status: draft.status, audiences: draft.audiences,
      imageMediaIds: draft.images.map(image => image.mediaId) };
    const expected = { body, slug: body.slug ?? JSON.parse(original).slug,
      version: id ? Number(etag.slice(1, -1)) + 1 : 0, snapshot: JSON.stringify(draft) };
    if (!Number.isSafeInteger(expected.version)) {
      showError("Chưa thể xác nhận phiên bản tiếp theo của bài viết.");
      return;
    }
    if (creationSlug) {
      const creation = { slug: creationSlug, body };
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(creation));
      } catch {
        showError("Trình duyệt không lưu được thông tin đối soát. Hãy giữ nội dung và kiểm tra bộ nhớ của tab trước khi đăng.");
        return;
      }
      setPending(creation);
    }
    const signal = beginOperation();
    if (!signal) return;
    setBusy(true); setError(""); setSaveNotice("");
    try {
      const { data, etag: tag } = await request(id ? `/${id}` : "", { method: id ? "PUT" : "POST", body, etag, signal });
      if (signal.aborted) return;
      if (!isNewsDetail(data, id) || !hasNewsVersion(data, tag) || !matchesWrite(data, expected)) {
        throw new Error("Invalid news write response");
      }
      if (creationSlug) clearPending();
      leaveEditor(`#news/${data.id}`);
    } catch (e) {
      if (signal.aborted) return;
      const rejected = !isUncertainNewsWrite(e);
      if (creationSlug && rejected) clearPending();
      if ([412, 428].includes(e.status)) setConflict(true);
      if (id && !rejected) setEditUncertain(expected);
      showError(!rejected ? "Chưa xác nhận được kết quả lưu bài." : newsError(e));
    } finally {
      endOperation(signal);
      if (!signal.aborted) setBusy(false);
    }
  }
  async function upload(event) {
    const files = [...event.target.files]; event.target.value = "";
    if (!files.length || state !== "ready" || uploading || busy || uploadUncertain || pending || conflict || editUncertain) return;
    if (draft.images.length + files.length > 20) { showError("Mỗi bài viết có tối đa 20 ảnh."); return; }
    const signal = beginOperation();
    if (!signal) return;
    setUploading(true); setError("");
    // Sequential uploads bound memory and preserve successful images when a later upload fails.
    const mediaIds = new Set(draft.images.map(image => image.mediaId));
    let requestSent = false;
    try {
      for (const rawFile of files) {
        requestSent = false;
        if (rawFile.type === "image/svg+xml" || /\.svgz?$/i.test(rawFile.name)) {
          throw new Error("Chọn ảnh PNG/JPEG hoặc định dạng ảnh raster được hỗ trợ.");
        }
        const { file } = await prepareUploadImage(rawFile, { maxBytes: 5 * 1024 * 1024, maxPixels: 12_000_000 });
        if (signal.aborted) return;
        const body = new FormData(); body.append("file", file);
        requestSent = true;
        const { data } = await request("/images", { method: "POST", body, signal });
        if (signal.aborted) return;
        if (!isNewsId(data?.mediaId) || mediaIds.has(data.mediaId)
          || data.url !== `/api/v1/news/images/${data.mediaId}`) throw new Error("Invalid upload response");
        mediaIds.add(data.mediaId);
        setDraft(current => ({ ...current, images: [...current.images, { mediaId: data.mediaId, url: data.url }] }));
      }
    } catch (e) {
      if (!signal.aborted) {
        if (!requestSent) showError(e.message);
        else if (isUncertainNewsWrite(e)) {
          setUploadUncertain(true);
          showError("Chưa rõ kết quả tải ảnh. Bạn có thể lưu bài với các ảnh đã hiện trong danh sách.");
        } else showError(`Chưa tải được ảnh. ${newsError(e)}`);
      }
    }
    finally {
      endOperation(signal);
      if (!signal.aborted) setUploading(false);
    }
  }
  function move(index, delta) {
    setDraft(current => { const images = [...current.images]; [images[index], images[index + delta]] = [images[index + delta], images[index]]; return { ...current, images }; });
  }
  const fieldsLocked = busy || state === "loading" || Boolean(pending);
  const recoveryBody = pending && canPreviewRecovery(pending) ? pending.body : null;
  const shownDraft = recoveryBody ?? draft;
  const shownImages = recoveryBody ? recoveryBody.imageMediaIds.map(mediaId => ({
    mediaId, url: `/api/v1/news/images/${mediaId}`,
  })) : draft.images;
  const saveDisabled = state !== "ready" || fieldsLocked || uploading || conflict || editUncertain;
  const savedPost = id && etag ? JSON.parse(original) : null;
  const showDelete = savedPost && savedPost.status !== "ARCHIVED";

  async function deletePost() {
    if (!showDelete || saveDisabled) return;
    const signal = beginOperation();
    if (!signal) return;
    setBusy(true);
    setError("");
    setSaveNotice("");
    try {
      await request(`/${id}`, { method: "DELETE", etag, signal });
      if (!signal.aborted) leaveEditor("#news");
    } catch (e) {
      if (signal.aborted) return;
      const uncertain = isUncertainNewsWrite(e);
      const stale = [412, 428].includes(e.status);
      if (uncertain || stale) setConflict(true);
      deleteDialog.current?.close();
      showError(uncertain ? "Chưa xác nhận được kết quả xóa. Tải bản mới để kiểm tra trạng thái."
        : stale ? "Phiên bản bài viết đã thay đổi. Tải bản mới trước khi xóa." : newsError(e));
    } finally {
      endOperation(signal);
      if (!signal.aborted) setBusy(false);
    }
  }

  async function checkEdit() {
    if (!editUncertain || state === "loading") return;
    const signal = beginOperation();
    if (!signal) return;
    setBusy(true);
    try {
      const current = await request(`/${id}`, { signal });
      if (!signal.aborted) {
        if (!isNewsDetail(current.data, id) || !hasNewsVersion(current.data, current.etag)) throw new Error("Invalid news detail response");
        if (matchesWrite(current.data, editUncertain)) {
          const loaded = toDraft(current.data);
          if (JSON.stringify(draft) === editUncertain.snapshot) setDraft(loaded);
          setOriginal(JSON.stringify(loaded));
          setEtag(current.etag);
          setState("ready");
          setEditUncertain(null);
          setError("");
          setSaveNotice("Đã đối chiếu và xác nhận lần lưu trước.");
          return;
        }
        showError(current.etag === etag
          ? "Máy chủ vẫn đang hiển thị phiên bản cũ. Kiểm tra lại nếu lần lưu còn đang xử lý."
          : "Phiên bản trên máy chủ đã thay đổi. Mở bài để đối chiếu với nội dung đang soạn.");
      }
    } catch (e) {
      if (!signal.aborted) showError(newsError(e));
    } finally {
      endOperation(signal);
      if (!signal.aborted) setBusy(false);
    }
  }
  if (paused) return <section className="news-page"><p role="status">{verificationFailed
    ? "Bản nháp sẽ có lại khi bạn xác minh được phiên đăng nhập." : "Đang kiểm tra phiên đăng nhập…"}</p></section>;
  return <section className={`news-page news-editor${inShell ? " news-in-shell" : ""}`} aria-labelledby="editor-title">
    {!inShell && <NavArrows
      backHref={id ? `#news/${id}` : "#news"}
      backLabel={id ? "Quay lại bài viết" : "Quay lại danh sách tin tức"}
      crumbs={[
        { label: "Quản trị", href: "#admin" },
        { label: "Quản lý tin tức", href: "#news" },
        { label: id ? "Chỉnh sửa tin tức" : "Viết tin mới" },
      ]}
    />}
    <div className="news-heading"><h1 id="editor-title">{id ? "Chỉnh sửa tin tức" : "Một câu chuyện mới."}</h1></div>
    {saveNotice && <p role="status">{saveNotice}{dirty && " Các chỉnh sửa sau đó đang chờ lưu."}</p>}
    {error && <div className="news-error" role="alert" tabIndex={-1} ref={errorRef}><p>{error}</p>{conflict &&
      <button type="button" className="news-button" disabled={fieldsLocked || uploading} onClick={() => reloadPost(dirty)}>Tải bản mới</button>}</div>}
    {pending && !busy && <div className="news-error">
      <p role="status">Chưa xác nhận được kết quả lần lưu trước. Kiểm tra bài có đường dẫn <strong>{pending.slug}</strong>.</p>
      {pending.body != null && !recoveryBody && <p>Không thể hiển thị nội dung đối soát. Bạn vẫn có thể tải bản sao JSON.</p>}
      <div className="news-actions">
        <button type="button" className="news-button" onClick={resolvePending}>Kiểm tra bài đã lưu</button>
        <button type="button" className="news-button subtle" onClick={() => downloadRecovery(pending)}>Tải bản sao JSON</button>
        <button type="button" className="news-button subtle" onClick={discardRecovery}>Bỏ đối soát và soạn bài khác</button>
      </div>
      {found && <p>Tìm thấy “{found.title}”. <button type="button" className="news-button" onClick={() => {
        if (window.confirm("Xác nhận bài tìm thấy là bài cần khôi phục và mở bài đó?")) {
          clearPending();
          leaveEditor(`#news/${found.id}`);
        }
      }}>Mở bài tìm thấy</button></p>}
    </div>}
    {editUncertain && <div className="news-error">
      <div className="news-actions">
        <button type="button" className="news-button" disabled={fieldsLocked || uploading} onClick={checkEdit}>Kiểm tra phiên bản máy chủ</button>
        <button type="button" className="news-button subtle" onClick={() => downloadRecovery({
          formatVersion: 1, operation: "UPDATE", postId: id, baseEtag: etag,
          expected: { ...editUncertain, snapshot: JSON.parse(editUncertain.snapshot) }, currentDraft: draft,
        })}>Tải bản sao JSON</button>
        <button type="button" className="news-button subtle" disabled={fieldsLocked || uploading} onClick={() => reloadPost(true)}>Tải bản mới</button>
        <a className="news-text-link" href={`#news/${id}`}>Mở bài hiện tại</a>
      </div>
    </div>}
    {state === "loading" && <p role="status">Đang tải nội dung biên tập…</p>}
    {state === "error" && !conflict && !editUncertain && <button type="button" className="news-button" onClick={() => reloadPost(dirty)}>Thử lại</button>}
    {(state === "ready" || etag) && <form onSubmit={submit} noValidate aria-busy={busy || uploading || state === "loading"}>
        <div className="news-editor-grid"><div className="news-editor-main"><section className="news-form-panel"><h2>Nội dung bài viết</h2>
          <label htmlFor="news-title-input">Tiêu đề <span aria-hidden="true">*</span></label>
          <input id="news-title-input" value={shownDraft.title} required disabled={fieldsLocked} aria-invalid={!!invalid.title} aria-describedby="news-title-help" onChange={e => field("title", e.target.value)} placeholder="Bạn muốn chia sẻ điều gì?" />
          <p className={invalid.title ? "news-field-error" : "news-field-help"} id="news-title-help">{invalid.title || `${length(stripJavaText(shownDraft.title))}/200 ký tự`}</p>
          <label htmlFor="news-summary">Tóm tắt</label>
          <AutoGrowTextarea
            id="news-summary"
            minRows={2}
            maxHeight={220}
            disabled={fieldsLocked}
            value={shownDraft.summary ?? ""}
            aria-invalid={!!invalid.summary}
            aria-describedby="news-summary-help"
            onChange={e => field("summary", e.target.value)}
            placeholder="Mô tả ngắn gọn nội dung bài viết…"
          />
          <p className={invalid.summary ? "news-field-error" : "news-field-help"} id="news-summary-help">{invalid.summary || `${length(stripJavaText(shownDraft.summary ?? ""))}/500 ký tự`}</p>
          <label htmlFor="news-body">Nội dung <span aria-hidden="true">*</span></label>
          <NewsRichEditor
            id="news-body"
            disabled={fieldsLocked}
            required
            value={shownDraft.body}
            invalid={!!invalid.body}
            describedBy={invalid.body ? "news-body-help" : undefined}
            onChange={next => field("body", next)}
            placeholder="Nhập nội dung bài viết…"
          />
          {invalid.body && <p id="news-body-help" className="news-field-error">{invalid.body}</p>}
        </section>
          <section className="news-form-panel"><div className="news-panel-title"><h2>Hình ảnh</h2><span>{shownImages.length}/20</span></div>
            {shownImages.length > 0 && <ol className="news-upload-list">{shownImages.map((image, index) => <li key={image.mediaId}>
              <NewsImage request={request} url={image.url} authorization={authorization} alt={`Ảnh ${index + 1}`} />
              <div className="news-upload-actions"><button type="button" disabled={saveDisabled || index === 0} aria-label={`Đưa ảnh ${index + 1} lên trước`} onClick={() => move(index, -1)}>←</button>
                <span>{index === 0 ? "Ảnh đại diện" : `Ảnh ${index + 1}`}</span><button type="button" disabled={saveDisabled || index === shownImages.length - 1} aria-label={`Đưa ảnh ${index + 1} ra sau`} onClick={() => move(index, 1)}>→</button>
                <button type="button" disabled={saveDisabled} aria-label={`Gỡ ảnh ${index + 1}`} onClick={() => field("images", draft.images.filter(item => item.mediaId !== image.mediaId))}>Gỡ</button></div>
            </li>)}</ol>}
            <label className={`news-upload-zone ${saveDisabled || uploadUncertain || shownImages.length >= 20 ? "is-disabled" : ""}`} htmlFor="news-images"><span aria-hidden="true">＋</span><strong>{uploading ? "Đang tải ảnh lên…" : "Chọn ảnh từ thiết bị"}</strong>
              <input id="news-images" type="file" accept="image/*" multiple disabled={saveDisabled || uploadUncertain || shownImages.length >= 20} onChange={upload} /></label>
            {uploading && <p role="status">Đang tải ảnh…</p>}
          </section>
        </div><aside className="news-editor-sidebar"><section className="news-form-panel"><h2>Xuất bản</h2>
          <label htmlFor="news-publish-status">Trạng thái</label><select id="news-publish-status" disabled={fieldsLocked} value={shownDraft.status} onChange={e => field("status", e.target.value)}>
            <option value="DRAFT">Bản nháp</option><option value="PUBLISHED">Đã đăng</option>{id && <option value="ARCHIVED">Đã lưu trữ</option>}</select>
          <fieldset aria-describedby={invalid.audiences ? "news-audience-help" : undefined} aria-invalid={!!invalid.audiences} disabled={fieldsLocked}><legend>Gửi đến <span aria-hidden="true">*</span></legend>
            {[["STAFF", "Nhân viên"], ["CUSTOMER", "Khách hàng"]].map(([value, label]) => <label className="news-audience-option" key={value}>
              <input type="checkbox" checked={shownDraft.audiences.includes(value)} onChange={e => field("audiences", e.target.checked ? [...draft.audiences, value] : draft.audiences.filter(a => a !== value))} /><span><strong>{label}</strong></span></label>)}
          </fieldset>{invalid.audiences && <p id="news-audience-help" className="news-field-error">{invalid.audiences}</p>}
          <label htmlFor="news-slug">Đường dẫn riêng</label><input id="news-slug" disabled={fieldsLocked} value={shownDraft.slug} aria-invalid={!!invalid.slug} onChange={e => field("slug", e.target.value)} aria-describedby={invalid.slug ? "news-slug-help" : undefined} placeholder="Tự tạo từ tiêu đề" />
          {invalid.slug && <p className="news-field-error" id="news-slug-help">{invalid.slug}</p>}
          <button type="submit" className="news-button primary news-save" disabled={saveDisabled} aria-describedby={saveDisabled ? "news-save-help" : undefined}>{busy ? "Đang lưu…" : id ? "Lưu thay đổi" : shownDraft.status === "PUBLISHED" ? "Đăng tin" : "Lưu bản nháp"}<span aria-hidden="true">↗</span></button>
          {saveDisabled && <p id="news-save-help" className="news-field-help">{pending && !busy ? "Cần kiểm tra lần lưu trước." : editUncertain ? "Cần đối chiếu máy chủ." : conflict ? "Cần tải bản mới." : uploading ? "Đang tải ảnh lên." : state === "loading" ? "Đang tải bài viết." : busy ? "Đang lưu." : "Chưa sẵn sàng."}</p>}
          {showDelete && <button type="button" className="news-button danger news-delete" disabled={saveDisabled}
            onClick={() => deleteDialog.current.showModal()}>Xóa bài viết</button>}
          <a className="news-cancel" href={id ? `#news/${id}` : "#news"}>Hủy và quay lại</a>
        </section></aside></div>
      </form>}
    {showDelete && <NewsArchiveDialog dialogRef={deleteDialog} title={savedPost.title} busy={busy} onConfirm={deletePost} deleteAction>
      {dirty && <p>Những chỉnh sửa chưa lưu sẽ bị bỏ.</p>}
    </NewsArchiveDialog>}
    <button type="button" className="news-button subtle news-back-to-top" onClick={event => {
      event.currentTarget.closest("main")?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "instant" });
    }}>Về đầu trang</button>
  </section>;
}
