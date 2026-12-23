import { useEffect, useId, useRef, useState } from "react";

const stories = [
  {
    id: "drinks",
    tag: "Đồ uống",
    readTime: "2 phút đọc",
    title: "Đồ uống nổi bật",
    description: "Từ cà phê đen đậm vị đến latte êm dịu, chọn ly hợp gu của bạn.",
    image: "/images/story-drinks.jpg",
    paragraphs: [
      "Có những buổi sáng chỉ cần một ly cà phê đen, với vị đắng rõ và dư vị đọng lại sau ngụm đầu tiên. Khi muốn một ly dịu hơn, bạc xỉu là cách để thưởng thức hương cà phê qua vị sữa ngọt nhẹ.",
      "Latte và cappuccino đều kết hợp espresso với sữa. Latte cho cảm giác mềm và dễ uống, còn lớp bọt dày hơn của cappuccino khiến mỗi ngụm có kết cấu khác. Cùng một nền espresso vẫn có thể cho hai trải nghiệm riêng.",
      "Nếu chưa biết bắt đầu từ đâu, hãy thử chọn giữa vị cà phê đậm và vị sữa dịu. Khi muốn đổi vị, bạn có thể quay lại thực đơn và thử một ly theo cách còn lại.",
    ],
  },
  {
    id: "space",
    tag: "Không gian",
    readTime: "2 phút đọc",
    title: "Không gian quán",
    description: "Một chỗ dừng để đọc vài trang sách hoặc ngồi lâu hơn với bạn bè.",
    image: "/images/story-space.jpg",
    paragraphs: [
      "Có hôm ghé quán chỉ để uống một ly rồi đi. Có hôm bạn mang theo một cuốn sách, mở trang đang đọc dở và chợt nhận ra đã ngồi lâu hơn dự định. LECKER muốn dành chỗ cho cả hai khoảnh khắc ấy.",
      "Cảm giác mà quán hướng đến là sự ấm áp và dễ chịu. Đó có thể là một buổi sáng ngồi một mình, vừa nhấp cà phê vừa sắp xếp công việc. Cũng có thể là buổi gặp cuối ngày, khi câu chuyện với bạn bè kéo dài đến lúc ly đã vơi.",
      "Nếu chỉ có ít phút, một ly cà phê cũng đủ cho một khoảng nghỉ. Khi có thêm thời gian, cứ chọn một chỗ ngồi và thưởng thức ly cà phê theo nhịp của mình.",
    ],
  },
  {
    id: "barista",
    tag: "Barista",
    readTime: "3 phút đọc",
    title: "Đội ngũ Barista",
    description: "Từ xay hạt đến rót sữa, mỗi bước ảnh hưởng thế nào đến vị cà phê?",
    image: "/images/story-barista.jpg",
    paragraphs: [
      "Trước khi một ly espresso đến tay bạn, người pha phải để ý đến độ mịn của bột và cách nước chảy qua cà phê. Nếu nước đi qua quá nhanh, ly có thể nhạt và chua gắt. Nếu chảy quá chậm, vị đắng có thể lấn át các hương vị khác.",
      "Với latte hay cappuccino, sữa cũng cần được đánh để có độ mịn phù hợp. Khi rót, người pha vừa kết hợp sữa với espresso, vừa giữ được lớp bọt trên mặt. Hình lá hay trái tim bạn nhìn thấy là phần cuối của quá trình đó.",
      "Nếu còn phân vân giữa các món, bạn có thể nói mình thích cà phê đậm hay nhẹ, nóng hay đá. Đó là những điều đơn giản để barista gợi ý một ly dễ hợp khẩu vị hơn.",
    ],
  },
  {
    id: "roast",
    tag: "Hạt rang mộc",
    readTime: "2 phút đọc",
    title: "Hành trình hạt Arabica Cầu Đất",
    description: "Những mẻ rang mộc thủ công mỗi tuần giữ trọn hương thơm tự nhiên.",
    image: "/images/espresso.jpg",
    paragraphs: [
      "Hạt Arabica tuyển chọn từ cao nguyên Cầu Đất được sơ chế rửa sạch và phơi giàn để giữ vị chua thanh nhẹ cùng hương hoa trái tự nhiên.",
      "Mỗi mẻ rang tại LECKER đều được theo dõi sát nhiệt độ và thời gian phát triển hương, tuyệt đối không tẩm ướp hương liệu hay bơ phụ gia, mang lại lớp crema vàng óng và hậu vị ngọt sạch.",
      "Nhờ rang mới hàng tuần theo lô nhỏ, từng ly Americano hay Espresso khi phục vụ tại bàn luôn giữ được độ tươi và mùi thơm nồng ấm đặc trưng.",
    ],
  },
  {
    id: "coldbrew",
    tag: "Cold Brew",
    readTime: "2 phút đọc",
    title: "Cold Brew ủ lạnh 18 giờ",
    description: "Chiết xuất chậm bằng nước lạnh cho vị ngọt hậu dịu nhẹ và không gắt.",
    image: "/images/iced-coffee.jpg",
    paragraphs: [
      "Khác với cà phê pha nóng truyền thống, Cold Brew được ủ hoàn toàn trong nước lạnh suốt 18 giờ để tách chiết trọn vẹn hương thơm mà giảm tới 60% độ đắng gắt.",
      "Kết hợp cùng cam vàng tươi, một nhánh sả đập dập hoặc lớp kem sữa muối béo nhẹ, ly Cold Brew trở thành lựa chọn giải nhiệt tinh tế cho những buổi chiều làm việc.",
      "Bạn có thể thưởng thức nguyên bản để cảm nhận hương sô-cô-la nhẹ, hoặc chọn phiên bản Cold Brew Cam Sả ngay trên thực đơn hôm nay.",
    ],
  },
  {
    id: "smart-qr",
    tag: "Trải nghiệm QR",
    readTime: "2 phút đọc",
    title: "Đặt món thông minh qua mã QR",
    description: "Quét mã ngay tại bàn, theo dõi tiến độ pha chế & gọi phục vụ tức thì.",
    image: "/images/cafe-interior.jpg",
    paragraphs: [
      "Chỉ cần mở camera điện thoại và quét mã QR đặt tại mỗi bàn LECKER, thực đơn trực quan kèm hình ảnh và giá bán sẽ hiện ra ngay mà không cần cài ứng dụng.",
      "Đơn món được chuyển trực tiếp tới quầy bar theo thời gian thực. Bạn còn có 5 phút linh hoạt để chỉnh sửa số lượng hoặc hủy món, và có thể bấm gọi nhân viên hoặc yêu cầu thanh toán ngay trên màn hình.",
      "Công nghệ giúp tiết kiệm thời gian chờ đợi để bạn tận hưởng trọn vẹn từng phút trò chuyện và hương vị cà phê bên bạn bè.",
    ],
  },
];

const PAGE_SIZE = 3;

function isBackdropEvent({ target, currentTarget, clientX, clientY }) {
  if (target !== currentTarget) return false;
  const { left, right, top, bottom } = currentTarget.getBoundingClientRect();
  return clientX < left || clientX >= right || clientY < top || clientY >= bottom;
}

export default function HomeStories() {
  const titleId = useId();
  const [page, setPage] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [activeIndex, setActiveIndex] = useState(null);
  const dialogRef = useRef(null);
  const pressedBackdrop = useRef(false);
  const lastTriggerRef = useRef(null);

  const totalPages = Math.ceil(stories.length / PAGE_SIZE);
  const visibleStories = showAll
    ? stories
    : stories.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const activeStory = activeIndex !== null ? stories[activeIndex] : null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (activeIndex !== null && !dialog.open) {
      dialog.showModal();
    } else if (activeIndex === null && dialog.open) {
      dialog.close();
    }
  }, [activeIndex]);

  function openStory(index, buttonEl) {
    lastTriggerRef.current = buttonEl;
    setActiveIndex(index);
  }

  function closeStory() {
    setActiveIndex(null);
    lastTriggerRef.current?.focus({ preventScroll: true });
  }

  function stepStory(delta) {
    setActiveIndex((cur) => {
      if (cur === null) return 0;
      return (cur + delta + stories.length) % stories.length;
    });
  }

  return (
    <section id="about" className="specials" aria-labelledby="specials-title">
      <div className="specials-head">
        <div>
          <h2 id="specials-title">Câu chuyện LECKER</h2>
          <p className="specials-subtitle">
            Khám phá những câu chuyện về hạt cà phê rang mộc, không gian và trải nghiệm tại quán.
          </p>
        </div>

        <div className="specials-controls">
          {!showAll && (
            <div className="specials-pager" role="group" aria-label="Chuyển trang câu chuyện">
              <button
                type="button"
                className="specials-nav-btn"
                onClick={() => setPage((p) => (p - 1 + totalPages) % totalPages)}
                aria-label="Xem các câu chuyện trước"
                title="Câu chuyện trước"
              >
                ‹
              </button>
              <span className="specials-page-indicator" aria-live="polite">
                {page + 1} / {totalPages}
              </span>
              <button
                type="button"
                className="specials-nav-btn"
                onClick={() => setPage((p) => (p + 1) % totalPages)}
                aria-label="Xem các câu chuyện khác"
                title="Câu chuyện tiếp theo"
              >
                ›
              </button>
            </div>
          )}

          <button
            type="button"
            className="specials-all-btn"
            onClick={() => setShowAll((prev) => !prev)}
            aria-expanded={showAll}
          >
            {showAll ? "Thu gọn" : `Xem tất cả (${stories.length})`}
          </button>

          <a className="specials-news-link" href="#news">
            Bảng tin <span aria-hidden="true">→</span>
          </a>
        </div>
      </div>

      <div className="special-grid">
        {visibleStories.map((story) => {
          const fullIdx = stories.findIndex((item) => item.id === story.id);
          return (
            <article key={story.id} className="special">
              <div className="special-media">
                <img className="special-tile" src={story.image} alt="" width="116" height="117" loading="lazy" />
              </div>
              <div className="special-copy">
                <span className="special-tag">{story.tag}</span>
                <h3>{story.title}</h3>
                <p>{story.description}</p>
                <button
                  className="special-read"
                  type="button"
                  aria-haspopup="dialog"
                  aria-label={`Đọc câu chuyện ${story.title}`}
                  onClick={(event) => openStory(fullIdx, event.currentTarget)}
                >
                  Đọc câu chuyện <span aria-hidden="true">→</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <dialog
        ref={dialogRef}
        className="special-dialog"
        aria-labelledby={titleId}
        onPointerDown={(event) => {
          pressedBackdrop.current = isBackdropEvent(event);
        }}
        onPointerCancel={() => {
          pressedBackdrop.current = false;
        }}
        onClick={(event) => {
          if (pressedBackdrop.current && isBackdropEvent(event)) closeStory();
          pressedBackdrop.current = false;
        }}
        onCancel={(event) => {
          event.preventDefault();
          closeStory();
        }}
      >
        {activeStory && (
          <>
            <header className="special-dialog-header">
              <div>
                <span className="special-dialog-kicker">
                  {activeStory.tag} · {activeStory.readTime} · Câu chuyện {activeIndex + 1}/{stories.length}
                </span>
                <h2 id={titleId}>{activeStory.title}</h2>
              </div>
              <button
                className="special-close"
                type="button"
                aria-label="Đóng câu chuyện"
                onClick={closeStory}
              >
                ×
              </button>
            </header>
            <div className="special-dialog-body" tabIndex={0} role="region" aria-label="Nội dung câu chuyện">
              <img className="special-dialog-photo" src={activeStory.image} alt="" loading="lazy" />
              <p className="special-dialog-lead">{activeStory.description}</p>
              {activeStory.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
            <footer className="special-dialog-footer">
              <button type="button" className="special-dialog-nav" onClick={() => stepStory(-1)}>
                ← Câu chuyện trước
              </button>
              <a className="special-dialog-news" href="#news" onClick={closeStory}>
                Xem bảng tin LECKER
              </a>
              <button type="button" className="special-dialog-nav is-next" onClick={() => stepStory(1)}>
                Câu chuyện tiếp theo →
              </button>
            </footer>
          </>
        )}
      </dialog>
    </section>
  );
}
