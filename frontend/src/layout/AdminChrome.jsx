import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import SiteLayout from "./SiteLayout.jsx";
import "./admin-chrome.css";

const AdminShellHostContext = createContext(null);

export function AdminIcon({ name, size = 18 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {name === "dashboard" && (
        <>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </>
      )}
      {name === "staff" && (
        <>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </>
      )}
      {(name === "write" || name === "edit") && (
        <>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
        </>
      )}
      {name === "trash" && (
        <>
          <path d="M3 6h18" />
          <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
          <path d="M10 11v6M14 11v6" />
        </>
      )}
      {name === "eye" && (
        <>
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
      {name === "search" && (
        <>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.8-3.8" />
        </>
      )}
      {name === "menuFold" && (
        <>
          <path d="M21 6H10M21 12H10M21 18H4" />
          <path d="m7 8-4 4 4 4" />
        </>
      )}
      {name === "menuUnfold" && (
        <>
          <path d="M21 6H10M21 12H10M21 18H4" />
          <path d="m3 8 4 4-4 4" />
        </>
      )}
      {name === "plus" && <path d="M12 5v14M5 12h14" />}
      {name === "menu" && (
        <>
          <path d="M17 8h1a4 4 0 0 1 0 8h-1" />
          <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
          <path d="M6 2v3M10 2v3M14 2v3" />
        </>
      )}
      {name === "table" && (
        <>
          <rect x="3" y="6" width="18" height="4" rx="1" />
          <path d="M6 10v9M18 10v9M4 15h4M16 15h4" />
        </>
      )}
      {name === "qr" && (
        <>
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <path d="M14 14h3v3h-3zM20 14h1v4h-3M14 20h7" />
        </>
      )}
      {name === "sales" && (
        <>
          <path d="M3 10h18M5 10v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9" />
          <path d="M4 10 6 4h12l2 6" />
          <path d="M9 14h6" />
        </>
      )}
      {name === "bell" && (
        <>
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 20a2 2 0 0 0 4 0" />
        </>
      )}
      {name === "bills" && (
        <>
          <path d="M5 3h14v18l-2.5-1.8L14 21l-2-1.8L10 21l-2.5-1.8L5 21Z" />
          <path d="M8 8h8M8 12h8M8 16h5" />
        </>
      )}
      {name === "chart" && (
        <>
          <path d="M3 20h18" />
          <rect x="5" y="12" width="3" height="8" rx="0.5" />
          <rect x="10.5" y="7" width="3" height="13" rx="0.5" />
          <rect x="16" y="4" width="3" height="16" rx="0.5" />
        </>
      )}
      {name === "wallet" && (
        <>
          <path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
          <path d="M16 12h5" />
          <circle cx="16.5" cy="12" r="1" />
        </>
      )}
      {name === "news" && (
        <>
          <path d="M4 5h13a1 1 0 0 1 1 1v13H6a2 2 0 0 1-2-2Z" />
          <path d="M18 9h2a1 1 0 0 1 1 1v7a2 2 0 0 1-2 2h-1" />
          <path d="M8 9h6M8 13h6M8 16h4" />
        </>
      )}
      {name === "feedback" && (
        <>
          <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" />
          <path d="M8 9h8M8 13h5" />
        </>
      )}
      {name === "account" && (
        <>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 20a8 8 0 0 1 16 0" />
        </>
      )}
      {name === "home" && (
        <>
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20h14V9.5" />
        </>
      )}
      {name === "arrowLeft" && <path d="M19 12H5m6-6-6 6 6 6" />}
      {name === "arrowRight" && <path d="M5 12h14m-6-6 6 6-6 6" />}
      {name === "refresh" && (
        <>
          <path d="M21 12a9 9 0 1 1-2.64-6.36" />
          <path d="M21 4v5h-5" />
        </>
      )}
      {name === "chevronRight" && <path d="m9 6 6 6-6 6" />}
      {name === "chevronLeft" && <path d="m15 6-6 6 6 6" />}
      {name === "chevronDown" && <path d="m6 9 6 6 6-6" />}
      {name === "sidebar" && <path d="M4 6h16M4 12h16M4 18h16" />}
      {name === "close" && <path d="M18 6 6 18M6 6l12 12" />}
    </svg>
  );
}

export function NavArrows({
  backHref = "#top",
  backLabel = "Quay lại",
  onBack,
  onNavigate,
  crumbs = [],
  homeHref = "#top",
  showHome = true,
  rightSlot = null,
}) {
  function handleBack(event) {
    if (onBack) {
      event.preventDefault();
      onBack();
      return;
    }
    if (onNavigate && backHref) {
      event.preventDefault();
      onNavigate(backHref);
      return;
    }
    if (backHref) {
      event.preventDefault();
      window.location.hash = backHref;
    } else {
      window.history.back();
    }
  }

  function handleForward() {
    window.history.forward();
  }

  function handleHome(event) {
    if (onNavigate) {
      event.preventDefault();
      onNavigate(homeHref);
    }
  }

  return (
    <div className="lecker-nav-bar">
      <div className="lecker-nav-left">
        <div className="lecker-arrow-group" role="group" aria-label="Điều hướng tới lui">
          <button
            type="button"
            className="lecker-arrow-btn"
            onClick={handleBack}
            aria-label={backLabel}
            title={backLabel}
          >
            <AdminIcon name="arrowLeft" size={16} />
          </button>
          <button
            type="button"
            className="lecker-arrow-btn"
            onClick={handleForward}
            aria-label="Tiến tới"
            title="Tiến tới"
          >
            <AdminIcon name="arrowRight" size={16} />
          </button>
          {showHome && (
            <a
              href={homeHref}
              className="lecker-arrow-btn"
              onClick={handleHome}
              aria-label="Về trang chủ"
              title="Trang chủ LECKER"
            >
              <AdminIcon name="home" size={16} />
            </a>
          )}
        </div>

        {crumbs.length > 0 && (
          <nav className="lecker-breadcrumbs" aria-label="Vị trí hiện tại">
            {crumbs.map((crumb, index) => {
              const last = index === crumbs.length - 1;
              return (
                <span key={`${crumb.label}-${index}`} className="lecker-crumb-item">
                  {index > 0 && (
                    <span className="lecker-crumb-sep" aria-hidden="true">
                      <AdminIcon name="chevronRight" size={13} />
                    </span>
                  )}
                  {crumb.href && !last ? (
                    <a
                      href={crumb.href}
                      onClick={(event) => {
                        if (crumb.onClick) {
                          event.preventDefault();
                          crumb.onClick();
                        } else if (onNavigate) {
                          event.preventDefault();
                          onNavigate(crumb.href);
                        }
                      }}
                    >
                      {crumb.label}
                    </a>
                  ) : (
                    <span className={last ? "is-current" : undefined} aria-current={last ? "page" : undefined}>
                      {crumb.label}
                    </span>
                  )}
                </span>
              );
            })}
          </nav>
        )}
      </div>
      {rightSlot && <div className="lecker-nav-right">{rightSlot}</div>}
    </div>
  );
}

const ADMIN_MENU = [
  { key: "overview", label: "Tổng quan", href: "#admin", icon: "dashboard" },
  { key: "sales", label: "Bán hàng", href: "#sale", icon: "sales" },
  { key: "staff", label: "Nhân viên", href: "#admin-staff", icon: "staff" },
  { key: "tables", label: "Bàn & Mã QR", href: "#admin-tables", icon: "table" },
  { key: "menu", label: "Thực đơn", href: "#admin-menu", icon: "menu" },
  { key: "bills", label: "Hóa đơn", href: "#bills", icon: "bills" },
  { key: "feedback", label: "Phản hồi khách", href: "#admin-feedback", icon: "feedback" },
  { key: "news", label: "Tin tức", href: "#news", icon: "news" },
];

const STAFF_MENU = [
  { key: "staff-home", label: "Bảng phục vụ", href: "#staff", icon: "dashboard" },
  { key: "staff-sale", label: "Bán hàng", href: "#sale", icon: "sales" },
  { key: "staff-bills", label: "Hóa đơn", href: "#bills", icon: "bills" },
  { key: "staff-news", label: "Tin tức nội bộ", href: "#news", icon: "news" },
];

function readCollapsedPref() {
  try {
    return localStorage.getItem("lecker_sidebar_collapsed") === "1";
  } catch {
    return false;
  }
}

function AdminShellFrame({
  role = "ADMIN",
  activeHref,
  layout,
  expiryNotice,
  onNavSelect,
  className = "",
  mainId,
  children,
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsedPref);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(max-width: 1024px)").matches
      : false,
  );
  const [flyoutKey, setFlyoutKey] = useState(null);
  const sidebarRef = useRef(null);
  const drawerButtonRef = useRef(null);
  const drawerCloseRef = useRef(null);
  const restoreDrawerFocus = useRef(false);
  const isAdmin = role === "ADMIN";
  const menuItems = isAdmin ? ADMIN_MENU : STAFF_MENU;
  const workspaceRoot = isAdmin ? "#admin" : "#staff";
  // Never render icon-only collapsed sidebar inside the mobile drawer
  const effectiveCollapsed = collapsed && !isMobileViewport;

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 1024px)");
    const update = () => {
      setIsMobileViewport(mq.matches);
      if (!mq.matches) setDrawerOpen(false);
    };
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);

  const closeDrawer = useCallback(() => {
    restoreDrawerFocus.current = true;
    setDrawerOpen(false);
  }, []);

  useLayoutEffect(() => {
    if (drawerOpen && isMobileViewport) {
      drawerCloseRef.current?.focus();
    } else if (restoreDrawerFocus.current) {
      restoreDrawerFocus.current = false;
      drawerButtonRef.current?.focus();
    }
  }, [drawerOpen, isMobileViewport]);

  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event) => {
      if (event.key === "Escape") closeDrawer();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [drawerOpen, closeDrawer]);

  const activeParentKey = useMemo(() => {
    for (const item of menuItems) {
      if (item.children?.some((child) => child.href === activeHref)) {
        return item.key;
      }
    }
    return null;
  }, [menuItems, activeHref]);

  const [openGroups, setOpenGroups] = useState(() => (activeParentKey ? { [activeParentKey]: true } : {}));

  useLayoutEffect(() => {
    if (activeParentKey) {
      setOpenGroups((prev) => (prev[activeParentKey] ? prev : { ...prev, [activeParentKey]: true }));
    }
    setFlyoutKey(null);
  }, [activeParentKey, activeHref]);

  useLayoutEffect(() => {
    if (!flyoutKey) return;
    function handleOutside(event) {
      if (sidebarRef.current && !sidebarRef.current.contains(event.target)) {
        setFlyoutKey(null);
      }
    }
    function handleEscape(event) {
      if (event.key === "Escape") setFlyoutKey(null);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [flyoutKey]);

  function toggleCollapsed() {
    setFlyoutKey(null);
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("lecker_sidebar_collapsed", next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  function handleGroupToggle(groupKey) {
    if (collapsed) {
      setFlyoutKey((prev) => (prev === groupKey ? null : groupKey));
      return;
    }
    setOpenGroups((prev) => ({ ...prev, [groupKey]: !prev[groupKey] }));
  }

  function handleNavClick(event, href) {
    if (drawerOpen) closeDrawer();
    setFlyoutKey(null);
    if (onNavSelect) {
      const handled = onNavSelect(event, href);
      if (handled) return;
    }
    if (layout?.onNavigate && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      layout.onNavigate(href);
    }
  }

  return (
    <div className={`lecker-admin-shell${effectiveCollapsed ? " is-collapsed" : ""} ${className}`.trim()}>
      <aside
        ref={sidebarRef}
        inert={isMobileViewport && !drawerOpen}
        className={`lecker-admin-sidebar${drawerOpen ? " is-open" : ""}${effectiveCollapsed ? " is-collapsed" : ""}`}
        aria-label={isAdmin ? "Điều hướng quản trị" : "Điều hướng nhân viên"}
      >
        <div className="lecker-sidebar-top">
          <a
            className="lecker-sidebar-brand"
            href={workspaceRoot}
            onClick={(event) => handleNavClick(event, workspaceRoot)}
            title={effectiveCollapsed ? "LECKER" : undefined}
          >
            {effectiveCollapsed ? (
              <span className="lecker-brand-mini">L</span>
            ) : (
              <span className="lecker-brand-mfilm">
                <span className="lecker-brand-word">
                  <span className="lecker-brand-initial">L</span>
                  <span className="lecker-brand-rest">ECKER</span>
                </span>
                <span className="lecker-brand-divider" aria-hidden="true" />
                <span className="lecker-brand-role">{isAdmin ? "QUẢN TRỊ" : "NHÂN VIÊN"}</span>
              </span>
            )}
            <span className="lecker-sidebar-link-description">{isAdmin ? " — Tổng quan quản trị" : " — Bảng phục vụ nhân viên"}</span>
          </a>
          <button
            type="button"
            className="lecker-sidebar-collapse-btn"
            onClick={toggleCollapsed}
            aria-label={effectiveCollapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"}
            title={effectiveCollapsed ? "Mở rộng menu" : "Thu gọn menu"}
          >
            <AdminIcon name={effectiveCollapsed ? "menuUnfold" : "menuFold"} size={17} />
          </button>
          <button
            type="button"
            ref={drawerCloseRef}
            className="lecker-sidebar-close"
            aria-label="Đóng thanh điều hướng"
            onClick={closeDrawer}
          >
            <AdminIcon name="close" size={18} />
          </button>
        </div>

        <nav className="lecker-sidebar-nav" aria-label={isAdmin ? "Chức năng quản trị" : "Chức năng nhân viên"}>
          {menuItems.map((item) => {
            if (item.children) {
              const hasActiveChild = item.children.some((child) => child.href === activeHref);
              const isOpen = !collapsed && Boolean(openGroups[item.key]);
              const isFlyoutPinned = collapsed && flyoutKey === item.key;
              return (
                <div
                  key={item.key}
                  className={`lecker-sidebar-accordion${isOpen ? " is-open" : ""}${isFlyoutPinned ? " is-flyout-open" : ""}`}
                >
                  <button
                    type="button"
                    className={`lecker-sidebar-link lecker-sidebar-parent${hasActiveChild ? " has-active" : ""}`}
                    aria-expanded={collapsed ? isFlyoutPinned : isOpen}
                    aria-haspopup={collapsed ? "menu" : undefined}
                    title={collapsed ? item.label : undefined}
                    onClick={() => handleGroupToggle(item.key)}
                  >
                    <AdminIcon name={item.icon} size={19} />
                    {!collapsed && <span className="lecker-sidebar-label">{item.label}</span>}
                    {!collapsed && (
                      <span className={`lecker-sidebar-chevron${isOpen ? " is-open" : ""}`} aria-hidden="true">
                        <AdminIcon name="chevronDown" size={15} />
                      </span>
                    )}
                  </button>

                  {collapsed ? (
                    <div className="lecker-sidebar-flyout" role="menu" aria-label={item.label}>
                      <div className="lecker-flyout-card">
                        <div className="lecker-flyout-head">{item.label}</div>
                        <div className="lecker-flyout-items">
                          {item.children.map((child) => {
                            const isCurrent = child.href === activeHref;
                            return (
                              <a
                                key={child.href}
                                href={child.href}
                                role="menuitem"
                                className="lecker-flyout-link"
                                aria-current={isCurrent ? "page" : undefined}
                                onClick={(event) => handleNavClick(event, child.href)}
                              >
                                <AdminIcon name={child.icon} size={15} />
                                <span>{child.label}</span>
                              </a>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className={`lecker-sidebar-collapse-grid${isOpen ? " is-open" : ""}`}>
                      <div className="lecker-sidebar-collapse-inner">
                        <div className="lecker-sidebar-submenu">
                          {item.children.map((child) => {
                            const isCurrent = child.href === activeHref;
                            return (
                              <a
                                key={child.href}
                                href={child.href}
                                className="lecker-sidebar-link lecker-sidebar-sublink"
                                aria-current={isCurrent ? "page" : undefined}
                                onClick={(event) => handleNavClick(event, child.href)}
                              >
                                <AdminIcon name={child.icon} size={15} />
                                <span className="lecker-sidebar-label">{child.label}</span>
                              </a>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            }

            const isCurrent =
              item.href === activeHref ||
              (item.href === "#admin" && (activeHref === "#statistics" || activeHref === "#sale-income"));
            return (
              <div key={item.href} className="lecker-sidebar-leaf">
                <a
                  href={item.href}
                  className="lecker-sidebar-link"
                  aria-current={isCurrent ? "page" : undefined}
                  title={effectiveCollapsed ? item.label : undefined}
                  onClick={(event) => handleNavClick(event, item.href)}
                >
                  <AdminIcon name={item.icon} size={19} />
                  {!effectiveCollapsed && <span className="lecker-sidebar-label">{item.label}</span>}
                </a>
                {effectiveCollapsed ? <span className="lecker-sidebar-tooltip" aria-hidden="true">{item.label}</span> : null}
              </div>
            );
          })}
        </nav>

        <div className="lecker-sidebar-footer">
          {!effectiveCollapsed && (
            <small className="lecker-sidebar-caption">
              {isAdmin ? "HỆ THỐNG QUẢN TRỊ LECKER" : "KHÔNG GIAN PHỤC VỤ LECKER"}
            </small>
          )}
        </div>
      </aside>

      {drawerOpen && (
        <div
          className="lecker-sidebar-backdrop"
          aria-hidden="true"
          onClick={closeDrawer}
        />
      )}

      <div className="lecker-admin-body" inert={isMobileViewport && drawerOpen}>
        <SiteLayout
          {...(layout || {})}
          management
          showFooter={false}
          mobileSidebarButton={
            <button
              type="button"
              ref={drawerButtonRef}
              className="lecker-mobile-drawer-btn"
              aria-label="Mở menu quản trị"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen((open) => !open)}
            >
              <AdminIcon name="sidebar" size={19} />
            </button>
          }
        >
          {expiryNotice}
          <div className="lecker-admin-stage" id={mainId}>
            {children}
          </div>
        </SiteLayout>
      </div>
    </div>
  );
}

export function AdminShellHost({ role, activeHref, layout, expiryNotice, children }) {
  const [meta, setMeta] = useState({});
  const callbacksRef = useRef({ onBack: undefined, onNavSelect: undefined });
  const setPageMeta = useCallback((nextMeta, nextCallbacks) => {
    callbacksRef.current = nextCallbacks || { onBack: undefined, onNavSelect: undefined };
    setMeta((prev) => {
      if (
        prev.activeHref === nextMeta.activeHref &&
        prev.backHref === nextMeta.backHref &&
        prev.backLabel === nextMeta.backLabel &&
        prev.className === nextMeta.className &&
        prev.mainId === nextMeta.mainId &&
        prev.navRight === nextMeta.navRight &&
        prev.crumbs === nextMeta.crumbs &&
        prev.hasOnBack === nextMeta.hasOnBack
      ) {
        return prev;
      }
      return nextMeta;
    });
  }, []);

  const handleBack = useCallback(() => {
    if (callbacksRef.current.onBack) {
      callbacksRef.current.onBack();
    }
  }, []);

  const handleNavSelect = useCallback((event, href) => {
    if (callbacksRef.current.onNavSelect) {
      return callbacksRef.current.onNavSelect(event, href);
    }
    return false;
  }, []);

  const ctx = useMemo(() => ({ setPageMeta }), [setPageMeta]);

  return (
    <AdminShellHostContext.Provider value={ctx}>
      <AdminShellFrame
        role={role}
        activeHref={meta.activeHref || activeHref}
        layout={layout}
        expiryNotice={expiryNotice}
        backHref={meta.backHref}
        backLabel={meta.backLabel}
        onBack={meta.hasOnBack ? handleBack : undefined}
        onNavSelect={handleNavSelect}
        crumbs={meta.crumbs || []}
        navRight={meta.navRight || null}
        className={meta.className || ""}
        mainId={meta.mainId}
      >
        {children}
      </AdminShellFrame>
    </AdminShellHostContext.Provider>
  );
}

export default function AdminShell(props) {
  const host = useContext(AdminShellHostContext);
  const {
    activeHref,
    backHref,
    backLabel,
    onBack,
    onNavSelect,
    crumbs,
    navRight,
    className,
    mainId,
    children,
  } = props;

  useLayoutEffect(() => {
    if (!host) return;
    host.setPageMeta(
      {
        activeHref,
        backHref,
        backLabel,
        crumbs,
        navRight,
        className,
        mainId,
        hasOnBack: Boolean(onBack),
      },
      { onBack, onNavSelect },
    );
  }, [host, activeHref, backHref, backLabel, crumbs, navRight, className, mainId, onBack, onNavSelect]);

  if (host) {
    return children;
  }

  return <AdminShellFrame {...props} />;
}
