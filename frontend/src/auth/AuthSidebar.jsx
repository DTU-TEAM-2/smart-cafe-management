export default function AuthSidebar({
  title = "Một tách cà phê.\nMột ngày thật đẹp.",
  description = "Chào mừng bạn trở lại với LECKER.",
  imageSrc = "/images/cafe-interior.jpg",
  backHref = "#top",
  backLabel = "Về trang chủ",
  onBack,
}) {
  const lines = title.split("\n");

  function handleBackClick(event) {
    if (onBack) {
      event.preventDefault();
      onBack();
    }
  }

  return (
    <aside className="auth-sidebar login-story-side" aria-label="Thương hiệu LECKER Coffee Cafe">
      <div className="auth-sidebar-desktop-story login-story-bg" style={{ backgroundImage: `url('${imageSrc}')` }}>
        <div className="login-story-overlay" />

        <div className="auth-story-top">
          <a
            href="#top"
            className="auth-story-brand"
            onClick={(event) => {
              if (onBack && backHref === "#top") {
                event.preventDefault();
                onBack();
              }
            }}
          >
            <strong>LECKER</strong>
            <span>COFFEE CAFE</span>
          </a>

          {backHref && (
            <a href={backHref} className="auth-story-back" onClick={handleBackClick}>
              ← {backLabel}
            </a>
          )}
        </div>

        <div className="login-story-content">
          <span className="auth-story-rule" aria-hidden="true" />
          <h2 className="login-story-title">
            {lines.map((line, index) => (
              <span key={index} style={{ display: "block" }}>
                {line}
              </span>
            ))}
          </h2>
          <p className="login-story-desc">{description}</p>
          <div className="auth-story-meta" aria-hidden="true">
            <span>08:00 – 22:00</span>
            <span>·</span>
            <span>295 Nguyễn Tất Thành</span>
            <span>·</span>
            <span>Đặt món QR</span>
          </div>
        </div>
      </div>

      <div className="auth-sidebar-mobile-brand">
        <div className="mobile-brand-top">
          <span className="mobile-brand-title">LECKER</span>
          <span className="mobile-brand-subtitle">COFFEE CAFE</span>
        </div>

        {backHref && (
          <a href={backHref} className="auth-mobile-home-link" onClick={handleBackClick}>
            ← {backLabel}
          </a>
        )}
      </div>
    </aside>
  );
}
