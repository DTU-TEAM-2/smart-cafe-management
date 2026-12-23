import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import HomePage from "../home/HomePage.jsx";
import SiteLayout from "./SiteLayout.jsx";
import LoginPage from "../auth/LoginPage.jsx";
import RegisterPage from "../auth/RegisterPage.jsx";
import ForgotPasswordPage from "../auth/ForgotPasswordPage.jsx";
import OtpPage from "../auth/OtpPage.jsx";
import ResetPasswordPage from "../auth/ResetPasswordPage.jsx";
import AdminDashboard from "../dashboard/AdminDashboard.jsx";
import StaffDashboard from "../dashboard/StaffDashboard.jsx";
import SalesWorkspace from "../sales/SalesWorkspace.jsx";
import BillsWorkspace from "../billing/BillsWorkspace.jsx";
import CustomerApp from "../customer/CustomerApp.jsx";
import CustomerJoinPage from "../customer/CustomerJoinPage.jsx";
import GamesHubPage from "../games/GamesHubPage.jsx";
import MenuAdmin from "../menu/MenuAdmin.jsx";
import TableManagement from "../tables/TableManagementPage.jsx";
import NewsPage from "../news/NewsPage.jsx";
import StaffWorkspace from "../staff/StaffWorkspace.jsx";
import { useAuth } from "../auth/AuthContext.jsx";
import PersonnelAccountPage from "../account/AccountPage.jsx";
import PasswordExpiryNotice from "../account/PasswordExpiryNotice.jsx";
import LeaveProfileDialog from "../account/LeaveProfileDialog.jsx";

import useNewsSocket from "../news/useNewsSocket.js";
import AdminShell, { AdminShellHost } from "./AdminChrome.jsx";
import { guestSessionClosedReason, readCustomerSession } from "../customer/customerSession.js";
import { isCustomerJoinRoute } from "../customer/guestSessionApi.js";

const roles = { ADMIN: "Quản trị viên", STAFF: "Nhân viên phục vụ", CUSTOMER: "Khách hàng thân thiết" };
const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });
const logoutNavigation = Symbol("logout");
const headerRequestTimeoutMs = 10000;
const staffRecheckRetryMs = 5000;
const maxStaffRecheckRetries = 3;
const hashEntryKey = "__leckerHashEntry";
const accountTextFields = ["username", "email", "phone", "address", "birthday", "gender", "salary", "avatarUrl"];

function historyIndex() {
  return window.navigation?.currentEntry?.index ?? history.state?.[hashEntryKey];
}

function markHashEntry(index) {
  if (window.navigation?.currentEntry || (history.state != null
    && (typeof history.state !== "object" || Array.isArray(history.state)))) return;
  history.replaceState({ ...history.state, [hashEntryKey]: index }, "");
}

function isHomeId(id) {
  return typeof id === "string" && /^[1-9]\d{0,18}$/.test(id)
    && (id.length < 19 || id <= "9223372036854775807");
}

function isBirthday(value) {
  if (value == null) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isHomeAccount(account) {
  return isHomeId(account?.id)
    && typeof account.role === "string" && Object.hasOwn(roles, account.role)
    && typeof account.name === "string" && !!account.name.trim()
    && accountTextFields.every(field => account[field] == null || typeof account[field] === "string")
    && isBirthday(account.birthday);
}

function isNotice(item) {
  return typeof item?.id === "string" && !!item.id.trim()
    && typeof item.message === "string" && !!item.message.trim()
    && ["type", "tableId", "tableName", "createdAt", "href"].every(field => item[field] == null || typeof item[field] === "string")
    && (item.tableId == null || isHomeId(item.tableId))
    && (item.type == null || ["ORDER", "WAITER", "BILL"].includes(item.type))
    && (item.createdAt == null || /^\d{4}-\d{2}-\d{2}T.*Z$/.test(item.createdAt)
      && isBirthday(item.createdAt.slice(0, 10)) && Number.isFinite(Date.parse(item.createdAt)));
}

export default function HomeShell({ authorization, credentials, loginHref = "#login" }) {
  const { sessionGeneration } = useAuth();
  return <ScopedHomeShell key={`${authorization ?? ""}:${credentials ?? ""}:${sessionGeneration}`}
    authorization={authorization} credentials={credentials} loginHref={loginHref} />;
}

function ScopedHomeShell({ authorization, credentials, loginHref }) {
  const auth = useAuth();
  const { captureSession, expireSession, isCurrentSession, verifiedIdentity, verificationStatus, retryVerification } = auth;
  const [hash, setHash] = useState(() => window.location.hash || "#top");
  const currentHash = useRef(hash);
  const currentHistoryIndex = useRef(historyIndex() ?? 0);
  const dirty = useRef(false);
  const tableGuard = useRef({ dirty: false, busy: false, mustReload: false });
  const [tableBusy, setTableBusy] = useState(false);
  const [tableForbidden, setTableForbidden] = useState(false);
  const [feedbackForbidden, setFeedbackForbidden] = useState(false);
  const onTableGuardChange = useCallback(value => { tableGuard.current = value; setTableBusy(value.busy); }, []);
  const hasChanges = useCallback(() => dirty.current || tableGuard.current.dirty || tableGuard.current.busy || tableGuard.current.mustReload, []);
  const newsGuard = useRef(null);
  const approvedNewsHash = useRef(null);
  const setNavigationGuard = useCallback(guard => { newsGuard.current = guard; }, []);
  const [pendingNavigation, setPendingNavigation] = useState(null);
  const onDirtyChange = useCallback(value => { dirty.current = value; }, []);
  const handleNavigate = useCallback(next => {
    if (next === currentHash.current) return;
    if (hasChanges()) {
      setPendingNavigation(next);
      return;
    }
    if (newsGuard.current && !newsGuard.current()) return;
    approvedNewsHash.current = next;
    window.location.hash = next;
  }, [hasChanges]);
  const acceptHash = useCallback(next => {
    const index = historyIndex();
    if (Number.isSafeInteger(index) && index >= 0) currentHistoryIndex.current = index;
    else if (next !== currentHash.current) markHashEntry(++currentHistoryIndex.current);
    currentHash.current = next;
    setHash(next);
  }, []);
  const restoreHash = useCallback(() => {
    if ((location.hash || "#top") === currentHash.current) return;
    const arrived = historyIndex();
    const previous = currentHistoryIndex.current;
    if (previous >= 0 && arrived >= 0 && previous !== arrived) {
      history.go(previous - arrived);
    } else {
      history.replaceState(history.state, "", currentHash.current);
    }
  }, []);
  const [identity, setIdentity] = useState({ status: "loading", account: null });
  const [profileDisplay, setProfileDisplay] = useState(null);
  const displaySequence = useRef(0);
  const appliedDisplaySequence = useRef(0);
  const nextDisplaySequence = useCallback(() => ++displaySequence.current, []);
  const verifiedProfileScope = useRef(null);
  const getProfileScope = useCallback(() => verifiedProfileScope.current, []);
  const [readNotices, setReadNotices] = useState(null);
  const usesAuthBearer = Boolean(auth.token && authorization === `Bearer ${auth.token}`);
  const identityMismatch = Boolean(usesAuthBearer && verifiedIdentity && identity.account &&
    (verifiedIdentity.id !== identity.account.id || verifiedIdentity.role !== identity.account.role));
  const identityStatus = identityMismatch || (usesAuthBearer && verificationStatus === "error") ? "error"
    : usesAuthBearer && verificationStatus !== "ready" ? "loading" : identity.status;
  const account = identityStatus === "ready" ? identity.account : null;
  const lastVerifiedAccount = useRef(null);
  useLayoutEffect(() => {
    verifiedProfileScope.current = account;
    if (account || identityMismatch || identityStatus === "ready") lastVerifiedAccount.current = account;
  }, [account, identityMismatch, identityStatus]);
  const suspendedAccount = account || identityMismatch || identityStatus === "ready" ? null : lastVerifiedAccount.current;
  const profileAccount = account ?? suspendedAccount;
  const profileScopeKey = ["ADMIN", "STAFF"].includes(profileAccount?.role) ? `${profileAccount.id}:${profileAccount.role}` : null;
  const [accountAttempt, setAccountAttempt] = useState(0);
  const staffRecheckPending = useRef(false);
  const staffRecheckRetries = useRef(0);
  const feedPaused = useRef(false);
  const mismatchRetried = useRef(false);
  const recheckIdentity = useCallback(() => {
    if (staffRecheckPending.current) return;
    staffRecheckPending.current = true;
    verifiedProfileScope.current = null;
    staffRecheckRetries.current = 0;
    setIdentity({ status: "loading", account: null });
    setAccountAttempt(value => value + 1);
  }, []);
  const onFeedbackForbidden = useCallback(() => {
    setFeedbackForbidden(true);
    retryVerification();
    recheckIdentity();
  }, [retryVerification, recheckIdentity]);
  const onTableForbidden = useCallback(() => {
    tableGuard.current = { dirty: false, busy: false, mustReload: false };
    setTableBusy(false);
    // On denied access, close the old editor and its pending navigation before re-verifying.
    window.history.replaceState(window.history.state, "", currentHash.current);
    setTableForbidden(true); setPendingNavigation(null); recheckIdentity();
  }, [recheckIdentity]);
  useEffect(() => {
    if (account) mismatchRetried.current = false;
    if (identityMismatch && !mismatchRetried.current) {
      mismatchRetried.current = true;
      retryVerification();
      recheckIdentity();
    }
  }, [account, identityMismatch, recheckIdentity, retryVerification]);
  function retryIdentity() {
    if (usesAuthBearer && (identityMismatch || verificationStatus === "error")) retryVerification();
    verifiedProfileScope.current = null;
    staffRecheckPending.current = false;
    setIdentity({ status: "loading", account: null });
    setAccountAttempt(value => value + 1);
  }
  const news = useNewsSocket(authorization, account, recheckIdentity);
  const [feed, setFeed] = useState({ status: "idle", data: null });
  const [feedAttempt, setFeedAttempt] = useState(0);
  const onProfileLoaded = useCallback((profile, sequence) => {
    if (sequence < appliedDisplaySequence.current) return false;
    appliedDisplaySequence.current = sequence;
    setProfileDisplay({ id: profile.id, role: profile.role, name: profile.name, avatarUrl: profile.avatarUrl });
    return true;
  }, []);
  // A profile response contributes display fields only after the account endpoint verifies its scope.
  const displayAccount = account && profileDisplay?.id === account.id && profileDisplay.role === account.role
    ? { ...account, name: profileDisplay.name, avatarUrl: profileDisplay.avatarUrl } : account;

  useEffect(() => {
    if (!Number.isSafeInteger(historyIndex())) markHashEntry(currentHistoryIndex.current);
    function onHash() {
      const next = window.location.hash || "#top";
      if (hasChanges() && next !== currentHash.current) { setPendingNavigation(next); return; }
      const approved = approvedNewsHash.current === next;
      approvedNewsHash.current = null;
      if (!approved && next !== currentHash.current && newsGuard.current && !newsGuard.current()) {
        restoreHash();
        return;
      }
      acceptHash(next);
    }
    function onLink(event) {
      if ((!hasChanges() && !newsGuard.current) || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest?.("a[href]");
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (newsGuard.current && url.origin === location.origin && url.hash === "#main") {
        event.preventDefault();
        document.getElementById("main")?.focus();
        return;
      }
      if (url.origin !== location.origin || url.pathname !== location.pathname || url.search !== location.search
        || !url.hash || url.hash === "#main" || url.hash === currentHash.current || link.closest(".account-feedback")) return;
      event.preventDefault();
      handleNavigate(url.hash);
    }
    function onUnload(event) { if (hasChanges()) { event.preventDefault(); event.returnValue = ""; } }
    window.addEventListener("hashchange", onHash);
    document.addEventListener("click", onLink);
    window.addEventListener("beforeunload", onUnload);
    return () => { window.removeEventListener("hashchange", onHash); document.removeEventListener("click", onLink); window.removeEventListener("beforeunload", onUnload); };
  }, [acceptHash, handleNavigate, restoreHash, hasChanges]);

  useEffect(() => {
    let active = true;
    let retryTimer;
    const controller = new AbortController();
    const session = captureSession();
    const isCurrent = () => active && isCurrentSession(session);
    async function loadAccount() {
      const sequence = nextDisplaySequence();
      setIdentity(current => (current.status === "ready" ? current : { status: "loading", account: null }));
      try {
        const headers = { Accept: "application/json" };
        if (authorization) headers.Authorization = authorization;
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(headerRequestTimeoutMs)]);
        const response = await fetch("/api/v1/home/account", { headers, credentials, signal, cache: "no-store" });
        if (response.status === 401 || response.status === 403) {
          if (isCurrent()) {
            staffRecheckPending.current = false;
            verifiedProfileScope.current = null;
            setProfileDisplay(null);
            setIdentity({ status: "ready", account: null });
          }
          return;
        }
        if (!response.ok) throw new Error("Account unavailable");
        const account = await response.json();
        if (!isHomeAccount(account)) throw new Error("Invalid account response");
        if (isCurrent()) {
          staffRecheckPending.current = false;
          if (sequence >= appliedDisplaySequence.current) {
            appliedDisplaySequence.current = sequence;
            setProfileDisplay(null);
          }
          setIdentity({ status: "ready", account });
        }
      } catch {
        if (!isCurrent()) return;
        verifiedProfileScope.current = null;
        setIdentity({ status: "error", account: null });
        if (staffRecheckPending.current && staffRecheckRetries.current < maxStaffRecheckRetries) {
          const delay = staffRecheckRetryMs * 2 ** staffRecheckRetries.current++;
          retryTimer = window.setTimeout(() => {
            if (isCurrent()) setAccountAttempt(value => value + 1);
          }, delay);
        } else {
          staffRecheckPending.current = false;
        }
      }
    }
    void loadAccount();
    return () => { active = false; controller.abort(); window.clearTimeout(retryTimer); };
  }, [authorization, credentials, accountAttempt, captureSession, isCurrentSession, nextDisplaySequence]);

  useEffect(() => {
    if (!account || (account.role !== "STAFF" && account.role !== "ADMIN")) {
      setFeed({ status: feedPaused.current ? "error" : "idle", data: null });
      return undefined;
    }
    if (feedPaused.current) return undefined;
    let timer;
    const controller = new AbortController();
    const session = captureSession();
    const isCurrent = () => !controller.signal.aborted && isCurrentSession(session);
    async function refresh() {
      let accessDenied = false;
      try {
        const headers = { Accept: "application/json" };
        if (authorization) headers.Authorization = authorization;
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(headerRequestTimeoutMs)]);
        const response = await fetch("/api/v1/home/notifications", { headers, credentials, signal });
        accessDenied = response.status === 401 || response.status === 403;
        if (accessDenied && isCurrent()) {
          feedPaused.current = true;
          setFeed({ status: "error", data: null });
          if (response.status === 401 && session.token && authorization === `Bearer ${session.token}`) expireSession(session);
          else recheckIdentity();
          return;
        }
        if (!response.ok) throw new Error("Feed unavailable");
        const data = await response.json();
        if (data?.recipientId !== account.id || !Array.isArray(data.items)
          || data.items.length > 30 || !data.items.every(isNotice)) {
          throw new Error("Invalid recipient feed");
        }
        if (isCurrent()) setFeed({ status: "ready", data });
      } catch {
        if (isCurrent()) setFeed({ status: "error", data: null });
      } finally {
        if (isCurrent() && !accessDenied) timer = window.setTimeout(refresh, 5000);
      }
    }
    void refresh();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [authorization, credentials, account, feedAttempt, captureSession, expireSession, isCurrentSession, recheckIdentity]);

  const onAccountPage = hash.startsWith("#account");
  const onLoginPage = hash.startsWith("#login");
  const onRegisterPage = hash.startsWith("#register");
  const onForgotPasswordPage = hash.startsWith("#forgot-password");
  const onOtpPage = hash.startsWith("#verify-otp");
  const onResetPasswordPage = hash.startsWith("#reset-password");
  const onAdminPage = hash.startsWith("#admin");
  const onMenuAdminPage = hash === "#admin-menu" || hash.startsWith("#admin-menu/");
  const onTableAdminPage = hash === "#admin-tables" || hash.startsWith("#admin-tables/");
  const onStaffAdminPage = hash === "#admin-staff" || hash.startsWith("#admin-staff/");
  const onFeedbackAdminPage = hash === "#admin-feedback" || hash.startsWith("#admin-feedback/");
  const onStaffPage = hash.startsWith("#staff");
  const onNewsPage = /^#news(?:\/|$)/.test(hash);
  const onSalesPage = hash === "#sale" || hash.startsWith("#sale/") || hash === "#sale-income";
  const onCustomerPage = hash.startsWith("#customer");
  const onCustomerJoinPage = isCustomerJoinRoute(hash);
  const onGamesPage = hash.startsWith("#games");
  const onStatistics = hash === "#statistics";
  const onBillsPage = onStatistics || hash === "#bills" || hash.startsWith("#bills/") || ["#manage/bills", "#manage-bills"].includes(hash);

  const isAuthPage = onLoginPage || onRegisterPage || onForgotPasswordPage || onOtpPage || onResetPasswordPage;
  const isSpecialPage = onAccountPage || isAuthPage || onAdminPage || onStaffPage || onSalesPage || onCustomerPage || onCustomerJoinPage || onGamesPage || onNewsPage || onBillsPage;

  const isOverlaySubroute = hash === "#account/edit" ||
    /^#admin-tables\/(?:detail|edit|new)(?:\/|$)/.test(hash) ||
    /^#admin-staff\/detail\/[^/]+$/.test(hash) ||
    /^#bills\/[^/]+$/.test(hash) ||
    /^#admin-feedback\/[^/]+$/.test(hash) ||
    /^#customer\/item\/[^/]+$/.test(hash);
  const previousHashRef = useRef(hash);

  useEffect(() => {
    const prev = previousHashRef.current;
    previousHashRef.current = hash;
    if (!isSpecialPage && hash) {
      const frame = requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView());
      return () => cancelAnimationFrame(frame);
    }
    const prevWasOverlay = prev === "#account/edit" ||
      /^#admin-tables\/(?:detail|edit|new)(?:\/|$)/.test(prev) ||
      /^#admin-staff\/detail\/[^/]+$/.test(prev) ||
      /^#bills\/[^/]+$/.test(prev) ||
      /^#admin-feedback\/[^/]+$/.test(prev) ||
      /^#customer\/item\/[^/]+$/.test(prev);
    const sameParentOfOverlay =
      (isOverlaySubroute && hash.startsWith(`${prev}/`)) ||
      (prevWasOverlay && prev.startsWith(`${hash}/`));
    if (isSpecialPage && !sameParentOfOverlay) {
      window.scrollTo({ top: 0, behavior: "instant" });
      document.getElementById(onSalesPage ? "sale-main" : "main")?.focus({ preventScroll: true });
    }
  }, [hash, isSpecialPage, onSalesPage, isOverlaySubroute]);

  const navigationDialog = pendingNavigation && <LeaveProfileDialog busy={tableBusy} onCancel={() => {
      restoreHash();
      setPendingNavigation(null);
    }} onLeave={() => {
      const target = pendingNavigation;
      if (tableGuard.current.busy) return;
      dirty.current = false;
      tableGuard.current = { dirty: false, busy: false, mustReload: false };
      setPendingNavigation(null);
      if (target === logoutNavigation) { logout(); return; }
      if ((window.location.hash || "#top") !== target) window.location.hash = target;
      // Commit the screen before the next browser traversal can return to the form.
      acceptHash(target);
    }} />;

  function logout() {
    void auth.logout();
    if (!onNewsPage) window.location.hash = "#login";
  }
  const activeGuestSession = readCustomerSession();
  const tableMenuHref = activeGuestSession && !guestSessionClosedReason(activeGuestSession) ? "#customer" : undefined;
  const layout = {
    account: displayAccount, notifications: feed.data, links: { login: loginHref, news: "#news", menu: tableMenuHref }, notificationState: feed.status,
    readNotices, setReadNotices,
    onNavigate: handleNavigate,
    onRetryNotifications: () => { feedPaused.current = false; setFeed({ status: "loading", data: null }); setFeedAttempt(value => value + 1); },
    onLogout: () => {
      if (hasChanges()) { setPendingNavigation(logoutNavigation); return; }
      if (newsGuard.current && !newsGuard.current()) return;
      logout();
    },
  };
  const isAdmin = account?.role === "ADMIN";
  const canUseStaffTools = account?.role === "STAFF" || isAdmin;
  const expiryNotice = auth.token && canUseStaffTools
    ? <PasswordExpiryNotice status={auth.passwordStatus} hideAction={hash === "#account-password"} /> : null;

  const isStaffPortalHash =
    onStaffPage ||
    (onSalesPage && hash !== "#sale-income") ||
    (onBillsPage && !onStatistics) ||
    onNewsPage ||
    onAccountPage;
  const isAdminPortalHash =
    onAdminPage ||
    onMenuAdminPage ||
    onTableAdminPage ||
    onStaffAdminPage ||
    onFeedbackAdminPage ||
    onSalesPage ||
    onBillsPage ||
    onNewsPage ||
    onAccountPage;
  const staffOutsidePortal = Boolean(account && (
    (account.role === "ADMIN" && !isAdminPortalHash) ||
    (account.role === "STAFF" && !isStaffPortalHash)
  ));
  const portalHomeHash = account?.role === "ADMIN" ? "#admin" : "#staff";

  useLayoutEffect(() => {
    if (!staffOutsidePortal) return;
    window.history.replaceState(window.history.state, "", portalHomeHash);
    acceptHash(portalHomeHash);
  }, [staffOutsidePortal, portalHomeHash, acceptHash]);

  if (staffOutsidePortal) return null;

  if (onCustomerJoinPage) return <CustomerJoinPage key={hash} hash={hash} onBrowse={() => {
    window.history.replaceState(window.history.state, "", "#customer");
    acceptHash("#customer");
  }} />;
  const staffAdminAccount = isAdmin ? account : suspendedAccount?.role === "ADMIN" ? suspendedAccount : null;
  const newsStaffAccount = canUseStaffTools ? account : ["ADMIN", "STAFF"].includes(suspendedAccount?.role) ? suspendedAccount : null;

  let shellView = null;
  let shellRole = isAdmin ? "ADMIN" : "STAFF";
  let shellActiveHref = hash;

  if ((onMenuAdminPage || onTableAdminPage) && isAdmin && authorization && !(onTableAdminPage && tableForbidden)) {
    shellRole = "ADMIN";
    shellActiveHref = onTableAdminPage ? "#admin-tables" : "#admin-menu";
    shellView = onTableAdminPage
      ? <TableManagement key={authorization} authorization={authorization} route={hash} layout={layout} expiryNotice={expiryNotice}
          onForbidden={onTableForbidden} onGuardChange={onTableGuardChange} onNavigateHome={() => handleNavigate("#admin")} />
      : <MenuAdmin authorization={authorization} route={hash} layout={layout} expiryNotice={expiryNotice} onDirtyChange={onDirtyChange} />;
  } else if (onSalesPage && canUseStaffTools) {
    shellRole = isAdmin ? "ADMIN" : "STAFF";
    shellActiveHref = hash === "#sale-income" ? "#sale-income" : "#sale";
    shellView = <SalesWorkspace account={account} identityStatus={identityStatus}
      authorization={authorization} credentials={credentials} income={hash === "#sale-income"}
      retryIdentity={retryIdentity} layout={layout} expiryNotice={expiryNotice} />;
  } else if (onStaffAdminPage && staffAdminAccount && authorization) {
    shellRole = "ADMIN";
    shellActiveHref = "#admin-staff";
    shellView = (
      <StaffWorkspace
        key={staffAdminAccount.id}
        layout={layout}
        account={account}
        suspended={!account}
        verificationFailed={identityStatus === "error"}
        onRetryVerification={retryIdentity}
        recheckIdentity={recheckIdentity}
        getVerifiedAccount={getProfileScope}
        authorization={authorization}
        expiryNotice={expiryNotice}
        onDirtyChange={onDirtyChange}
      />
    );
  } else if (onBillsPage && (isAdmin || (!onStatistics && account?.role === "STAFF"))) {
    shellRole = isAdmin ? "ADMIN" : "STAFF";
    shellActiveHref = onStatistics ? "#statistics" : "#bills";
    shellView = <BillsWorkspace layout={layout} authorization={authorization} credentials={credentials} statistics={onStatistics}
      isAdmin={isAdmin} expiryNotice={expiryNotice} />;
  } else if (onAdminPage && isAdmin && !onTableAdminPage && !onMenuAdminPage && !onStaffAdminPage && !(onFeedbackAdminPage && feedbackForbidden)) {
    shellRole = "ADMIN";
    shellActiveHref = onFeedbackAdminPage ? "#admin-feedback" : "#admin";
    shellView = (
      <AdminDashboard
        onNavigate={handleNavigate}
        feedback={onFeedbackAdminPage}
        onFeedbackForbidden={onFeedbackForbidden}
        layout={layout}
        expiryNotice={expiryNotice}
      />
    );
  } else if (onStaffPage && canUseStaffTools) {
    shellRole = isAdmin ? "ADMIN" : "STAFF";
    shellActiveHref = isAdmin ? "#admin" : "#staff";
    shellView = <StaffDashboard onNavigate={handleNavigate} layout={layout} expiryNotice={expiryNotice} />;
  } else if (onNewsPage && newsStaffAccount) {
    const newsRole = newsStaffAccount.role;
    const isNewsSubroute = hash !== "#news";
    const newsCrumbs = newsRole === "ADMIN"
      ? [
          { label: "Quản trị", href: "#admin" },
          ...(isNewsSubroute ? [{ label: "Quản lý tin tức", href: "#news" }, { label: hash === "#news/new" ? "Viết tin mới" : hash.endsWith("/edit") ? "Chỉnh sửa tin" : "Chi tiết tin tức" }] : [{ label: "Quản lý tin tức" }]),
        ]
      : [
          { label: "Nhân viên", href: "#staff" },
          ...(isNewsSubroute ? [{ label: "Tin tức nội bộ", href: "#news" }, { label: "Chi tiết tin tức" }] : [{ label: "Tin tức nội bộ" }]),
        ];
    shellRole = newsRole;
    shellActiveHref = "#news";
    shellView = (
      <AdminShell
        role={newsRole}
        activeHref="#news"
        layout={layout}
        expiryNotice={expiryNotice}
        backHref={isNewsSubroute ? "#news" : (newsRole === "ADMIN" ? "#admin" : "#staff")}
        backLabel={isNewsSubroute ? "Quay lại danh sách tin tức" : (newsRole === "ADMIN" ? "Quay lại quản trị" : "Quay lại không gian nhân viên")}
        crumbs={newsCrumbs}
      >
        {identityStatus === "error" && <div className="identity-error" role="alert">Chưa tải được thông tin tài khoản.
          <button type="button" onClick={retryIdentity}>Thử lại</button></div>}
        <NewsPage authorization={authorization} account={account} identityStatus={identityStatus}
          suspendedAccount={suspendedAccount} getVerifiedAccount={getProfileScope}
          route={hash} revision={news.revision} connection={news.connection} setNavigationGuard={setNavigationGuard} inShell />
      </AdminShell>
    );
  } else if (onAccountPage && profileAccount && ["ADMIN", "STAFF"].includes(profileAccount.role)) {
    const accRole = profileAccount.role;
    const changingPass = hash === "#account-password";
    shellRole = accRole;
    shellActiveHref = "#account";
    shellView = (
      <AdminShell
        role={accRole}
        activeHref="#account"
        layout={layout}
        expiryNotice={expiryNotice}
        backHref={changingPass ? "#account" : (accRole === "ADMIN" ? "#admin" : "#staff")}
        backLabel={changingPass ? "Quay lại hồ sơ" : (accRole === "ADMIN" ? "Quay lại quản trị" : "Quay lại không gian nhân viên")}
        crumbs={changingPass
          ? [
              { label: accRole === "ADMIN" ? "Quản trị" : "Nhân viên", href: accRole === "ADMIN" ? "#admin" : "#staff" },
              { label: "Hồ sơ cá nhân", href: "#account" },
              { label: "Đổi mật khẩu" },
            ]
          : [
              { label: accRole === "ADMIN" ? "Quản trị" : "Nhân viên", href: accRole === "ADMIN" ? "#admin" : "#staff" },
              { label: "Thông tin cá nhân" },
            ]}
      >
        {identityStatus === "error" && <div className="identity-error" role="alert">Chưa tải được thông tin tài khoản.
          <button type="button" onClick={retryIdentity}>Thử lại</button></div>}
        <PersonnelAccountPage key={`${changingPass ? "password" : "profile"}:${profileScopeKey ?? ""}`} changingPassword={changingPass} editing={hash === "#account/edit"}
          access={canUseStaffTools ? "verified" : identityStatus}
          scopeKey={profileScopeKey}
          getProfileScope={getProfileScope} nextDisplaySequence={nextDisplaySequence}
          onProfileLoaded={onProfileLoaded} onDirtyChange={onDirtyChange} inShell />
      </AdminShell>
    );
  }

  if (shellView) {
    return (
      <>
        <AdminShellHost role={shellRole} activeHref={shellActiveHref} layout={layout} expiryNotice={expiryNotice}>
          {shellView}
        </AdminShellHost>
        {navigationDialog}
      </>
    );
  }

  if (onMenuAdminPage || onTableAdminPage) {
    const managementName = onMenuAdminPage ? "thực đơn" : "bàn";
    return <SiteLayout {...layout} showFooter={false}>
      <section className="account-page">
        <h1>Quản lý {managementName}</h1>
        {identityStatus === "loading" ? <p role="status">Đang xác minh tài khoản…</p>
          : identityStatus === "error" ? <><p role="alert">Chưa xác minh được tài khoản.</p><button type="button" className="hero-cta" onClick={retryIdentity}>Thử lại</button></>
          : onTableAdminPage && tableForbidden ? <><p role="alert">Quyền quản lý bàn đã bị từ chối. Dữ liệu cũ đã được ẩn.</p>
            <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", marginTop: "12px" }}>
              <button type="button" className="hero-cta" onClick={() => { setTableForbidden(false); retryVerification(); recheckIdentity(); }}>Xác minh lại quyền</button>
              <a className="account-secondary" href="#top">Về trang chủ</a>
            </div></>
          : <><p role="alert">Chỉ quản trị viên đã đăng nhập mới có thể quản lý {managementName}.</p>
            <a className="hero-cta" href={account ? (account.role === "STAFF" ? "#staff" : "#top") : loginHref}>{account ? (account.role === "STAFF" ? "Về không gian nhân viên" : "Về trang chủ") : "Đăng nhập"}</a></>}
      </section>
    </SiteLayout>;
  }
  if (onSalesPage) return <SalesWorkspace account={account} identityStatus={identityStatus}
    authorization={authorization} credentials={credentials} income={hash === "#sale-income"}
    retryIdentity={retryIdentity} layout={layout} expiryNotice={expiryNotice} />;
  return <SiteLayout {...layout} homepage={!isSpecialPage || onNewsPage || onCustomerPage || onGamesPage}
    currentPage={onCustomerPage ? "menu" : onGamesPage ? "games" : onAccountPage ? "account" : onLoginPage ? "login" : onNewsPage ? "news" : isSpecialPage ? null : hash === "#about" ? "about" : "home"}
    isAuthPage={isAuthPage} showHeader={!isAuthPage} showFooter={!isAuthPage && !onAccountPage}>
    {expiryNotice}
    {identityStatus === "error" && (authorization || !onCustomerPage) && <div className="identity-error" role="alert">Chưa tải được thông tin tài khoản.
      <button type="button" onClick={retryIdentity}>Thử lại</button></div>}
    {onCustomerPage ? (
      <CustomerApp embeddedInSite onNavigateHome={() => handleNavigate("#top")} />
    ) : onGamesPage ? (
      <GamesHubPage />
    ) : onNewsPage ? (
      <NewsPage authorization={authorization} account={account} identityStatus={identityStatus}
        suspendedAccount={suspendedAccount} getVerifiedAccount={getProfileScope}
        route={hash} revision={news.revision} connection={news.connection} setNavigationGuard={setNavigationGuard} />
    ) : onLoginPage ? (
      account ? (
        <section className="account-page">
          <h1>Bạn đã đăng nhập</h1>
          <p>Xin chào, <strong>{account.name}</strong> ({roles[account.role]}).</p>
          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", marginTop: "14px" }}>
            <a className="hero-cta" href={account.role === "ADMIN" ? "#admin" : account.role === "STAFF" ? "#staff" : "#top"}>
              {account.role === "ADMIN" ? "Vào khu vực quản trị" : account.role === "STAFF" ? "Vào không gian nhân viên" : "Về trang chủ"}
            </a>
            <a className="account-secondary" href="#account">Xem thông tin tài khoản</a>
          </div>
        </section>
      ) : (
        <LoginPage onNavigate={handleNavigate} returnHref={tableMenuHref} />
      )
    ) : onRegisterPage ? (
      <RegisterPage onNavigate={handleNavigate} />
    ) : onForgotPasswordPage ? (
      <ForgotPasswordPage onNavigate={handleNavigate} />
    ) : onOtpPage ? (
      <OtpPage onNavigate={handleNavigate} />
    ) : onResetPasswordPage ? (
      <ResetPasswordPage onNavigate={handleNavigate} />
    ) : onStaffAdminPage ? (
      <section className="account-page" aria-labelledby="staff-gate-title">
        <h1 id="staff-gate-title">Quản lý nhân viên</h1>
        {identityStatus === "loading" ? <p role="status">Đang xác minh tài khoản…</p>
          : identityStatus === "ready" && <p role="alert">Chỉ Quản trị viên mới có quyền quản lý nhân viên.</p>}
        <a className="hero-cta" href={account ? (account.role === "STAFF" ? "#staff" : "#top") : loginHref}>{account ? (account.role === "STAFF" ? "Về không gian nhân viên" : "Về trang chủ") : "Đăng nhập"}</a>
      </section>
    ) : onAdminPage ? (
      isAdmin && onFeedbackAdminPage && feedbackForbidden ? (
        <section className="account-page">
          <h1>Quản lý phản hồi</h1>
          <p role="alert">Bạn không có quyền xem phản hồi. Dữ liệu cũ đã được ẩn.</p>
          <button type="button" className="hero-cta" onClick={() => { retryVerification(); recheckIdentity(); setFeedbackForbidden(false); }}>
            Xác minh lại quyền
          </button>
        </section>
      ) : <DashboardGate status={identityStatus} account={account} loginHref={loginHref} area="khu vực quản trị" />
    ) : onStaffPage ? (
      <DashboardGate status={identityStatus} account={account} loginHref={loginHref} area="không gian nhân viên" />
    ) : onAccountPage ? (
      account?.role === "CUSTOMER" && hash !== "#account-password"
        ? <CustomerAccountPage status={identityStatus} account={displayAccount} onNavigate={handleNavigate} />
        : <PersonnelAccountPage key={`${hash === "#account-password" ? "password" : "profile"}:${profileScopeKey ?? ""}`} changingPassword={hash === "#account-password"} editing={hash === "#account/edit"}
          access={canUseStaffTools ? "verified" : identityStatus}
          scopeKey={profileScopeKey}
          getProfileScope={getProfileScope} nextDisplaySequence={nextDisplaySequence}
          onProfileLoaded={onProfileLoaded} onDirtyChange={onDirtyChange} />
    ) : onBillsPage ? (
      <section className="account-page">
        <h1>{onStatistics ? "Thống kê doanh thu" : "Khu vực quản lý hóa đơn"}</h1>
        {identityStatus === "loading" ? <p role="status">Đang tải thông tin tài khoản…</p>
          : identityStatus === "ready" && <p>{onStatistics ? "Chỉ Quản trị viên được xem thống kê." : "Khu vực dành cho nhân viên và Quản trị viên."}</p>}
        <a className="hero-cta" href={account ? (account.role === "STAFF" ? "#staff" : "#top") : loginHref}>{account ? (account.role === "STAFF" ? "Về không gian nhân viên" : "Về trang chủ") : "Đăng nhập"}</a>
      </section>
    ) : (
      <HomePage tableMenuHref={tableMenuHref} />
    )}
    {navigationDialog}
  </SiteLayout>;
}

function DashboardGate({ status, account, loginHref, area }) {
  return <section className="account-page">
    <h1>Quyền truy cập</h1>
    {status === "loading" ? <p role="status">Đang xác minh tài khoản…</p>
      : status === "ready" ? <>
        <p role="alert">Vui lòng dùng tài khoản có quyền truy cập {area}.</p>
        <a className="hero-cta" href={account ? (account.role === "STAFF" ? "#staff" : "#top") : loginHref}>
          {account ? (account.role === "STAFF" ? "Về không gian nhân viên" : "Về trang chủ") : "Đăng nhập"}
        </a>
      </> : null}
  </section>;
}

function CustomerAccountPage({ status, account, onNavigate }) {
  if (status === "loading") return <section className="account-page"><p role="status">Đang tải thông tin tài khoản…</p></section>;
  if (!account) return <section className="account-page"><h1>Thông tin tài khoản</h1><p>Bạn chưa đăng nhập hoặc phiên đã hết hạn.</p><a href="#top">Về trang chủ</a></section>;
  const birthday = account.birthday ? account.birthday.split("-").reverse().join("/") : null;
  const gender = { MALE: "Nam", FEMALE: "Nữ" }[account.gender];
  const salary = typeof account.salary === "string" && /^\d+$/.test(account.salary) ? money.format(BigInt(account.salary)) : null;
  const fields = [
    ["Tên đăng nhập", account.username], ["Họ và tên", account.name], ["Email", account.email],
    ["Địa chỉ", account.address], ["Điện thoại", account.phone], ["Vai trò", roles[account.role]],
    ["Ngày sinh", birthday], ["Giới tính", gender], ...(account.role !== "CUSTOMER" ? [["Lương", salary]] : []),
  ];
  return <section className="account-page customer-account-page" aria-labelledby="account-title">
    <header className="customer-account-summary">
      <p className="eyebrow">Tài khoản LECKER</p>
      <h1 id="account-title">Thông tin cá nhân</h1>
      <p className="account-greeting">Xin chào, {account.name}.</p>
    </header>
    <dl className="account-details">{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "Chưa cập nhật"}</dd></div>)}</dl>
    <button className="hero-cta" type="button" onClick={() => onNavigate("#top")}>Về trang chủ <span aria-hidden="true">→</span></button>
  </section>;
}
