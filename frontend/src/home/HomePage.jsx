import { useEffect, useState } from "react";
import { fetchMenuItems } from "../customer/customerApi.js";
import HomeStories from "./HomeStories.jsx";

const currency = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });
const quantity = new Intl.NumberFormat("vi-VN");

const FALLBACK_DISH_PHOTOS = [
  "/images/story-drinks.jpg",
  "/images/latte.jpg",
  "/images/iced-coffee.jpg",
  "/images/espresso.jpg",
];

const PILLARS = [
  {
    id: "beans",
    title: "100% Hạt tuyển chọn",
    desc: "Arabica Cầu Đất & Robusta rang mộc mẻ nhỏ mỗi tuần, giữ trọn hậu vị ngọt thanh.",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3c-4.4 0-8 4-8 9s3.6 9 8 9 8-4 8-9-3.6-9-8-9Z" />
        <path d="M12 3c-2 3.5-2 7 0 9s2 5.5 0 9" />
      </svg>
    ),
  },
  {
    id: "qr",
    title: "Đặt món QR tại bàn",
    desc: "Quét mã mở thực đơn tức thì trên điện thoại, theo dõi tiến độ pha chế trực tiếp.",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <path d="M14 14h3v3h-3zM20 14v3h-3M14 20h7" />
      </svg>
    ),
  },
  {
    id: "space",
    title: "Không gian ấm cúng",
    desc: "Ánh sáng vàng dịu, bàn gỗ thủ công và wifi ổn định cho làm việc lẫn gặp gỡ.",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 8h1a4 4 0 0 1 0 8h-1" />
        <path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8Z" />
        <line x1="6" y1="2" x2="6" y2="5" />
        <line x1="10" y1="2" x2="10" y2="5" />
        <line x1="14" y1="2" x2="14" y2="5" />
      </svg>
    ),
  },
  {
    id: "pastry",
    title: "Bánh ngọt mỗi sáng",
    desc: "Croissant bơ Pháp, Tiramisu và bánh lạnh ra lò hằng ngày kết hợp hoàn hảo cùng cà phê.",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2a7 7 0 0 1 7 7c0 3-2 5-3 6H8c-1-1-3-3-3-6a7 7 0 0 1 7-7Z" />
        <path d="M7 15h10l-1 5a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2l-1-5Z" />
      </svg>
    ),
  },
];

const QR_STEPS = [
  {
    step: "01",
    title: "Quét mã QR tại bàn",
    desc: "Dùng camera điện thoại quét mã QR đặt trên bàn để mở thực đơn riêng cho phiên bàn của bạn, không cần cài ứng dụng.",
  },
  {
    step: "02",
    title: "Chọn món & gửi quầy pha chế",
    desc: "Thêm đồ uống vào giỏ, gửi đơn trực tiếp tới quầy Barista và linh hoạt chỉnh sửa trong 3 phút đầu sau khi đặt.",
  },
  {
    step: "03",
    title: "Gọi phục vụ & thanh toán nhanh",
    desc: "Chạm một nút để gọi nhân viên hỗ trợ, yêu cầu thanh toán tiền mặt hoặc chuyển khoản và gửi đánh giá trải nghiệm.",
  },
];

const SPACE_GALLERY = [
  {
    id: "interior",
    image: "/images/cafe-interior.jpg",
    tag: "Không gian",
    title: "Góc ngồi ánh sáng tự nhiên",
    caption: "Khoảng lặng ấm áp cho những buổi sáng tập trung đọc sách hoặc làm việc.",
  },
  {
    id: "espresso",
    image: "/images/espresso.jpg",
    tag: "Thủ công",
    title: "Chiết xuất Espresso chuẩn vị",
    caption: "Kiểm soát tỉ mỉ từng giây chiết xuất để giữ lớp crema sánh mịn và hương thơm sâu.",
  },
  {
    id: "barista",
    image: "/images/story-barista.jpg",
    tag: "Barista",
    title: "Nghệ thuật Latte Art mỗi ngày",
    caption: "Đội ngũ pha chế tận tâm hoàn thiện từng tách đồ uống trước khi phục vụ tại bàn.",
  },
];

function validList(items, amount) {
  return Array.isArray(items) && items.length <= 5 && items.every((item) =>
    typeof item?.id === "string" && /^[1-9]\d{0,18}$/.test(item.id)
    && (item.id.length < 19 || item.id <= "9223372036854775807")
    && typeof item.name === "string" && item.name.trim()
    && typeof item[amount] === "string" && /^[1-9]\d{0,29}$/.test(item[amount]))
    && new Set(items.map((item) => item.id)).size === items.length;
}

function Rankings({ status, data, retry, menuHref }) {
  return <>
    {status === "error" && <div className="error-banner" role="alert">
      <span>Chưa tải được danh sách món.</span><button type="button" onClick={retry}>Thử lại</button>
    </div>}
    <div className="rankings" aria-busy={status === "loading"}>
      <section id="newest" aria-labelledby="newest-title">
        <div className="ranking-head">
          <h2 id="newest-title">5 món mới nhất</h2>
          <a className="ranking-more" href={menuHref}>Xem thực đơn →</a>
        </div>
        <RankingList status={status} items={data?.newest} empty="Chưa có món mới."
          value={(item) => <strong>{currency.format(BigInt(item.price))}</strong>} />
      </section>
      <section id="most-ordered" aria-labelledby="most-ordered-title">
        <div className="ranking-head">
          <h2 id="most-ordered-title">5 món được gọi nhiều</h2>
          <a className="ranking-more" href={menuHref}>Đặt ngay →</a>
        </div>
        <RankingList status={status} items={data?.mostOrdered} empty="Chưa có lượt gọi món."
          value={(item) => <strong>{quantity.format(BigInt(item.orderedQuantity))} món</strong>} />
      </section>
    </div>
  </>;
}

function RankingList({ status, items = [], empty, value }) {
  if (status === "loading") return <p className="ranking-panel ranking-message" role="status">Đang tải danh sách món…</p>;
  if (status === "error") return <p className="ranking-panel ranking-message">Dữ liệu hiện chưa khả dụng.</p>;
  if (!items.length) return <p className="ranking-panel ranking-message">{empty}</p>;
  return <ol className="ranking-panel ranking-list">
    {items.map((item, index) => <li key={item.id}>
      <span className={`rank-number${index === 0 ? " is-top" : ""}`} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
      <span className="rank-name">{item.name}</span>
      {value(item)}
    </li>)}
  </ol>;
}

function formatPriceSafe(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num)) return "";
  return currency.format(num);
}

export default function HomePage({ tableMenuHref } = {}) {
  const [result, setResult] = useState({ status: "loading", data: null });
  const [attempt, setAttempt] = useState(0);
  const [featuredItems, setFeaturedItems] = useState([]);
  const [brokenFeatured, setBrokenFeatured] = useState(() => new Set());

  const menuHref = tableMenuHref ?? "#customer";

  useEffect(() => {
    const controller = new AbortController();
    const timeout = AbortSignal.timeout(10000);
    const signal = AbortSignal.any([controller.signal, timeout]);
    async function load() {
      try {
        const response = await fetch("/api/v1/home/highlights", { signal });
        if (!response.ok) throw new Error("Highlights request failed");
        const data = await response.json();
        if (!validList(data?.newest, "price") || !validList(data?.mostOrdered, "orderedQuantity")) {
          throw new Error("Invalid highlights");
        }
        if (!controller.signal.aborted) setResult({ status: "ready", data });
      } catch {
        if (!controller.signal.aborted) setResult({ status: "error", data: null });
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    const controller = new AbortController();
    fetchMenuItems({ availableOnly: true, page: 0, size: 8, signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        const list = Array.isArray(data?.content) ? data.content : [];
        const withImg = list.filter((it) => Boolean(it.imageUrl));
        const picked = (withImg.length >= 4 ? withImg : list).slice(0, 4);
        setFeaturedItems(picked);
      })
      .catch(() => {
        // non-critical enhancement section
      });
    return () => controller.abort();
  }, []);

  return <div className="home">
    {/* 1. Hero Banner */}
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-art">
        <img src="/images/home-coffee-hero.jpg" alt="Không gian và cà phê thủ công LECKER" width="1942" height="809" fetchPriority="high" />
      </div>
      <div className="hero-copy">
        <p className="eyebrow">Bản sắc cà phê thủ công · Đà Nẵng</p>
        <h1 id="hero-title"><span>Hương vị nguyên bản</span> CÀ PHÊ LECKER</h1>
        <p className="hero-subtitle">Mỗi tách cà phê là một câu chuyện — rang mộc mẻ nhỏ, pha chế chuẩn vị và đặt món thông minh ngay tại bàn qua mã QR.</p>
        <div className="hero-actions">
          <a className="hero-cta" href={menuHref}>
            {tableMenuHref ? "Về thực đơn tại bàn" : "Khám phá thực đơn"} <span aria-hidden="true">→</span>
          </a>
          <a className="hero-cta-secondary" href="#news">Tin tức & ưu đãi</a>
        </div>
        <div className="hero-meta-strip" aria-label="Thông tin nhanh về quán">
          <span>08:00 – 22:00 hằng ngày</span>
          <span aria-hidden="true">·</span>
          <span>295 Nguyễn Tất Thành</span>
          <span aria-hidden="true">·</span>
          <span>Đặt món QR tại bàn</span>
        </div>
      </div>
    </section>

    {/* 2. Core Values Pillars */}
    <section className="home-pillars" aria-label="Điểm nổi bật tại LECKER">
      {PILLARS.map((pillar) => (
        <article key={pillar.id} className="home-pillar-card">
          <span className="home-pillar-icon" aria-hidden="true">{pillar.icon}</span>
          <div className="home-pillar-copy">
            <h3>{pillar.title}</h3>
            <p>{pillar.desc}</p>
          </div>
        </article>
      ))}
    </section>

    {/* 3. Stories Showcase */}
    <HomeStories />

    {/* 4. Featured Signature Menu */}
    {featuredItems.length > 0 && (
      <section className="home-featured" aria-labelledby="home-featured-title">
        <div className="home-section-head">
          <div>
            <span className="home-section-eyebrow">Gợi ý từ Barista</span>
            <h2 id="home-featured-title">Thực đơn đặc sắc hôm nay</h2>
          </div>
          <a className="home-section-link" href={menuHref}>
            Xem toàn bộ thực đơn <span aria-hidden="true">→</span>
          </a>
        </div>
        <div className="home-featured-grid">
          {featuredItems.map((item, idx) => {
            const imgSrc = item.imageUrl && !brokenFeatured.has(String(item.id))
              ? item.imageUrl
              : FALLBACK_DISH_PHOTOS[idx % FALLBACK_DISH_PHOTOS.length];
            return (
              <a key={item.id} href={menuHref} className="home-dish-card">
                <div className="home-dish-media">
                  <img
                    src={imgSrc}
                    alt={item.name}
                    loading="lazy"
                    onError={() => {
                      setBrokenFeatured((prev) => {
                        const next = new Set(prev);
                        next.add(String(item.id));
                        return next;
                      });
                    }}
                  />
                  <span className="home-dish-badge">{item.categoryName || "Đặc sắc"}</span>
                </div>
                <div className="home-dish-body">
                  <h3>{item.name}</h3>
                  <div className="home-dish-foot">
                    <strong>{formatPriceSafe(item.price)}</strong>
                    <span className="home-dish-go">Gọi món →</span>
                  </div>
                </div>
              </a>
            );
          })}
        </div>
      </section>
    )}

    {/* 5. DB-Driven Top 5 Rankings (SRS 6.3.2) */}
    <Rankings
      status={result.status}
      data={result.data}
      menuHref={menuHref}
      retry={() => {
        setResult({ status: "loading", data: null });
        setAttempt((value) => value + 1);
      }}
    />

    {/* 6. Smart QR Experience 3-Step Flow */}
    <section className="home-qr-section" aria-labelledby="home-qr-title">
      <div className="home-section-head">
        <div>
          <span className="home-section-eyebrow">Trải nghiệm thông minh</span>
          <h2 id="home-qr-title">Đặt món qua mã QR chỉ với 3 bước</h2>
        </div>
        <a className="home-section-link" href={menuHref}>
          Trải nghiệm ngay <span aria-hidden="true">→</span>
        </a>
      </div>
      <div className="home-qr-grid">
        {QR_STEPS.map((item) => (
          <article key={item.step} className="home-qr-card">
            <span className="home-qr-step">{item.step}</span>
            <h3>{item.title}</h3>
            <p>{item.desc}</p>
          </article>
        ))}
      </div>
    </section>

    {/* 7. Space & Moments Editorial Gallery */}
    <section className="home-gallery-section" aria-labelledby="home-gallery-title">
      <div className="home-section-head">
        <div>
          <span className="home-section-eyebrow">Góc nhỏ tại 295 Nguyễn Tất Thành</span>
          <h2 id="home-gallery-title">Không gian & khoảnh khắc LECKER</h2>
        </div>
        <a className="home-section-link" href="#news">
          Đọc bảng tin quán <span aria-hidden="true">→</span>
        </a>
      </div>
      <div className="home-gallery-grid">
        {SPACE_GALLERY.map((shot) => (
          <figure key={shot.id} className="home-gallery-card">
            <div className="home-gallery-media">
              <img src={shot.image} alt={shot.title} loading="lazy" />
              <span className="home-gallery-tag">{shot.tag}</span>
            </div>
            <figcaption className="home-gallery-copy">
              <h3>{shot.title}</h3>
              <p>{shot.caption}</p>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>

    {/* 8. Visit Us & Morning Promo Banner */}
    <section className="home-visit-banner" aria-labelledby="home-visit-title">
      <div className="home-visit-copy">
        <span className="home-section-eyebrow">Ưu đãi mỗi sáng · 08:00 – 11:00</span>
        <h2 id="home-visit-title">Giảm 15% Combo Cà phê thủ công & Bánh ngọt</h2>
        <p>
          Ghé LECKER tại 295 Nguyễn Tất Thành, Hải Châu, Đà Nẵng để bắt đầu ngày mới trọn vẹn cùng hương cà phê rang mộc và đặt món siêu tiện lợi tại bàn.
        </p>
      </div>
      <div className="home-visit-actions">
        <a className="hero-cta" href={menuHref}>
          Đặt món ngay <span aria-hidden="true">→</span>
        </a>
        <a className="hero-cta-secondary" href="#games">
          Chơi 5 game giải trí
        </a>
        <a className="hero-cta-secondary" href="#news">
          Xem tất cả ưu đãi
        </a>
      </div>
    </section>
  </div>;
}
