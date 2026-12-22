import { useEffect, useRef, useState } from "react";

const DECK_ITEMS = [
  { key: "espresso", icon: "☕", label: "Espresso", bg: "linear-gradient(160deg, #fffbeb, #fef3c7)", border: "#f59e0b", shadow: "#d97706" },
  { key: "croissant", icon: "🥐", label: "Croissant", bg: "linear-gradient(160deg, #fff7ed, #ffedd5)", border: "#f97316", shadow: "#c2410c" },
  { key: "matcha", icon: "🍵", label: "Matcha", bg: "linear-gradient(160deg, #ecfdf5, #d1fae5)", border: "#10b981", shadow: "#047857" },
  { key: "boba", icon: "🧋", label: "Trà sữa", bg: "linear-gradient(160deg, #fefce8, #fde68a)", border: "#eab308", shadow: "#a16207" },
  { key: "cupcake", icon: "🧁", label: "Cupcake", bg: "linear-gradient(160deg, #fdf2f8, #fce7f3)", border: "#ec4899", shadow: "#be185d" },
  { key: "tiramisu", icon: "🍰", label: "Tiramisu", bg: "linear-gradient(160deg, #fff1f2, #ffe4e6)", border: "#f43f5e", shadow: "#be123c" },
  { key: "strawberry", icon: "🍓", label: "Matcha dâu", bg: "linear-gradient(160deg, #fef2f2, #fee2e2)", border: "#ef4444", shadow: "#b91c1c" },
  { key: "donut", icon: "🍩", label: "Donut", bg: "linear-gradient(160deg, #f5f3ff, #ede9fe)", border: "#8b5cf6", shadow: "#6d28d9" },
  { key: "cocoa", icon: "🍫", label: "Cacao", bg: "linear-gradient(160deg, #faf5ff, #f3e8ff)", border: "#a855f7", shadow: "#7e22ce" },
  { key: "coldbrew", icon: "🍋", label: "Cold Brew", bg: "linear-gradient(160deg, #f0f9ff, #e0f2fe)", border: "#0ea5e9", shadow: "#0369a1" },
];

function createDeck(pairCount) {
  const picked = DECK_ITEMS.slice(0, pairCount);
  const cards = [...picked, ...picked].map((item, index) => ({
    ...item,
    uid: `${item.key}-${index}-${Math.random().toString(36).slice(2, 6)}`,
  }));
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export default function CafeMemoryGame({ bestScore, onBestScore }) {
  const [pairCount, setPairCount] = useState(8);
  const [cards, setCards] = useState(() => createDeck(8));
  const [flipped, setFlipped] = useState([]);
  const [matched, setMatched] = useState(() => new Set());
  const [moves, setMoves] = useState(0);
  const [streak, setStreak] = useState(0);
  const [score, setScore] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [started, setStarted] = useState(false);
  const lockRef = useRef(false);
  const flipTimer = useRef(null);

  const won = matched.size === cards.length && cards.length > 0;

  useEffect(() => () => window.clearTimeout(flipTimer.current), []);

  useEffect(() => {
    if (!started || won) return undefined;
    const id = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [started, won]);

  useEffect(() => {
    if (score > bestScore) onBestScore(score);
  }, [score, bestScore, onBestScore]);

  function reset(nextPairs = pairCount) {
    window.clearTimeout(flipTimer.current);
    lockRef.current = false;
    setPairCount(nextPairs);
    setCards(createDeck(nextPairs));
    setFlipped([]);
    setMatched(new Set());
    setMoves(0);
    setStreak(0);
    setScore(0);
    setElapsed(0);
    setStarted(false);
  }

  function handleFlip(index) {
    if (lockRef.current || won) return;
    const card = cards[index];
    if (!card || matched.has(card.uid) || flipped.includes(index)) return;

    if (!started) setStarted(true);
    const nextFlipped = [...flipped, index];
    setFlipped(nextFlipped);

    if (nextFlipped.length === 2) {
      setMoves((m) => m + 1);
      const [i1, i2] = nextFlipped;
      const c1 = cards[i1];
      const c2 = cards[i2];

      if (c1.key === c2.key) {
        const nextStreak = streak + 1;
        setStreak(nextStreak);
        const nextMatched = new Set(matched);
        nextMatched.add(c1.uid);
        nextMatched.add(c2.uid);
        setMatched(nextMatched);
        setFlipped([]);
        const bonus = nextMatched.size === cards.length ? Math.max(50, 220 - elapsed * 2) : 0;
        setScore((s) => s + 30 * nextStreak + bonus);
      } else {
        setStreak(0);
        lockRef.current = true;
        flipTimer.current = window.setTimeout(() => {
          setFlipped([]);
          lockRef.current = false;
        }, 720);
      }
    }
  }

  const stars = moves <= pairCount + 4 ? "★★★" : moves <= pairCount * 2 ? "★★☆" : "★☆☆";

  return (
    <div>
      <div className="game-hud-row">
        <div className="game-hud-metrics">
          <div className="game-metric-chip">Điểm: <strong>{score}</strong></div>
          <div className="game-metric-chip">Kỷ lục: <strong>{Math.max(bestScore, score)}</strong></div>
          <div className="game-metric-chip">Lượt lật: <strong>{moves}</strong></div>
          <div className="game-metric-chip">Thời gian: <strong>{elapsed}s</strong></div>
          {streak > 1 && <div className="game-metric-chip is-combo">Chuỗi: <strong>×{streak}</strong></div>}
        </div>
        <div className="game-hud-actions">
          <button type="button" className={`game-btn${pairCount === 8 ? " is-active" : ""}`} onClick={() => reset(8)}>
            4×4 (8 cặp)
          </button>
          <button type="button" className={`game-btn${pairCount === 10 ? " is-active" : ""}`} onClick={() => reset(10)}>
            4×5 (10 cặp)
          </button>
          <button type="button" className="game-btn is-gold" onClick={() => reset(pairCount)}>
            Chơi mới
          </button>
        </div>
      </div>

      {won && (
        <div className="game-banner-status" role="status">
          <span>Hoàn thành {stars}! Bạn tìm hết {pairCount} cặp trong {moves} lượt ({elapsed}s) — {score} điểm!</span>
          <button type="button" className="game-btn is-gold" onClick={() => reset(pairCount)}>Chơi lại</button>
        </div>
      )}

      <div className={`mem-board-wrap${pairCount === 10 ? " is-large" : ""}`}>
        <div className={`mem-grid${pairCount === 10 ? " is-large" : ""}`}>
          {cards.map((card, index) => {
            const isMatched = matched.has(card.uid);
            const isFlipped = isMatched || flipped.includes(index);
            return (
              <button
                key={card.uid}
                type="button"
                className={`mem-card${isFlipped ? " is-flipped" : ""}${isMatched ? " is-matched" : ""}`}
                aria-label={isFlipped ? card.label : `Lật thẻ ${index + 1}`}
                onClick={() => handleFlip(index)}
              >
                <div className="mem-card-inner">
                  <div className="mem-face mem-back" aria-hidden="true">L</div>
                  <div
                    className="mem-face mem-front"
                    style={isMatched ? undefined : { "--card-bg": card.bg, "--card-border": card.border, "--card-shadow": card.shadow }}
                  >
                    <span aria-hidden="true">{card.icon}</span>
                    <small>{card.label}</small>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
