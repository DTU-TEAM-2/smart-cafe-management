import { useCallback, useEffect, useRef, useState } from "react";

const GRID = 16;
const CELL = 26;
const SIZE = GRID * CELL;

function randomCell(occupied) {
  const used = new Set(occupied.map((p) => `${p.x},${p.y}`));
  const candidates = [];
  for (let x = 0; x < GRID; x += 1) {
    for (let y = 0; y < GRID; y += 1) {
      if (!used.has(`${x},${y}`)) candidates.push({ x, y });
    }
  }
  if (!candidates.length) return { x: 0, y: 0 };
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export default function EspressoSnakeGame({ bestScore, onBestScore }) {
  const canvasRef = useRef(null);
  const [phase, setPhase] = useState("idle"); // idle | running | paused | over
  const [score, setScore] = useState(0);
  const [speedLevel, setSpeedLevel] = useState(1);

  const snakeRef = useRef([{ x: 8, y: 8 }, { x: 7, y: 8 }, { x: 6, y: 8 }]);
  const dirRef = useRef({ x: 1, y: 0 });
  const nextDirRef = useRef({ x: 1, y: 0 });
  const foodRef = useRef({ x: 12, y: 8 });
  const bonusRef = useRef(null); // { x, y, ttl }
  const scoreRef = useRef(0);
  const touchStart = useRef(null);

  useEffect(() => {
    if (score > bestScore) onBestScore(score);
  }, [score, bestScore, onBestScore]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Bright Matcha-Cream Checkerboard Turf (High-Visibility Café Aesthetic)
    for (let x = 0; x < GRID; x += 1) {
      for (let y = 0; y < GRID; y += 1) {
        ctx.fillStyle = (x + y) % 2 === 0 ? "#eef7e6" : "#e1f0d4";
        ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
      }
    }

    // Coffee Bean Food (+10) — Rich Espresso Bean with Sunlit Gold Aura
    const food = foodRef.current;
    const fx = food.x * CELL + CELL / 2;
    const fy = food.y * CELL + CELL / 2;
    ctx.fillStyle = "rgba(245, 158, 11, 0.28)";
    ctx.beginPath();
    ctx.arc(fx, fy, CELL * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#6b3410";
    ctx.beginPath();
    ctx.ellipse(fx, fy, CELL * 0.36, CELL * 0.27, -0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#fde68a";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(fx - 4.5, fy - 3);
    ctx.lineTo(fx + 4.5, fy + 3);
    ctx.stroke();

    // Bonus Ruby Berry (+30)
    if (bonusRef.current) {
      const bx = bonusRef.current.x * CELL + CELL / 2;
      const by = bonusRef.current.y * CELL + CELL / 2;
      ctx.fillStyle = "rgba(244, 63, 94, 0.26)";
      ctx.beginPath();
      ctx.arc(bx, by, CELL * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e11d48";
      ctx.beginPath();
      ctx.arc(bx, by, CELL * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffe4e6";
      ctx.beginPath();
      ctx.arc(bx - 2.5, by - 2.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Snake Body — Glossy Amber-Gold to Vibrant Teal-Emerald Gradient
    const snake = snakeRef.current;
    const dir = dirRef.current;
    snake.forEach((seg, index) => {
      const pad = index === 0 ? 1.5 : 2.5;
      const x = seg.x * CELL + pad;
      const y = seg.y * CELL + pad;
      const w = CELL - pad * 2;
      const ratio = snake.length > 1 ? index / (snake.length - 1) : 0;

      // Subtle contact shadow
      ctx.fillStyle = "rgba(31, 61, 36, 0.16)";
      ctx.beginPath();
      ctx.roundRect(x, y + 2, w, w, index === 0 ? 8 : 6);
      ctx.fill();

      if (index === 0) {
        ctx.fillStyle = "#f59e0b";
      } else {
        const r = Math.round(234 - ratio * 180);
        const g = Math.round(138 + ratio * 40);
        const b = Math.round(32 + ratio * 95);
        ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      }
      ctx.beginPath();
      ctx.roundRect(x, y, w, w, index === 0 ? 8 : 6);
      ctx.fill();

      // Glossy top highlight
      ctx.fillStyle = "rgba(255, 255, 255, 0.26)";
      ctx.beginPath();
      ctx.roundRect(x + 3, y + 2, w - 6, Math.max(3, w * 0.24), 4);
      ctx.fill();

      if (index === 0) {
        // Expressive white eyes with dark pupils facing movement direction
        const cx = seg.x * CELL + CELL / 2;
        const cy = seg.y * CELL + CELL / 2;
        const eye1 = dir.x !== 0
          ? { x: cx + dir.x * 4, y: cy - 5 }
          : { x: cx - 5, y: cy + dir.y * 4 };
        const eye2 = dir.x !== 0
          ? { x: cx + dir.x * 4, y: cy + 5 }
          : { x: cx + 5, y: cy + dir.y * 4 };
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(eye1.x, eye1.y, 3.3, 0, Math.PI * 2);
        ctx.arc(eye2.x, eye2.y, 3.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#1c130a";
        ctx.beginPath();
        ctx.arc(eye1.x + dir.x * 1.1, eye1.y + dir.y * 1.1, 1.7, 0, Math.PI * 2);
        ctx.arc(eye2.x + dir.x * 1.1, eye2.y + dir.y * 1.1, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }, []);

  const startNewGame = useCallback(() => {
    snakeRef.current = [{ x: 8, y: 8 }, { x: 7, y: 8 }, { x: 6, y: 8 }];
    dirRef.current = { x: 1, y: 0 };
    nextDirRef.current = { x: 1, y: 0 };
    foodRef.current = randomCell(snakeRef.current);
    bonusRef.current = null;
    scoreRef.current = 0;
    setScore(0);
    setSpeedLevel(1);
    setPhase("running");
  }, []);

  const queueDir = useCallback((dx, dy) => {
    const cur = dirRef.current;
    if (cur.x === -dx && cur.y === -dy) return;
    nextDirRef.current = { x: dx, y: dy };
    if (phase === "idle") startNewGame();
  }, [phase, startNewGame]);

  useEffect(() => {
    draw();
  }, [draw, phase]);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === " " && (phase === "running" || phase === "paused")) {
        e.preventDefault();
        setPhase((p) => (p === "running" ? "paused" : "running"));
        return;
      }
      const map = {
        ArrowUp: [0, -1], w: [0, -1], W: [0, -1],
        ArrowDown: [0, 1], s: [0, 1], S: [0, 1],
        ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0],
        ArrowRight: [1, 0], d: [1, 0], D: [1, 0],
      };
      const vec = map[e.key];
      if (!vec) return;
      e.preventDefault();
      queueDir(vec[0], vec[1]);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase, queueDir]);

  useEffect(() => {
    if (phase !== "running") return undefined;
    const ms = Math.max(72, 148 - (speedLevel - 1) * 12);
    const id = window.setInterval(() => {
      dirRef.current = nextDirRef.current;
      const snake = snakeRef.current;
      const head = { x: snake[0].x + dirRef.current.x, y: snake[0].y + dirRef.current.y };

      if (head.x < 0 || head.x >= GRID || head.y < 0 || head.y >= GRID
        || snake.some((s) => s.x === head.x && s.y === head.y)) {
        setPhase("over");
        draw();
        return;
      }

      const nextSnake = [head, ...snake];
      let ate = false;

      if (head.x === foodRef.current.x && head.y === foodRef.current.y) {
        ate = true;
        scoreRef.current += 10;
        setScore(scoreRef.current);
        setSpeedLevel(Math.min(7, 1 + Math.floor(scoreRef.current / 50)));
        foodRef.current = randomCell(nextSnake);
        if (!bonusRef.current && scoreRef.current % 40 === 0) {
          bonusRef.current = { ...randomCell([...nextSnake, foodRef.current]), ttl: 42 };
        }
      } else if (bonusRef.current && head.x === bonusRef.current.x && head.y === bonusRef.current.y) {
        ate = true;
        scoreRef.current += 30;
        setScore(scoreRef.current);
        bonusRef.current = null;
      }

      if (!ate) nextSnake.pop();
      if (bonusRef.current) {
        bonusRef.current.ttl -= 1;
        if (bonusRef.current.ttl <= 0) bonusRef.current = null;
      }

      snakeRef.current = nextSnake;
      draw();
    }, ms);
    return () => window.clearInterval(id);
  }, [phase, speedLevel, draw]);

  function onTouchStart(e) {
    const t = e.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
  }

  function onTouchEnd(e) {
    if (!touchStart.current) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStart.current.x;
    const dy = t.clientY - touchStart.current.y;
    touchStart.current = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
    if (Math.abs(dx) > Math.abs(dy)) queueDir(dx > 0 ? 1 : -1, 0);
    else queueDir(0, dy > 0 ? 1 : -1);
  }

  return (
    <div>
      <div className="game-hud-row">
        <div className="game-hud-metrics">
          <div className="game-metric-chip">Điểm: <strong>{score}</strong></div>
          <div className="game-metric-chip">Kỷ lục: <strong>{Math.max(bestScore, score)}</strong></div>
          <div className="game-metric-chip">Tốc độ: <strong>Cấp {speedLevel}</strong></div>
        </div>
        <div className="game-hud-actions">
          {phase === "running" && (
            <button type="button" className="game-btn" onClick={() => setPhase("paused")}>Tạm dừng</button>
          )}
          {phase === "paused" && (
            <button type="button" className="game-btn is-gold" onClick={() => setPhase("running")}>Tiếp tục</button>
          )}
          <button type="button" className="game-btn is-gold" onClick={startNewGame}>
            {phase === "idle" ? "Bắt đầu" : "Chơi lại"}
          </button>
        </div>
      </div>

      <div className="snake-stage" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className="snake-canvas-wrap">
          <canvas ref={canvasRef} width={SIZE} height={SIZE} className="snake-canvas" aria-label="Bàn chơi Rắn săn hạt cà phê" />
          {phase !== "running" && (
            <div className="snake-overlay">
              <h3>
                {phase === "over" ? "Chạm tường rồi!" : phase === "paused" ? "Đang tạm dừng" : "Rắn Săn Hạt Cà Phê"}
              </h3>
              <p>
                {phase === "over"
                  ? `Bạn thu thập được ${score} điểm! Hạt cà phê +10đ, dâu ruby thưởng +30đ.`
                  : "Dùng phím mũi tên / WASD trên Laptop hoặc vuốt / phím chạm trên Tablet & Mobile."}
              </p>
              <button
                type="button"
                className="game-btn is-gold"
                onClick={phase === "paused" ? () => setPhase("running") : startNewGame}
              >
                {phase === "paused" ? "Tiếp tục chơi" : phase === "over" ? "Chơi lại ngay" : "Bắt đầu ngay"}
              </button>
            </div>
          )}
        </div>

        <div className="game-dpad" aria-label="Phím điều hướng Rắn săn hạt">
          <span />
          <button type="button" aria-label="Lên" onClick={() => queueDir(0, -1)}>↑</button>
          <span />
          <button type="button" aria-label="Trái" onClick={() => queueDir(-1, 0)}>←</button>
          <button type="button" aria-label="Xuống" onClick={() => queueDir(0, 1)}>↓</button>
          <button type="button" aria-label="Phải" onClick={() => queueDir(1, 0)}>→</button>
        </div>
      </div>
    </div>
  );
}
