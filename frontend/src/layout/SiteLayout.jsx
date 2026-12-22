import { useEffect, useId, useRef, useState } from "react";
import AccountAvatar from "./AccountAvatar.jsx";

const noticeTime = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
const maxRecentReadNotices = 120;
function formattedTime(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? noticeTime.format(date) : null;
}

const customerMenuHref = "#customer";
const navigation = [
  { label: "Trang chủ", key: "home", href: "#top" },
  { label: "Thực đơn", key: "menu", href: customerMenuHref },
  { label: "Giải trí", key: "games", href: "#games" },
  { label: "Tin tức", key: "news" },
  { label: "Về chúng tôi", key: "about", href: "#about" },
];

const phone = "0934678320";
const email = "duymanh@gmail.com";

function localLink(href) {
  return typeof href === "string" && /^(?:#[\w-]+$|\/(?!\/))/.test(href) && !/[\\\r\n]/.test(href);
}

function SiteLink({ href, children, ...props }) {
  return localLink(href)
    ? <a href={href} {...props}>{children}</a>
    : <span aria-disabled="true" title="Nội dung chưa được kết nối">{children}</span>;
}

function Icon({ name }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    {name === "search" && <><circle cx="10.8" cy="10.8" r="5.6" /><path d="m15 15 4 4" /></>}
    {name === "heart" && <path d="M12 19 5.4 12.7a4 4 0 1 1 5.7-5.6l.9.9.9-.9a4 4 0 1 1 5.7 5.6Z" />}
    {name === "bell" && <path d="M18 8a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8m-8 11a2 2 0 0 0 4 0" />}
    {name === "menu" && <path d="M4 6h16M4 12h16M4 18h16" />}
    {name === "account" && <><circle cx="12" cy="8" r="3" /><path d="M5 20a7 7 0 0 1 14 0" /></>}
    {name === "logout" && <path d="M10 4H5v16h5m4-12 4 4-4 4m-5-4h9" />}
    {name === "sales" && <path d="M5 11h14M7 11v8m10-8v8M6 6h12l2 5H4l2-5Z" />}
    {name === "dashboard" && <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>}
    {name === "table" && <><rect x="3" y="6" width="18" height="4" rx="1" /><path d="M6 10v9M18 10v9" /></>}
    {name === "arrowLeft" && <path d="M19 12H5m6-6-6 6 6 6" />}
    {name === "pin" && <><path d="M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.5" /></>}
    {name === "phone" && <path d="m8 3 3 5-3 2a10 10 0 0 0 6 6l2-3 5 3v2a3 3 0 0 1-3 3C10 21 3 14 3 6a3 3 0 0 1 3-3Z" />}
    {name === "mail" && <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>}
    {name === "up" && <path d="M12 19V5m-5 5 5-5 5 5" />}
    {name === "bean" && <><path d="M12 3c-4.4 0-8 4-8 9s3.6 9 8 9 8-4 8-9-3.6-9-8-9Z" /><path d="M12 3c-2 3.5-2 7 0 9s2 5.5 0 9" /></>}
  </svg>;
}

function SiteFooter({ links, currentPage }) {
  return <footer className="site-footer">
    <div className="footer-inner">
      <div className="footer-columns">
        <div className="footer-intro">
          <a className="brand footer-brand" href="#top" aria-label="LECKER Coffee Cafe Về trang chủ">
            <strong>LECKER</strong><span>COFFEE CAFE</span>
          </a>
          <p className="footer-tagline">Cà phê ngon,<br />chuyện trò lâu hơn.</p>
          <p>Dành một khoảng thảnh thơi<br />cho chính mình, mỗi ngày.</p>
        </div>
        <section aria-labelledby="footer-visit">
          <h2 id="footer-visit">Ghé LECKER</h2>
          <address className="footer-contact">
            <div><span className="footer-contact-icon"><Icon name="pin" /></span>
              <p><span>Địa chỉ</span>295 Nguyễn Tất Thành</p></div>
            <div><span className="footer-contact-icon"><Icon name="phone" /></span>
              <p><span>Điện thoại</span><a href={`tel:${phone}`}>{phone}</a></p></div>
            <div><span className="footer-contact-icon"><Icon name="mail" /></span>
              <p><span>Email</span><a href={`mailto:${email}`}>{email}</a></p></div>
          </address>
          <a className="footer-call" href={`tel:${phone}`}><Icon name="phone" />Gọi cho LECKER</a>
        </section>
        <div>
          <h2>Giờ mở cửa</h2>
          <p className="footer-hours"><time dateTime="08:00">08:00</time> – <time dateTime="23:00">23:00</time></p>
          <p>Hẹn bạn một ly cà phê.</p>
          <h2 className="footer-explore" id="footer-explore">Khám phá</h2>
          <nav aria-labelledby="footer-explore">
            <SiteLink href={links.menu ?? customerMenuHref}>Thực đơn</SiteLink>
            <a href="#games">Góc giải trí</a>
            <SiteLink href={links.news}>Tin tức</SiteLink>
            <a href="#about">Về chúng tôi</a>
          </nav>
        </div>
        <div>
          <h2>Chút cảm hứng</h2>
          <p>Gửi bạn một chút dịu dàng.</p>
          <div className="footer-gallery">
            <figure><img src="/images/latte.jpg" alt="" loading="lazy" /><figcaption>Khoảnh khắc cà phê</figcaption></figure>
            <figure><img src="/images/cafe-interior.jpg" alt="" loading="lazy" /><figcaption>Một chút thảnh thơi</figcaption></figure>
          </div>
        </div>
      </div>
      <div className="footer-bottom">
        <small>© 2026 LECKER Coffee Cafe</small>
        <button type="button" className="footer-back-to-top" onClick={() => {
          document.getElementById(currentPage === "news" ? "main" : "top")?.focus({ preventScroll: true });
          window.scrollTo({ top: 0, behavior: "instant" });
        }}>Về đầu trang <Icon name="up" /></button>
      </div>
    </div>
  </footer>;
}

export default function SiteLayout({ children, account = null, notifications = null, links = {}, onNavigate,
  currentPage = "home", isAuthPage = false, showHeader = true, showFooter = true, notificationState = "ready", onRetryNotifications, onLogout, management = false, homepage = false,
  readNotices, setReadNotices, mobileSidebarButton = null }) {
  const [panel, setPanel] = useState(null);
  const regionId = useId();
  const menuButton = useRef(null);
  const accountButton = useRef(null);
  const notificationButton = useRef(null);
  const headerInner = useRef(null);
  const isStaff = account?.role === "STAFF" || account?.role === "ADMIN";
  const recipient = isStaff ? account.id : null;
  const feedItems = recipient && notifications?.recipientId === recipient ? notifications.items : null;
  const [localRead, setLocalRead] = useState(null);
  const read = setReadNotices ? readNotices : localRead;
  const setRead = setReadNotices ?? setLocalRead;
  useEffect(() => {
    if (panel !== "notifications" || !feedItems?.length) return;
    setRead(previous => {
      const recent = previous?.recipient === recipient ? previous.ids : new Set();
      const visibleIds = new Set(feedItems.map(item => item.id));
      const ids = new Set([...recent].filter(id => !visibleIds.has(id)).concat([...visibleIds]).slice(-maxRecentReadNotices));
      return { recipient, ids };
    });
  }, [panel, recipient, feedItems, setRead]);
  useEffect(() => {
    if (!panel || !headerInner.current) return;
    const inner = headerInner.current;
    const update = () => inner.style.setProperty("--panel-header-height", `${inner.getBoundingClientRect().height}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(inner);
    return () => { observer.disconnect(); inner.style.removeProperty("--panel-header-height"); };
  }, [panel]);
  const notices = feedItems
    ? [...new Map(feedItems.map(notice => [notice.id, notice])).values()].map(notice => ({
      ...notice, read: read?.recipient === recipient && read.ids.has(notice.id),
    }))
    : null;
  const unread = notices?.filter((notice) => !notice.read).length ?? 0;

  function toggle(name) { setPanel((current) => current === name ? null : name); }
  function selectAccountAction(action) {
    accountButton.current?.focus({ preventScroll: true });
    setPanel(null);
    action();
  }
  function handleHeaderKey(event) {
    if (event.key !== "Escape" || !panel) return;
    event.preventDefault();
    const trigger = ({ menu: menuButton, account: accountButton, notifications: notificationButton })[panel].current;
    if (trigger?.getClientRects().length) trigger.focus();
    else event.currentTarget.querySelector(".brand")?.focus();
    setPanel(null);
  }

  return <>
    <div id="top" tabIndex={-1} />
    <a href="#main" className="skip-link" onClick={event => {
      event.preventDefault();
      document.getElementById("main")?.focus();
    }}>Bỏ qua điều hướng</a>
    {showHeader && (
    <header className={`site-header${management ? " billing-header" : ""}${isAuthPage ? " site-header-auth" : ""}${homepage ? " site-header-home" : ""}`} onKeyDown={handleHeaderKey} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setPanel(null);
    }}>
      <div className="header-inner" ref={headerInner}>
        {management ? <div className="management-header-left">
          {mobileSidebarButton}
          <strong className="billing-header-title mfilm-header-greeting">
            <span className="mfilm-greeting-prefix">
              {(() => {
                const hour = new Date().getHours();
                if (hour < 12) return "Chào buổi sáng,";
                if (hour < 18) return "Chào buổi chiều,";
                return "Chào buổi tối,";
              })()}
            </span>{" "}
            <span className="mfilm-greeting-name">{account?.name || (account?.role === "ADMIN" ? "Quản trị viên" : "Nhân viên")}</span>
          </strong>
        </div> : <>
        <a className="brand" href="#top" aria-label="LECKER Coffee Cafe Trang chủ">
          <span className="brand-crest" aria-hidden="true"><Icon name="bean" /></span>
          <span className="brand-text">
            <strong>LECKER</strong>
            <span>Coffee Cafe</span>
          </span>
        </a>
        {isAuthPage && (
          <a href="#top" className="auth-mobile-back" aria-label="Quay lại trang chủ" title="Trang chủ">
            <Icon name="arrowLeft" />
          </a>
        )}
        <button ref={menuButton} type="button" className="icon-button mobile-toggle" aria-label="Điều hướng"
          aria-expanded={panel === "menu"} aria-controls={`${regionId}-nav`} onClick={() => toggle("menu")}>
          <Icon name="menu" />
        </button>
        <nav id={`${regionId}-nav`} className={`header-nav ${panel === "menu" ? "is-open" : ""}`} aria-label="Điều hướng chính">
          {navigation.map(({ label, href, key }) => (
            <SiteLink key={label} href={links[key] ?? href} aria-current={key === currentPage ? "page" : undefined}
              onClick={() => { if (panel === "menu") menuButton.current?.focus(); setPanel(null); }}>{label}</SiteLink>
          ))}
        </nav>
        </>}
        <div className="header-actions">
          {!management && !isAuthPage && <>
          <a className="icon-button" href={links.menu ?? customerMenuHref} aria-label="Tìm món trong thực đơn"><Icon name="search" /></a>
          <a className="icon-button" href="#most-ordered" aria-label="Món được gọi nhiều"><Icon name="heart" /></a>
          </>}
          {isStaff && <div className="header-control notification-control">
            <button type="button" ref={notificationButton} className="icon-button"
              aria-label={unread ? `Thông báo, ${unread} chưa đọc` : "Thông báo"}
              aria-expanded={panel === "notifications"} aria-controls={`${regionId}-notifications`}
              onClick={() => toggle("notifications")}>
              <Icon name="bell" />{unread > 0 && <span className="notification-dot" />}
              {management && <span className="billing-header-action-label">Thông báo</span>}
            </button>
            <section className="header-panel notification-panel" id={`${regionId}-notifications`} hidden={panel !== "notifications"} aria-label="Thông báo phục vụ">
              <h2>Thông báo</h2>
              {notificationState === "loading" ? <p role="status">Đang tải thông báo…</p>
                : notificationState === "error" ? <div role="alert"><p>Chưa tải được thông báo.</p><button type="button" onClick={onRetryNotifications}>Thử lại</button></div>
                : notices === null ? <p>Chưa kết nối thông báo phục vụ.</p>
                : notices.length === 0 ? <p>Chưa có thông báo.</p>
                  : <ul className="notice-list">{notices.map(({ id, message, href, type, createdAt, read }) => <li key={id}>
                    <span className={`notice-symbol ${read ? "is-read" : ""}`} aria-hidden="true"><Icon name="bell" /></span>
                    <div><span className="notice-kind">{type === "ORDER" ? "Gọi món" : type === "WAITER" ? "Gọi phục vụ" : type === "BILL" ? "Yêu cầu thanh toán" : "Thông báo"}</span>
                      <p>{localLink(href) ? <a href={href} onClick={() => setPanel(null)}>{message}</a> : message}</p>
                      {formattedTime(createdAt) && <time dateTime={createdAt}>{formattedTime(createdAt)}</time>}
                    </div>
                  </li>)}</ul>}
            </section>
          </div>}
          {!account && localLink(links.login) ? (
            currentPage === "login"
              ? null
              : <a href={links.login} className="header-login-pill" aria-label="Đăng nhập">
                  <Icon name="account" />
                  <span className="header-login-label">Đăng nhập</span>
                </a>
          ) : <div className="header-control">
            <button type="button" ref={accountButton} className={`icon-button${!management && account ? " header-account-pill" : ""}`} aria-label={account ? `Tài khoản ${account.name}` : "Tài khoản"}
              aria-expanded={panel === "account"} aria-controls={`${regionId}-account`} onClick={() => toggle("account")}>
              <AccountAvatar name={account?.name} url={account?.avatarUrl} />
              {!management && account?.name && <span className="header-account-name">{account.name}</span>}
              {management && <span className="billing-header-action-label">Tài khoản</span>}
            </button>
            <section className="header-panel account-panel" id={`${regionId}-account`} hidden={panel !== "account"} aria-label="Thông tin tài khoản">
              <div className="account-panel-identity">
                <AccountAvatar name={account?.name} url={account?.avatarUrl} />
                <div><h2>{account?.name || "Tài khoản"}</h2>
                  {account?.role && <p>{{ ADMIN: "Quản trị viên", STAFF: "Nhân viên", CUSTOMER: "Khách hàng" }[account.role]}</p>}</div>
              </div>
              {account && onNavigate && <button type="button" className="account-panel-action" onClick={() => selectAccountAction(() => onNavigate("#account"))}>
                <Icon name="account" /> <span>Thông tin tài khoản</span>
              </button>}
              {isStaff && onNavigate && <button type="button" className="account-panel-action" onClick={() => selectAccountAction(() => onNavigate("#account-password"))}>
                <Icon name="account" /> <span>Đổi mật khẩu</span>
              </button>}
              {!management && account?.role === "ADMIN" && onNavigate && <button type="button" className="account-panel-action" onClick={() => selectAccountAction(() => onNavigate("#admin"))}>
                <Icon name="dashboard" /> <span>Vào khu vực quản trị</span>
              </button>}
              {!management && account?.role === "STAFF" && onNavigate && <button type="button" className="account-panel-action" onClick={() => selectAccountAction(() => onNavigate("#staff"))}>
                <Icon name="dashboard" /> <span>Vào không gian nhân viên</span>
              </button>}
              {!account && <p className="account-panel-empty">Bạn chưa đăng nhập.</p>}
              {account && onLogout && <div className="account-panel-footer"><button type="button" className="account-panel-action" onClick={() => selectAccountAction(onLogout)}>
                <Icon name="logout" /> <span>Đăng xuất</span>
              </button></div>}
            </section>
          </div>}
        </div>
      </div>
    </header>
    )}
    <main id="main" className={homepage ? "site-main-home" : !showHeader ? "site-main-auth" : undefined} tabIndex={-1}>{children}</main>
    {!management && showFooter && <SiteFooter links={links} currentPage={currentPage} />}
  </>;
}
