import { useCallback, useMemo, useState } from "react";
import { navigateHash, useHashRoute } from "../utils/hashNavigation.js";
import PikachuCafeGame from "./PikachuCafeGame.jsx";
import Brew2048Game from "./Brew2048Game.jsx";
import CafeMemoryGame from "./CafeMemoryGame.jsx";
import EspressoSnakeGame from "./EspressoSnakeGame.jsx";
import MathCafeSprintGame from "./MathCafeSprintGame.jsx";
import "./games.css";

const STORAGE_KEY = "lecker_games_best_scores_v1";

function readBestScores() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

const GAMES = [
  {
    id: "pikachu",
    title: "Pikachu Nối Cà Phê",
    tag: "Kinh điển · Nối cặp",
    meta: "Đường nối ≤ 2 góc · Gợi ý & Đảo bàn",
    emblem: "⚡",
    accent: "linear-gradient(90deg, #fde047, #f97316)",
    emblemBg: "linear-gradient(145deg, rgba(253, 224, 71, 0.34), rgba(249, 115, 22, 0.24))",
    glow: "rgba(251, 191, 36, 0.28)",
    desc: "Nối hai ô đồ uống & bánh ngọt giống nhau trong tối đa 2 lần rẽ góc. Tạo chuỗi combo cực cuốn trong lúc chờ pha chế!",
    Component: PikachuCafeGame,
  },
  {
    id: "brew2048",
    title: "2048 Pha Chế",
    tag: "Trí tuệ · Vuốt & Phím",
    meta: "Tiến hóa từ Hạt xanh → LECKER 2048",
    emblem: "☕",
    accent: "linear-gradient(90deg, #fb923c, #ef4444)",
    emblemBg: "linear-gradient(145deg, rgba(251, 146, 60, 0.34), rgba(234, 88, 12, 0.24))",
    glow: "rgba(251, 146, 60, 0.28)",
    desc: "Gộp các ô cà phê cùng cấp từ Hạt xanh, Espresso, Latte đến đỉnh cao 2048 LECKER GOLD. Hỗ trợ vuốt cảm ứng & hoàn tác.",
    Component: Brew2048Game,
  },
  {
    id: "memory",
    title: "Lật Thẻ Ký Ức",
    tag: "Thư giãn · Lật thẻ 3D",
    meta: "Chế độ 4×4 & 4×5 · Đánh giá 3 sao",
    emblem: "🃏",
    accent: "linear-gradient(90deg, #34d399, #10b981)",
    emblemBg: "linear-gradient(145deg, rgba(52, 211, 153, 0.34), rgba(5, 150, 105, 0.24))",
    glow: "rgba(52, 211, 153, 0.26)",
    desc: "Ghi nhớ vị trí các món đặc sản LECKER qua từng lượt lật thẻ 3D mượt mà, giữ chuỗi đúng liên tiếp để nhân điểm.",
    Component: CafeMemoryGame,
  },
  {
    id: "snake",
    title: "Rắn Săn Hạt Cà Phê",
    tag: "Arcade · 60fps Canvas",
    meta: "Hạt cà phê +10đ · Dâu ruby +30đ",
    emblem: "🐍",
    accent: "linear-gradient(90deg, #c084fc, #f43f5e)",
    emblemBg: "linear-gradient(145deg, rgba(192, 132, 252, 0.34), rgba(244, 63, 94, 0.24))",
    glow: "rgba(192, 132, 252, 0.28)",
    desc: "Điều khiển chú rắn vàng thu thập hạt cà phê rang mộc và tăng tốc qua từng cấp độ. Hỗ trợ cả bàn phím, vuốt và D-pad.",
    Component: EspressoSnakeGame,
  },
  {
    id: "math",
    title: "Tính Nhanh Thần Tốc",
    tag: "Phản xạ · 60 giây",
    meta: "Nhân điểm ×5 · Thưởng +3s mỗi chuỗi 5",
    emblem: "🧮",
    accent: "linear-gradient(90deg, #38bdf8, #818cf8)",
    emblemBg: "linear-gradient(145deg, rgba(56, 189, 248, 0.34), rgba(99, 102, 241, 0.24))",
    glow: "rgba(56, 189, 248, 0.28)",
    desc: "Thử thách tính nhẩm & tính nhanh hóa đơn quán cà phê trong 60 giây. Cực hợp rèn phản xạ trí não cùng bạn bè tại bàn!",
    Component: MathCafeSprintGame,
  },
];

export default function GamesHubPage({ embedded = false }) {
  const hash = useHashRoute();
  const prefix = embedded ? "#customer/games" : "#games";
  const activeId = useMemo(() => {
    const pattern = embedded
      ? /^#customer\/games\/([^/?#]+)$/
      : /^#games\/([^/?#]+)$/;
    const match = pattern.exec(hash || "");
    if (!match) return null;
    const candidate = decodeURIComponent(match[1]);
    return GAMES.some((g) => g.id === candidate) ? candidate : null;
  }, [hash, embedded]);
  const setActiveId = useCallback((nextId) => {
    if (!nextId) {
      navigateHash(prefix);
    } else {
      navigateHash(`${prefix}/${encodeURIComponent(nextId)}`);
    }
  }, [prefix]);
  const [bestScores, setBestScores] = useState(readBestScores);

  const activeGame = useMemo(() => GAMES.find((g) => g.id === activeId) || null, [activeId]);

  const updateBest = useCallback((gameId, nextScore) => {
    setBestScores((prev) => {
      if ((prev[gameId] || 0) >= nextScore) return prev;
      const updated = { ...prev, [gameId]: nextScore };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // ignore storage errors
      }
      return updated;
    });
  }, []);

  const totalBest = useMemo(
    () => Object.values(bestScores).reduce((sum, val) => sum + (Number(val) || 0), 0),
    [bestScores],
  );

  const playedCount = useMemo(
    () => GAMES.filter((g) => (bestScores[g.id] || 0) > 0).length,
    [bestScores],
  );

  return (
    <section className={`lecker-games-page${embedded ? " is-embedded" : ""}`} aria-labelledby="games-hub-title">
      {!activeGame ? (
        <>
          <header className="games-hero">
            <div>
              <span className="games-hero-eyebrow">Góc Giải Trí Tại Bàn · LECKER</span>
              <h1 id="games-hub-title">Chơi Game Thư Giãn Trong Lúc Chờ Món</h1>
              <p>
                5 mini-game chọn lọc thiết kế riêng cho trải nghiệm quán cà phê thông minh — chơi mượt ngay trên Laptop, Tablet và Điện thoại mà không cần cài thêm ứng dụng.
              </p>
            </div>
            <div className="games-hero-stats">
              <div className="games-stat-box">
                <span>Trò chơi</span>
                <strong>5 game</strong>
              </div>
              <div className="games-stat-box">
                <span>Đã chinh phục</span>
                <strong>{playedCount}/5</strong>
              </div>
              <div className="games-stat-box">
                <span>Tổng kỷ lục</span>
                <strong>{totalBest}</strong>
              </div>
            </div>
          </header>

          <div className="games-grid">
            {GAMES.map((game) => {
              const best = bestScores[game.id] || 0;
              return (
                <button
                  key={game.id}
                  type="button"
                  className="game-lobby-card"
                  style={{ "--game-accent": game.accent, "--game-emblem-bg": game.emblemBg, "--game-glow": game.glow }}
                  onClick={() => setActiveId(game.id)}
                >
                  <div className="game-card-top">
                    <span className="game-card-emblem" aria-hidden="true">{game.emblem}</span>
                    <div className="game-card-badges">
                      <span className="game-pill">{game.tag}</span>
                      {best > 0 && <span className="game-pill is-best">Kỷ lục: {best}</span>}
                    </div>
                  </div>
                  <h2>{game.title}</h2>
                  <p>{game.desc}</p>
                  <div className="game-card-foot">
                    <span className="game-card-meta">{game.meta}</span>
                    <span className="game-play-cta">Chơi ngay →</span>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <div className="game-stage-shell">
          <div className="game-stage-topbar">
            <div className="game-stage-title-group">
              <button type="button" className="game-btn" onClick={() => setActiveId(null)}>
                ← Tất cả game
              </button>
              <div>
                <h2>{activeGame.emblem} {activeGame.title}</h2>
                <span>{activeGame.meta}</span>
              </div>
            </div>
            <div className="game-hud-actions">
              {GAMES.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={`game-btn${g.id === activeGame.id ? " is-active" : ""}`}
                  onClick={() => setActiveId(g.id)}
                  title={g.title}
                >
                  <span>{g.emblem}</span>
                  <span className="game-switch-label">{g.title.split(" ")[0]}</span>
                </button>
              ))}
            </div>
          </div>

          <activeGame.Component
            key={activeGame.id}
            bestScore={bestScores[activeGame.id] || 0}
            onBestScore={(val) => updateBest(activeGame.id, val)}
          />
        </div>
      )}
    </section>
  );
}
