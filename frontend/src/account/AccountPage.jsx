import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAuth } from "../auth/AuthContext.jsx";
import useAccountProfile from "./useAccountProfile.js";
import ProfileView, { ProfileIdentity } from "./ProfileView.jsx";
import ChangePasswordForm from "./ChangePasswordForm.jsx";
import { AccountIssue, ErrorSummary } from "./AccountFeedback.jsx";
import { NavArrows } from "../layout/AdminChrome.jsx";
import { navigateHash, useHashRoute } from "../utils/hashNavigation.js";
import "./account.css";

export default function AccountPage({ changingPassword, access, scopeKey, getProfileScope, nextDisplaySequence, onProfileLoaded, onDirtyChange, inShell = false }) {
  const auth = useAuth();
  const hash = useHashRoute();
  const routeEditing = !changingPassword && hash === "#account/edit";
  const account = useAccountProfile({ scopeKey, verified: access === "verified", getProfileScope, nextDisplaySequence, onProfileLoaded });
  const [success, setSuccess] = useState("");
  const editButton = useRef(null);
  const changeButton = useRef(null);
  const wasEditing = useRef(false);
  const profile = account.profile;
  useEffect(() => {
    if (changingPassword || !profile || access !== "verified") return;
    if (routeEditing && window.location.hash === "#account/edit" && !account.snapshot && profile.canUpdateProfile && !account.blockedWrite) {
      account.startEdit();
    } else if (!routeEditing && account.snapshot) {
      account.cancelEdit();
    }
  }, [access, changingPassword, profile, routeEditing, account.snapshot, account.blockedWrite, account.startEdit, account.cancelEdit]);
  useEffect(() => {
    if (account.snapshot && !wasEditing.current) document.getElementById("profile-name")?.focus();
    if (!account.snapshot && wasEditing.current) editButton.current?.focus();
    wasEditing.current = Boolean(account.snapshot);
  }, [account.snapshot]);
  useLayoutEffect(() => {
    if (!changingPassword || !profile) onDirtyChange(account.navigationBlocked);
  }, [account.navigationBlocked, changingPassword, onDirtyChange, profile]);
  useLayoutEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  function returnToProfile() {
    onDirtyChange(false);
    window.location.hash = "#account";
    requestAnimationFrame(() => changeButton.current?.focus());
  }

  function afterPasswordChange(replacement) {
    if (auth.isCurrentSession(replacement) && window.location.hash === "#account-password") returnToProfile();
  }

  async function save(event) {
    event.preventDefault();
    const session = auth.captureSession();
    const result = await account.save();
    const currentScope = getProfileScope();
    if (result.ok && auth.isCurrentSession(session) && currentScope && `${currentScope.id}:${currentScope.role}` === scopeKey) {
      onDirtyChange(false);
      navigateHash("#account");
      setSuccess(result.unchanged ? "Không có thay đổi." : "Thông tin cá nhân đã được cập nhật thành công.");
    }
  }

  if (access !== "verified") {
    return <section className="personnel-page">
      <h1>{changingPassword ? "Đổi mật khẩu" : "Thông tin cá nhân"}</h1>
      {access === "loading" && <p role="status">Đang xác minh tài khoản…</p>}
      {access === "ready" && <p>Vui lòng đăng nhập bằng tài khoản nhân viên hoặc quản trị viên.</p>}
      {changingPassword && access === "ready" && <p>
        Nếu vừa gửi yêu cầu đổi mật khẩu, hãy đăng nhập bằng mật khẩu mới. Bạn có thể dùng chức năng khôi phục nếu cần. <a href="#login">Đăng nhập</a>
      </p>}
    </section>;
  }

  const parentHref = changingPassword ? "#account" : profile?.role === "ADMIN" ? "#admin" : profile?.role === "STAFF" ? "#staff" : "#top";
  const parentLabel = changingPassword ? "Quay lại hồ sơ" : profile?.role === "ADMIN" ? "Quay lại bảng điều khiển" : profile?.role === "STAFF" ? "Quay lại bảng phục vụ" : "Quay về trang chủ";

  return <section className={`personnel-page${inShell ? " personnel-in-shell" : ""}`} aria-labelledby="personnel-title">
    {!inShell && <NavArrows
      backHref={parentHref}
      backLabel={parentLabel}
      crumbs={
        changingPassword
          ? [
              ...(profile?.role === "ADMIN" ? [{ label: "Quản trị", href: "#admin" }] : profile?.role === "STAFF" ? [{ label: "Nhân viên", href: "#staff" }] : []),
              { label: "Hồ sơ cá nhân", href: "#account" },
              { label: "Đổi mật khẩu" },
            ]
          : [
              ...(profile?.role === "ADMIN" ? [{ label: "Quản trị", href: "#admin" }] : profile?.role === "STAFF" ? [{ label: "Nhân viên", href: "#staff" }] : [{ label: "Trang chủ", href: "#top" }]),
              { label: "Thông tin cá nhân" },
            ]
      }
    />}
    <div className="personnel-heading">
      <h1 id="personnel-title">{changingPassword ? "Đổi mật khẩu" : "Thông tin cá nhân"}</h1>
    </div>
    {(success || auth.accountNotice) && <div className="account-feedback account-feedback-success" role="status">
      <span className="personnel-check" aria-hidden="true">✓</span><span>{success || auth.accountNotice}</span>
      <button aria-label="Đóng thông báo thành công" type="button" onClick={() => { setSuccess(""); auth.clearAccountNotice(); }}>×</button></div>}
    {!profile ? <div className="personnel-state" aria-busy={account.status === "loading"}>
      {account.status === "loading" || account.status === "idle" ? <><div className="personnel-skeleton" aria-hidden="true" /><p role="status">Đang tải hồ sơ cá nhân…</p></>
        : account.status === "anonymous" ? <><h2>Vui lòng đăng nhập</h2><p>Phiên đăng nhập chưa có hoặc đã hết hiệu lực.</p><a className="hero-cta" href="#login">Đăng nhập</a></>
          : account.status === "forbidden" ? <><h2>Không có quyền truy cập</h2><p>Hồ sơ nhân sự dành cho quản trị viên và nhân viên.</p><a className="hero-cta" href="#top">Về trang chủ</a></>
            : <><h2>Chưa tải được hồ sơ</h2><AccountIssue issue={account.issue} /><button className="hero-cta" onClick={account.retry}>Thử lại</button></>}
    </div> : <div className="personnel-grid">
      <ProfileIdentity profile={profile} changingPassword={changingPassword} />
      <section className="personnel-card" aria-labelledby="profile-section-title">
        <div className="personnel-card-heading">
          <span className="personnel-card-eyebrow">{changingPassword ? "Bảo mật tài khoản" : "Hồ sơ nhân sự LECKER"}</span>
          <h2 id="profile-section-title">{changingPassword ? "Thiết lập mật khẩu mới" : account.snapshot ? "Cập nhật thông tin" : "Thông tin tài khoản"}</h2>
          <p>{changingPassword ? "Thay đổi mật khẩu định kỳ để bảo vệ tài khoản vận hành của bạn." : account.snapshot ? "Bạn có thể chỉnh sửa họ tên, địa chỉ và số điện thoại bên dưới." : "Xem thông tin hồ sơ hiện tại và cập nhật khi có thay đổi."}</p>
        </div>
        {changingPassword ? <ChangePasswordForm account={account} onCancel={() => { account.clearErrors(); returnToProfile(); }} onSuccess={afterPasswordChange} onDirtyChange={onDirtyChange} />
          : <form noValidate onSubmit={save} aria-busy={account.saving}>
            <AccountIssue issue={account.issue} /><ErrorSummary errors={account.errors} prefix="profile" />
            <ProfileView profile={profile} snapshot={account.snapshot} draft={account.draft} errors={account.errors}
              saving={account.saving || account.blockedWrite} onChange={account.updateField} />
            <div className="personnel-form-actions">
              {account.blockedWrite ? account.reloaded
                ? <button className="hero-cta" type="button" onClick={() => { onDirtyChange(false); account.cancelEdit(); navigateHash("#account"); }}>Bỏ bản nháp và dùng hồ sơ mới</button>
                : <button className="hero-cta" type="button" onClick={account.retry}>Tải lại hồ sơ</button>
                : account.snapshot ? <><button className="account-secondary" type="button" disabled={account.saving} onClick={() => { onDirtyChange(false); account.cancelEdit(); navigateHash("#account"); }}>Hủy thay đổi</button>
                  <button key="save-profile" className="hero-cta" type="submit" disabled={account.saving}>{account.saving ? "Đang lưu…" : "Lưu thay đổi"}</button></>
                : <><a ref={changeButton} href="#account-password" className="account-secondary">Đổi mật khẩu</a>
                  {profile.canUpdateProfile && <button key="start-profile-edit" ref={editButton} className="hero-cta" type="button" onClick={event => { event.preventDefault(); setSuccess(""); auth.clearAccountNotice(); account.startEdit(); navigateHash("#account/edit"); }}>Cập nhật thông tin <span aria-hidden="true">↗</span></button>}</>}
            </div>
          </form>}
      </section>
    </div>}
  </section>;
}
