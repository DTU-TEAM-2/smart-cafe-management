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

    // Background espresso grid
    ctx.fillStyle = "#14100c";
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.strokeStyle = "rgba(213, 169, 83, 0.06)";
    ctx.lineWidth = 1;
    for (let i = 1; i < GRID; i += 1) {
      ctx.beginPath();
      ctx.moveTo(i * CELL, 0);
      ctx.lineTo(i * CELL, SIZE);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * CELL);
      ctx.lineTo(SIZE, i * CELL);
      ctx.stroke();
    }

    // Coffee Bean Food
    const food = foodRef.current;
    const fx = food.x * CELL + CELL / 2;
    const fy = food.y * CELL + CELL / 2;
    ctx.fillStyle = "rgba(240, 185, 94, 0.25)";
    ctx.beginPath();
    ctx.arc(fx, fy, CELL * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f4c86a";
    ctx.beginPath();
    ctx.ellipse(fx, fy, CELL * 0.34, CELL * 0.25, -0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#3a2210";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(fx - 4, fy - 3);
    ctx.lineTo(fx + 4, fy + 3);
    ctx.stroke();

    // Bonus Golden Croissant
    if (bonusRef.current) {
      const bx = bonusRef.current.x * CELL + CELL / 2;
      const by = bonusRef.current.y * CELL + CELL / 2;
      ctx.fillStyle = "rgba(104, 211, 154, 0.26)";
      ctx.beginPath();
      ctx.arc(bx, by, CELL * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#68d39a";
      ctx.beginPath();
      ctx.arc(bx, by, CELL * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Snake body
    const snake = snakeRef.current;
    snake.forEach((seg, index) => {
      const pad = index === 0 ? 1.5 : 3;
      const x = seg.x * CELL + pad;
      const y = seg.y * CELL + pad;
      const w = CELL - pad * 2;
      const alpha = Math.max(0.45, 1 - index * 0.025);
      ctx.fillStyle = index === 0 ? "#fae09e" : `rgba(213, 169, 83, ${alpha})`;
      ctx.beginPath();
      ctx.roundRect(x, y, w, w, index === 0 ? 7 : 5);
      ctx.fill();
      if (index === 0) {
        ctx.fillStyle = "#1a130e";
        ctx.beginPath();
        ctx.arc(seg.x * CELL + CELL * 0.36, seg.y * CELL + CELL * 0.38, 2.1, 0, Math.PI * 2);
        ctx.arc(seg.x * CELL + CELL * 0.64, seg.y * CELL + CELL * 0.38, 2.1, 0, Math.PI * 2);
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
                  ? `Bạn thu thập được ${score} điểm! Hạt vàng +10đ, hạt xanh thưởng +30đ.`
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
