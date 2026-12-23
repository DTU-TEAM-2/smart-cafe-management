import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAuth } from "../auth/useAuth.js";
import { getCurrentUserApi } from "../auth/authApi.js";
import NewsImage, { fallbackNewsCover } from "./NewsImage.jsx";
import NewsEditor from "./NewsEditor.jsx";
import FormattedArticleBody from "./FormattedArticleBody.jsx";
import { AdminIcon, NavArrows } from "../layout/AdminChrome.jsx";
import { matchesAnyViField } from "../layout/AdminTableKit.jsx";
import { audienceNames, hasNewsVersion, isNewsDetail, isNewsPage, matchesNewsScope, newsDate, isUncertainNewsWrite, NewsApiError, newsError, newsRequest, statusNames } from "./newsApi.js";
import "./news.css";

function newsCategoryLabel(title = "") {
  const lower = String(title).toLowerCase();
  if (lower.includes("ưu đãi") || lower.includes("combo") || lower.includes("giảm")) return "Ưu đãi";
  if (lower.includes("quy trình") || lower.includes("thông báo") || lower.includes("ca") || lower.includes("lịch")) return "Vận hành";
  if (lower.includes("ra mắt") || lower.includes("bộ sưu tập") || lower.includes("cold brew")) return "Bộ sưu tập";
  return "Câu chuyện LECKER";
}

function estimateReadMinutes(text = "") {
  const words = String(text).trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}

const newsPageSize = 6;

export default function NewsPage({ authorization, account, suspendedAccount, getVerifiedAccount, identityStatus, route, revision, connection, setNavigationGuard, inShell = false }) {
  const { captureSession, isCurrentSession, expireSession } = useAuth();
  const verification = useRef(null);
  const access = useRef(null);
  useLayoutEffect(() => {
    access.current = account ? captureSession() : null;
    return () => { access.current = null; };
  }, [account, captureSession]);
  const checkAccess = useCallback(async (snapshot) => {
    if (!snapshot.token || !isCurrentSession(snapshot)) return;
    if (verification.current?.generation === snapshot.generation) return;
    verification.current = snapshot;
    try {
      await getCurrentUserApi(snapshot.token, AbortSignal.timeout(10000));
    } catch (error) {
      if (error.status === 401 || error.status === 403) expireSession(snapshot);
    } finally {
      if (verification.current === snapshot) verification.current = null;
    }
  }, [isCurrentSession, expireSession]);
  const request = useCallback(async (path, options) => {
    if (!getVerifiedAccount() || !isCurrentSession(access.current)) {
      throw new NewsApiError(403, "Vui lòng xác minh lại phiên đăng nhập.");
    }
    const snapshot = captureSession();
    try {
      return await newsRequest(path, authorization, options);
    } catch (error) {
      if ([401, 403].includes(error.status) && authorization === `Bearer ${snapshot.token}`) void checkAccess(snapshot);
      throw error;
    }
  }, [authorization, captureSession, checkAccess, getVerifiedAccount, isCurrentSession]);

  const match = /^#news\/([0-9]+)(\/edit)?$/.exec(route);
  const editorAccount = account ?? suspendedAccount;
  if ((route === "#news/new" || match?.[2]) && editorAccount?.role === "ADMIN") {
    return <NewsEditor key={`${editorAccount.id}:ADMIN:${route}`} id={match?.[1]} accountId={editorAccount.id}
      paused={!account} verificationFailed={identityStatus === "error"} request={request} authorization={authorization} setNavigationGuard={setNavigationGuard} inShell={inShell} />;
  }
  if (identityStatus === "loading") return <section className="news-page"><div className="news-empty" role="status">Đang kiểm tra phiên đăng nhập…</div></section>;
  if (identityStatus === "error") return <section className="news-page" aria-labelledby="news-title">
    <NewsBanner title="Tin tức LECKER" />
  </section>;
  if (!account) return <section className="news-page" aria-labelledby="news-title">
    <NewsBanner title="Tin tức LECKER" description="Đăng nhập để xem những tin tức dành cho bạn.">
      <a className="news-button primary" href="#login">Đăng nhập <span aria-hidden="true">→</span></a>
    </NewsBanner>
  </section>;
  if (route === "#news/new" || match?.[2]) {
    return <section className="news-page news-empty"><h1>Bạn không có quyền quản lý tin tức</h1><a href="#news">Về danh sách tin tức</a></section>;
  }
  const scope = `${account.id}:${account.role}`;
  if (match) return <NewsDetail key={`${scope}:${match[1]}`} id={match[1]} request={request} authorization={authorization} role={account.role} revision={revision} inShell={inShell} />;
  return <NewsList key={scope} request={request} authorization={authorization} role={account.role} revision={revision} connection={account.role === "STAFF" ? connection : null} inShell={inShell} />;
}

function NewsBanner({ title, description, headingRef, children }) {
  return <div className="news-banner">
    <div className="news-banner-copy">
      <h1 ref={headingRef} id="news-title" tabIndex={-1}>{title}</h1>
      {description && <p>{description}</p>}
      {children}
    </div>
    <img src="/images/news-journal.jpg" alt="" />
  </div>;
}

function NewsList({ request, authorization, role, revision, connection, inShell }) {
  const admin = role === "ADMIN";
  const [page, setPage] = useState(0), [status, setStatus] = useState(""), [sort, setSort] = useState("publishedAt,desc");
  const [keyword, setKeyword] = useState(""), [audienceFilter, setAudienceFilter] = useState("");
  const [attempt, setAttempt] = useState(0), [result, setResult] = useState(null);
  const heading = useRef(null);
  const query = `?page=${page}&size=${newsPageSize}&sort=${sort}${status ? `&status=${status}` : ""}`;
  const requestKey = `${query}:${attempt}:${revision}`;
  const refreshing = Boolean(result && result.key !== requestKey);
  const view = result?.state === "ready" ? result : (result?.key === requestKey ? result : { state: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    request(query, { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        if (!isNewsPage(data, page, newsPageSize) || !data.content.every(post => matchesNewsScope(post, role, status))) {
          throw new Error("Invalid news page response");
        }
        if (!data.content.length && page > 0 && page >= data.totalPages) {
          setPage(Math.max(0, data.totalPages - 1));
          return;
        }
        setResult({ key: requestKey, state: "ready", data });
      }).catch(error => { if (!controller.signal.aborted) setResult({ key: requestKey, state: "error", error: newsError(error) }); });
    return () => controller.abort();
  }, [request, page, query, requestKey, role, status]);
  const backTarget = role === "ADMIN" ? "#admin" : role === "STAFF" ? "#staff" : "#top";
  const backLabel = role === "ADMIN" ? "Quay lại bảng điều khiển" : role === "STAFF" ? "Quay lại không gian nhân viên" : "Quay về trang chủ";
  const normalizedKeyword = keyword.trim().toLocaleLowerCase("vi");
  const visiblePosts = view.state === "ready"
    ? view.data.content.filter((post) => {
        if (audienceFilter && !(post.audiences || []).includes(audienceFilter)) return false;
        if (normalizedKeyword) {
          if (!matchesAnyViField([post.title, post.summary, post.authorName], keyword)) return false;
        }
        return true;
      })
    : [];
  return <section className={`news-page${inShell ? " news-in-shell" : ""}`} aria-labelledby="news-title">
    {!inShell && <NavArrows
      backHref={backTarget}
      backLabel={backLabel}
      crumbs={[
        ...(role === "ADMIN" ? [{ label: "Quản trị", href: "#admin" }] : role === "STAFF" ? [{ label: "Nhân viên", href: "#staff" }] : [{ label: "Trang chủ", href: "#top" }]),
        { label: admin ? "Quản lý tin tức" : "Tin tức" },
      ]}
    />}
    {admin ? <div className="news-heading">
      <div>
        <span className="news-heading-kicker">TRUNG TÂM NỘI DUNG · LECKER</span>
        <h1 ref={heading} id="news-title" tabIndex={-1}>Quản lý tin tức</h1>
      </div>
      <a className="news-button primary" href="#news/new"><span aria-hidden="true">＋</span> Viết tin mới</a>
    </div> : inShell ? <div className="news-heading news-heading-staff">
      <div>
        <span className="news-heading-kicker">BẢNG TIN VẬN HÀNH · LECKER</span>
        <h1 ref={heading} id="news-title" tabIndex={-1}>Tin tức nội bộ</h1>
        <p className="news-heading-sub">Thông báo vận hành, ưu đãi mới và hướng dẫn phục vụ từ quản lý.</p>
      </div>
      {connection && <span className={`news-live-pill${connection === "ready" ? " is-connected" : ""}`} role="status">
        <span className="news-live-dot" aria-hidden="true" />
        {connection === "ready" ? "Tự động cập nhật" : "Đang đồng bộ…"}
      </span>}
    </div> : <NewsBanner title="Chuyện từ LECKER" description="Tin mới, ưu đãi và những câu chuyện bên tách cà phê." headingRef={heading} />}
    <div className="news-toolbar">
      <h2 className="news-section-label">{admin ? "Danh sách bài viết" : "Bảng tin"}</h2>
      <div className="news-filter"><label htmlFor="news-filter-keyword">Tìm nhanh</label><input id="news-filter-keyword" type="search" placeholder="Tiêu đề, tóm tắt…" value={keyword} onChange={e => setKeyword(e.target.value)} /></div>
      {admin && <div className="news-filter"><label htmlFor="news-filter-status">Trạng thái</label><select id="news-filter-status" value={status} onChange={e => { setStatus(e.target.value); setPage(0); }}><option value="">Đang quản lý</option>
        <option value="PUBLISHED">Đã đăng</option><option value="DRAFT">Bản nháp</option><option value="ARCHIVED">Đã lưu trữ</option></select></div>}
      {admin && <div className="news-filter"><label htmlFor="news-filter-audience">Đối tượng</label><select id="news-filter-audience" value={audienceFilter} onChange={e => setAudienceFilter(e.target.value)}><option value="">Tất cả</option>
        <option value="STAFF">Nhân viên</option><option value="CUSTOMER">Khách hàng</option></select></div>}
      <div className="news-filter"><label htmlFor="news-filter-sort">Sắp xếp</label><select id="news-filter-sort" value={sort} onChange={e => { setSort(e.target.value); setPage(0); }}><option value="publishedAt,desc">Mới xuất bản</option><option value="updatedAt,desc">Mới cập nhật</option><option value="createdAt,desc">Mới tạo</option></select></div>
      <button type="button" className="news-button" onClick={() => setAttempt(v => v + 1)}><span aria-hidden="true">↻</span> Làm mới</button>
    </div>
    {connection && !inShell && <p className="news-connection" role="status"><span className={connection === "ready" ? "is-connected" : ""} aria-hidden="true" />
      {connection === "ready" ? "Tin tức tự cập nhật khi có thay đổi." : "Đang kết nối cập nhật tin tức. Bạn vẫn có thể làm mới danh sách."}</p>}
    <div aria-busy={view.state === "loading" || refreshing} style={refreshing ? { opacity: 0.72, transition: "opacity 0.15s ease" } : { transition: "opacity 0.15s ease" }}>
      {view.state === "loading" ? <div className="news-empty" role="status">Đang tải tin tức…</div>
        : view.state === "error" ? <div className="news-empty" role="alert"><h2>Chưa tải được tin tức</h2><p>{view.error}</p>
          <div className="news-actions">
            <button type="button" className="news-button" onClick={() => setAttempt(v => v + 1)}>Thử lại</button>
            {page > 0 && <button type="button" className="news-button" onClick={() => { setPage(0); heading.current?.focus(); }}>Về trang đầu</button>}
          </div>
        </div>
          : !visiblePosts.length ? <div className="news-empty">
            <span className="news-empty-mark" aria-hidden="true">≡</span>
            <h2>{normalizedKeyword || audienceFilter ? "Không tìm thấy bài viết phù hợp" : status === "DRAFT" ? "Chưa có bản nháp" : status ? `Chưa có tin ${statusNames[status].toLowerCase()}` : "Chưa có câu chuyện nào"}</h2>
            {normalizedKeyword || audienceFilter
              ? <button type="button" className="news-button" onClick={() => { setKeyword(""); setAudienceFilter(""); }}>Xóa bộ lọc</button>
              : admin
                ? <a className="news-button primary" href="#news/new">Tạo bài viết</a>
                : <><p>Khi LECKER đăng tin dành cho bạn, bài viết sẽ xuất hiện tại đây.</p>{!inShell && <a className="news-button" href="#customer">Xem thực đơn <span aria-hidden="true">→</span></a>}</>}
          </div>
            : <><p className="news-result-count" role="status"><span className="mfilm-count-dot" aria-hidden="true" /> {normalizedKeyword || audienceFilter ? `${visiblePosts.length} / ${view.data.totalElements}` : view.data.totalElements} bài viết</p><ul className={admin ? "news-admin-list" : "news-grid"}>
              {visiblePosts.map(post => <li key={post.id} className="news-card">
                <a className="news-card-cover" href={`#news/${post.id}`} tabIndex={-1} aria-hidden="true">
                  <NewsImage request={request} url={post.thumbnailUrl} authorization={authorization} fallbackSeed={`${post.id}:${post.title}`} />
                  <span className="news-cover-tag">{newsCategoryLabel(post.title)}</span>
                </a>
                <div className="news-card-copy"><div className="news-card-meta"><time dateTime={post.publishedAt || post.createdAt}>{newsDate(post.publishedAt || post.createdAt)}</time>
                  {admin && <span className={`news-badge ${post.status.toLowerCase()}`}>{statusNames[post.status]}</span>}</div>
                  <h2><a href={`#news/${post.id}`}>{post.title}</a></h2>{post.summary && <p>{post.summary}</p>}
                  <div className="news-card-bottom">{admin ? <span>{post.audiences.map(a => audienceNames[a]).join(" · ") || "Chưa chọn người nhận"}</span> : <span className="news-author-chip"><span className="news-author-dot" aria-hidden="true">{(post.authorName || "L")[0].toUpperCase()}</span>{post.authorName}</span>}
                    {admin ? (
                      <div className="lecker-icon-actions">
                        <a href={`#news/${post.id}`} className="lecker-icon-btn is-view" aria-label={`Xem bài viết: ${post.title}`} title="Xem chi tiết bài viết">
                          <AdminIcon name="eye" size={16} />
                        </a>
                        <a href={`#news/${post.id}/edit`} className="lecker-icon-btn is-edit" aria-label={`Chỉnh sửa: ${post.title}`} title="Chỉnh sửa bài viết">
                          <AdminIcon name="write" size={15} />
                        </a>
                      </div>
                    ) : (
                      <a href={`#news/${post.id}`} className="news-text-link news-read-pill" aria-label={`Đọc tin: ${post.title}`}>Đọc chi tiết <span aria-hidden="true">→</span></a>
                    )}</div>
                </div></li>)}</ul>
              {view.data.totalPages > 1 && <nav className="news-pagination" aria-label="Phân trang tin tức"><button type="button" className="news-button" disabled={page === 0} onClick={() => { setPage(v => v - 1); heading.current?.focus(); }}>← Trang trước</button>
                <span>Trang {page + 1} / {view.data.totalPages}</span><button type="button" className="news-button" disabled={view.data.last} onClick={() => { setPage(v => v + 1); heading.current?.focus(); }}>Trang sau →</button></nav>}</>}
    </div>
  </section>;
}

function NewsDetail({ id, request, authorization, role, revision, inShell }) {
  const admin = role === "ADMIN";
  const [view, setView] = useState({ state: "loading" }), [attempt, setAttempt] = useState(0);
  const [related, setRelated] = useState([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [archiveNeedsReload, setArchiveNeedsReload] = useState(false);
  const archiving = useRef(false);
  const archiveFailed = useRef(false);
  const dialog = useRef(null), archiveButton = useRef(null), operation = useRef(null), errorRef = useRef(null);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  useEffect(() => {
    const controller = new AbortController(); operation.current = controller;
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setView({ state: "loading" });
    request(`/${id}`, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      if (!isNewsDetail(result.data, id) || !matchesNewsScope(result.data, role)
        || (admin && !hasNewsVersion(result.data, result.etag))) throw new Error("Invalid news detail response");
      setView({ state: "ready", ...result }); setArchiveNeedsReload(false);
    }).catch(e => { if (!controller.signal.aborted) setView({ state: "error", error: newsError(e) }); });
    request(`?page=0&size=6&sort=publishedAt,desc`, { signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted || !Array.isArray(data?.content)) return;
      setRelated(data.content.filter((item) => String(item.id) !== String(id)).slice(0, 3));
    }).catch(() => {});
    return () => controller.abort();
  }, [id, request, revision, attempt, role, admin]);
  async function archive() {
    if (archiving.current || archiveNeedsReload || operation.current.signal.aborted) return;
    const signal = operation.current.signal;
    archiving.current = true;
    setBusy(true); setError("");
    try {
      await request(`/${id}`, { method: "DELETE", etag: view.etag, signal });
      if (!signal.aborted) location.hash = "#news";
    } catch (e) {
      if (!signal.aborted) {
        const uncertain = isUncertainNewsWrite(e);
        const staleVersion = [412, 428].includes(e.status);
        archiveFailed.current = true;
        setArchiveNeedsReload(uncertain || staleVersion);
        setError(uncertain ? "Chưa xác nhận được kết quả lưu trữ. Tải bản mới để kiểm tra trạng thái."
          : staleVersion ? "Phiên bản bài viết đã thay đổi. Tải bản mới trước khi lưu trữ." : newsError(e));
        dialog.current?.close();
      }
    }
    finally {
      archiving.current = false;
      if (!signal.aborted) setBusy(false);
    }
  }
  if (view.state !== "ready") return <section className="news-page news-empty"><a className="news-text-link" href="#news">← Danh sách tin tức</a>
    {view.state === "loading" ? <p role="status">Đang tải bài viết…</p> : <div role="alert"><h1>Chưa mở được bài viết</h1><p>{view.error}</p><button type="button" className="news-button" onClick={() => setAttempt(v => v + 1)}>Thử lại</button></div>}</section>;
  const post = view.data;
  const heroImageUrl = post.images?.[0]?.secureUrl || null;
  const extraImages = post.images?.length > 1 ? post.images.slice(1) : [];
  const readMins = estimateReadMinutes(`${post.summary || ""} ${post.body || ""}`);
  return <article className={`news-page news-detail${inShell ? " news-in-shell" : ""}`}>
    {!inShell ? <NavArrows
      backHref="#news"
      backLabel="Quay lại danh sách tin tức"
      crumbs={[
        ...(role === "ADMIN" ? [{ label: "Quản trị", href: "#admin" }] : role === "STAFF" ? [{ label: "Nhân viên", href: "#staff" }] : [{ label: "Trang chủ", href: "#top" }]),
        { label: admin ? "Quản lý tin tức" : "Tin tức", href: "#news" },
        { label: post.title },
      ]}
      rightSlot={admin ? <div className="news-actions"><a className="news-button" href={`#news/${id}/edit`}>Chỉnh sửa</a>{post.status !== "ARCHIVED" && <button ref={archiveButton} type="button" disabled={archiveNeedsReload} className="news-button danger" onClick={() => { archiveFailed.current = false; dialog.current.showModal(); }}>Lưu trữ tin</button>}</div> : null}
    /> : <div className="news-detail-bar">
      <a className="news-button subtle" href="#news">← Quay lại bảng tin</a>
      {admin && <div className="news-actions"><a className="news-button" href={`#news/${id}/edit`}>Chỉnh sửa</a>{post.status !== "ARCHIVED" && <button ref={archiveButton} type="button" disabled={archiveNeedsReload} className="news-button danger" onClick={() => { archiveFailed.current = false; dialog.current.showModal(); }}>Lưu trữ tin</button>}</div>}
    </div>}
    {error && <div className="news-error" role="alert" tabIndex={-1} ref={errorRef}><p>{error}</p><div className="news-actions"><button type="button" className="news-button" onClick={() => { setAttempt(v => v + 1); setError(""); }}>Tải bản mới</button></div></div>}
    <header className="news-article-hero">
      <div className="news-article-hero-media">
        {heroImageUrl ? (
          <NewsImage request={request} url={heroImageUrl} authorization={authorization} alt={post.title} fallbackSeed={`${post.id}:${post.title}`} />
        ) : (
          <img src={fallbackNewsCover(`${post.id}:${post.title}`)} alt="" className="news-curated-cover" />
        )}
      </div>
      <div className="news-article-hero-content">
        <div className="news-article-tags">
          <span className="news-article-cat">{newsCategoryLabel(post.title)}</span>
          {admin && <span className={`news-badge ${post.status.toLowerCase()}`}>{statusNames[post.status]}</span>}
          <span className="news-read-time">{readMins} phút đọc</span>
        </div>
        <h1>{post.title}</h1>
        {post.summary && <p className="news-article-summary">{post.summary}</p>}
        <div className="news-article-byline">
          <span className="news-author-chip">
            <span className="news-author-dot" aria-hidden="true">{(post.authorName || "L")[0].toUpperCase()}</span>
            {post.authorName}
          </span>
          <span aria-hidden="true">·</span>
          <time dateTime={post.publishedAt || post.createdAt}>{newsDate(post.publishedAt || post.createdAt)}</time>
          {admin && post.audiences?.length > 0 && <>
            <span aria-hidden="true">·</span>
            <span className="news-recipients">Gửi đến: {post.audiences.map(a => audienceNames[a]).join(", ")}</span>
          </>}
        </div>
      </div>
    </header>
    <div className="news-article-card">
      <FormattedArticleBody content={post.body} />
      {extraImages.length > 0 && <div className="news-gallery">{extraImages.map((image, index) => <NewsImage request={request} key={image.mediaId} url={image.secureUrl} authorization={authorization} alt={`Ảnh ${index + 2} của bài viết ${post.title}`} fallbackSeed={`${post.id}:${index}`} />)}</div>}
    </div>
    {related.length > 0 && (
      <section className="news-related" aria-labelledby="news-related-title">
        <div className="news-related-head">
          <h2 id="news-related-title">Các tin tức & câu chuyện khác</h2>
          <a className="news-text-link" href="#news">Xem tất cả →</a>
        </div>
        <div className="news-related-grid">
          {related.map((item) => (
            <a key={item.id} className="news-related-card" href={`#news/${item.id}`}>
              <div className="news-related-thumb">
                <NewsImage request={request} url={item.thumbnailUrl} authorization={authorization} fallbackSeed={`${item.id}:${item.title}`} />
              </div>
              <div className="news-related-copy">
                <time dateTime={item.publishedAt || item.createdAt}>{newsDate(item.publishedAt || item.createdAt)}</time>
                <h3>{item.title}</h3>
                <span>Đọc ngay →</span>
              </div>
            </a>
          ))}
        </div>
      </section>
    )}
    <dialog className="news-dialog" ref={dialog} aria-labelledby="archive-title" onCancel={e => { if (busy) e.preventDefault(); }} onClose={() => { if (!archiveFailed.current) archiveButton.current?.focus(); }} onKeyDown={event => {
      if (event.key !== "Tab") return;
      const buttons = [...event.currentTarget.querySelectorAll("button:not(:disabled)")];
      if (!buttons.length) { event.preventDefault(); return; }
      if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons.at(-1).focus(); }
      else if (!event.shiftKey && document.activeElement === buttons.at(-1)) { event.preventDefault(); buttons[0].focus(); }
    }}>
      <h2 id="archive-title">Lưu trữ tin tức?</h2><p>“{post.title}” sẽ được ẩn với người đọc. Bạn có thể khôi phục bằng cách chỉnh sửa tin đã lưu trữ.</p>
      <div className="news-actions"><button type="button" autoFocus className="news-button" disabled={busy} onClick={() => dialog.current.close()}>Giữ lại</button><button type="button" className="news-button danger" disabled={busy} onClick={archive}>{busy ? "Đang lưu trữ…" : "Xác nhận lưu trữ"}</button></div>
    </dialog>
  </article>;
}
