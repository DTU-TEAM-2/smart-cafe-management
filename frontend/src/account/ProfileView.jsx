import AccountAvatar from "../layout/AccountAvatar.jsx";
import { AdminIcon } from "../layout/AdminChrome.jsx";

const roles = { ADMIN: "Quản trị viên", STAFF: "Nhân viên phục vụ" };
const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });
const labels = { name: "Họ và tên", address: "Địa chỉ", phone: "Điện thoại" };

export function ProfileIdentity({ profile, changingPassword = false }) {
  const salary = typeof profile.salary === "string" && /^\d+$/.test(profile.salary) ? money.format(BigInt(profile.salary)) : null;
  const birthday = profile.birthday ? profile.birthday.split("-").reverse().join("/") : "Chưa cập nhật";
  const roleLabel = roles[profile.role] || profile.role || "Nhân sự";

  return (
    <aside className="personnel-identity" aria-label="Tài khoản hiện tại">
      <div className="personnel-identity-top">
        <span className="personnel-status-pill">
          <span className="personnel-status-dot" aria-hidden="true" />
          <span>Đang hoạt động</span>
        </span>
        <span className="personnel-role">{roleLabel}</span>
      </div>

      <div className="personnel-hero-profile">
        <div className="personnel-avatar-ring">
          <div className="personnel-avatar">
            <AccountAvatar name={profile.name} url={profile.avatarUrl} />
          </div>
          <span className="personnel-avatar-badge" aria-hidden="true" title="Tài khoản đã xác thực">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </span>
        </div>
        <h2>{profile.name}</h2>
        <p className="personnel-username">@{profile.username}</p>
      </div>

      <div className="personnel-quick-meta" aria-label="Tóm tắt thông tin">
        <div className="personnel-meta-row">
          <span className="personnel-meta-icon" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
            </svg>
          </span>
          <div className="personnel-meta-copy">
            <span>Điện thoại</span>
            <strong>{profile.phone || "Chưa cập nhật"}</strong>
          </div>
        </div>

        <div className="personnel-meta-row">
          <span className="personnel-meta-icon" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          </span>
          <div className="personnel-meta-copy">
            <span>Ngày sinh</span>
            <strong>{birthday}</strong>
          </div>
        </div>

        {salary ? (
          <div className="personnel-meta-row">
            <span className="personnel-meta-icon" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="6" width="20" height="12" rx="2" />
                <circle cx="12" cy="12" r="2.5" />
              </svg>
            </span>
            <div className="personnel-meta-copy">
              <span>Mức lương</span>
              <strong className="is-gold">{salary}</strong>
            </div>
          </div>
        ) : null}

        <div className="personnel-meta-row">
          <span className="personnel-meta-icon" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
          </span>
          <div className="personnel-meta-copy">
            <span>Địa chỉ</span>
            <strong>{profile.address || "Chưa cập nhật"}</strong>
          </div>
        </div>
      </div>

      <nav className="personnel-side-nav" aria-label="Điều hướng tài khoản">
        <a href="#account" className={`personnel-side-link${!changingPassword ? " is-active" : ""}`} aria-current={!changingPassword ? "page" : undefined}>
          <AdminIcon name="account" size={16} />
          <span>Hồ sơ cá nhân</span>
        </a>
        <a href="#account-password" className={`personnel-side-link${changingPassword ? " is-active" : ""}`} aria-current={changingPassword ? "page" : undefined}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="11" width="18" height="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          <span>Đổi mật khẩu</span>
        </a>
      </nav>
    </aside>
  );
}

export default function ProfileView({ profile, snapshot, draft, errors, saving, onChange }) {
  const salary = typeof profile.salary === "string" && /^\d+$/.test(profile.salary) ? money.format(BigInt(profile.salary)) : null;
  const fields = [
    ["username", "Tên đăng nhập", profile.username], ["name", labels.name, profile.name],
    ["address", labels.address, profile.address], ["phone", labels.phone, profile.phone],
    ["role", "Vai trò", roles[profile.role]], ["birthday", "Ngày sinh", profile.birthday?.split("-").reverse().join("/")],
    ["gender", "Giới tính", { MALE: "Nam", FEMALE: "Nữ", OTHER: "Khác" }[profile.gender]], ["salary", "Lương", salary],
  ];
  return <dl className="personnel-fields">{fields.map(([field, label, value]) => {
    const editing = snapshot && Object.hasOwn(labels, field);
    return <div key={field} className={field === "address" ? "personnel-address" : undefined}>
      <dt>{editing ? <><label htmlFor={`profile-${field}`}>{label}</label><span aria-hidden="true">*</span></> : label}
        {!Object.hasOwn(labels, field) && <span className="personnel-readonly">Chỉ đọc</span>}</dt>
      <dd>{editing ? <>
        <input id={`profile-${field}`} name={field} value={draft[field] ?? snapshot[field] ?? ""} required
          type={field === "phone" ? "tel" : "text"} autoComplete={{ name: "name", address: "street-address", phone: "tel" }[field]}
          readOnly={saving} onChange={event => onChange(field, event.target.value)}
          aria-invalid={Boolean(errors[field])} aria-describedby={errors[field] ? `profile-${field}-error` : undefined} />
        {errors[field] && <span className="account-field-error" id={`profile-${field}-error`}>{errors[field]}</span>}
      </> : <span className={value === null || value === undefined || value === "" ? "personnel-empty" : undefined}>{value || "Chưa cập nhật"}</span>}</dd>
    </div>;
  })}</dl>;
}
