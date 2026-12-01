export default function AuthSidebar({
  eyebrow = "LECKER COFFEE CAFE",
  title = "Một tách cà phê.\nMột ngày thật đẹp.",
  description = "Chào mừng bạn trở lại với LECKER.",
  imageSrc = "/images/cafe-interior.jpg",
}) {
  const lines = title.split("\n");

  return (
    <aside className="auth-sidebar login-story-side" aria-label="Thương hiệu LECKER Coffee Cafe">
      <div className="auth-sidebar-desktop-story login-story-bg" style={{ backgroundImage: `url('${imageSrc}')` }}>
        <div className="login-story-overlay" />
        <div className="login-story-content">
          <p className="login-story-eyebrow">— {eyebrow}</p>
          <h2 className="login-story-title">
            {lines.map((line, index) => (
              <span key={index} style={{ display: "block" }}>
                {line}
              </span>
            ))}
          </h2>
          <p className="login-story-desc">{description}</p>
        </div>
      </div>

      <div className="auth-sidebar-mobile-brand" aria-hidden="true">
        <div className="mobile-brand-top">
          <span className="mobile-brand-title">LECKER</span>
          <span className="mobile-brand-subtitle">COFFEE CAFE</span>
        </div>

        <span className="mobile-brand-crest" />

        <div className="mobile-brand-bottom">
          <span className="mobile-tagline-smart">SMART</span>
          <span className="mobile-tagline-cafe">CAFE</span>
        </div>
      </div>
    </aside>
  );
}
