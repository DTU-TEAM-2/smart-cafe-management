import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const TILES = [
  { id: 1, icon: "☕", bg: "linear-gradient(160deg, #fffbeb, #fde68a)", border: "#f59e0b", shadow: "#d97706" },
  { id: 2, icon: "🥐", bg: "linear-gradient(160deg, #fff7ed, #fed7aa)", border: "#f97316", shadow: "#c2410c" },
  { id: 3, icon: "🍵", bg: "linear-gradient(160deg, #ecfdf5, #a7f3d0)", border: "#10b981", shadow: "#047857" },
  { id: 4, icon: "🧋", bg: "linear-gradient(160deg, #fefce8, #fcd34d)", border: "#ca8a04", shadow: "#a16207" },
  { id: 5, icon: "🧁", bg: "linear-gradient(160deg, #fdf2f8, #fbcfe8)", border: "#ec4899", shadow: "#be185d" },
  { id: 6, icon: "🍩", bg: "linear-gradient(160deg, #fff1f2, #fecdd3)", border: "#f43f5e", shadow: "#be123c" },
  { id: 7, icon: "🍰", bg: "linear-gradient(160deg, #fef2f2, #fecaca)", border: "#ef4444", shadow: "#b91c1c" },
  { id: 8, icon: "🍓", bg: "linear-gradient(160deg, #fff0f6, #fda4af)", border: "#e11d48", shadow: "#9f1239" },
  { id: 9, icon: "🍫", bg: "linear-gradient(160deg, #f5f3ff, #ddd6fe)", border: "#8b5cf6", shadow: "#6d28d9" },
  { id: 10, icon: "🍋", bg: "linear-gradient(160deg, #fefce8, #fef08a)", border: "#eab308", shadow: "#a16207" },
  { id: 11, icon: "🫘", bg: "linear-gradient(160deg, #faf5ff, #e9d5ff)", border: "#a855f7", shadow: "#7e22ce" },
  { id: 12, icon: "🥛", bg: "linear-gradient(160deg, #f0f9ff, #bae6fd)", border: "#0ea5e9", shadow: "#0369a1" },
];

const LEVELS = {
  easy: { label: "Dễ (6×6)", rows: 6, cols: 6, time: 150, types: 9 },
  medium: { label: "Vừa (6×8)", rows: 6, cols: 8, time: 180, types: 12 },
};

const DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Classic Pikachu BFS with <= 2 turns (3 segments) on a padded (rows+2) x (cols+2) grid
function findPath(grid, rows, cols, r1, c1, r2, c2) {
  if (r1 === r2 && c1 === c2) return null;
  if (grid[r1][c1] === 0 || grid[r1][c1] !== grid[r2][c2]) return null;

  const pRows = rows + 2;
  const pCols = cols + 2;
  const sr = r1 + 1;
  const sc = c1 + 1;
  const tr = r2 + 1;
  const tc = c2 + 1;

  const isBlocked = (r, c) => {
    if (r === tr && c === tc) return false;
    if (r === 0 || r === pRows - 1 || c === 0 || c === pCols - 1) return false;
    return grid[r - 1][c - 1] !== 0;
  };

  // bestTurns[r][c][dir]
  const best = Array.from({ length: pRows }, () =>
    Array.from({ length: pCols }, () => [9, 9, 9, 9]),
  );
  const queue = [];

  for (let d = 0; d < 4; d += 1) {
    const nr = sr + DIRS[d][0];
    const nc = sc + DIRS[d][1];
    if (nr < 0 || nr >= pRows || nc < 0 || nc >= pCols) continue;
    if (isBlocked(nr, nc)) continue;
    best[nr][nc][d] = 0;
    queue.push({ r: nr, c: nc, d, turns: 0, path: [[sr, sc], [nr, nc]] });
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head];
    head += 1;
    if (cur.r === tr && cur.c === tc) {
      return cur.path;
    }
    for (let nd = 0; nd < 4; nd += 1) {
      const nTurns = cur.turns + (nd === cur.d ? 0 : 1);
      if (nTurns > 2) continue;
      const nr = cur.r + DIRS[nd][0];
      const nc = cur.c + DIRS[nd][1];
      if (nr < 0 || nr >= pRows || nc < 0 || nc >= pCols) continue;
      if (isBlocked(nr, nc)) continue;
      if (best[nr][nc][nd] <= nTurns) continue;
      best[nr][nc][nd] = nTurns;
      const nextPath = nd === cur.d
        ? [...cur.path.slice(0, -1), [nr, nc]]
        : [...cur.path, [nr, nc]];
      queue.push({ r: nr, c: nc, d: nd, turns: nTurns, path: nextPath });
    }
  }
  return null;
}

function findAnyHint(grid, rows, cols) {
  const positions = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (grid[r][c] !== 0) positions.push([r, c, grid[r][c]]);
    }
  }
  for (let i = 0; i < positions.length; i += 1) {
    for (let j = i + 1; j < positions.length; j += 1) {
      if (positions[i][2] !== positions[j][2]) continue;
      const path = findPath(grid, rows, cols, positions[i][0], positions[i][1], positions[j][0], positions[j][1]);
      if (path) return [[positions[i][0], positions[i][1]], [positions[j][0], positions[j][1]]];
    }
  }
  return null;
}

function createBoard(rows, cols, types) {
  const total = rows * cols;
  const pairCount = total / 2;
  const pool = [];
  for (let i = 0; i < pairCount; i += 1) {
    const tileId = (i % types) + 1;
    pool.push(tileId, tileId);
  }
  for (let tries = 0; tries < 20; tries += 1) {
    const shuffled = shuffleArray(pool);
    const grid = [];
    for (let r = 0; r < rows; r += 1) {
      grid.push(shuffled.slice(r * cols, (r + 1) * cols));
    }
    if (findAnyHint(grid, rows, cols)) return grid;
  }
  const fallback = [];
  for (let r = 0; r < rows; r += 1) {
    fallback.push(pool.slice(r * cols, (r + 1) * cols));
  }
  return fallback;
}

function reshuffleRemaining(grid, rows, cols) {
  const values = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (grid[r][c] !== 0) values.push(grid[r][c]);
    }
  }
  if (values.length <= 2) return grid;
  for (let tries = 0; tries < 25; tries += 1) {
    const mixed = shuffleArray(values);
    let idx = 0;
    const next = grid.map((row) => row.map((cell) => (cell === 0 ? 0 : mixed[idx++])));
    if (findAnyHint(next, rows, cols)) return next;
  }
  return grid;
}

export default function PikachuCafeGame({ bestScore, onBestScore }) {
  const [levelKey, setLevelKey] = useState("easy");
  const level = LEVELS[levelKey];
  const [grid, setGrid] = useState(() => createBoard(level.rows, level.cols, level.types));
  const [selected, setSelected] = useState(null);
  const [hintPair, setHintPair] = useState(null);
  const [laserPath, setLaserPath] = useState(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [timeLeft, setTimeLeft] = useState(level.time);
  const [status, setStatus] = useState("playing"); // playing | won | lost
  const [shufflesLeft, setShufflesLeft] = useState(3);
  const lastMatchAt = useRef(0);
  const laserTimer = useRef(null);

  const remainingTiles = useMemo(
    () => grid.reduce((sum, row) => sum + row.filter((v) => v !== 0).length, 0),
    [grid],
  );

  const startNewGame = useCallback((nextLevelKey = levelKey) => {
    const cfg = LEVELS[nextLevelKey];
    window.clearTimeout(laserTimer.current);
    setLevelKey(nextLevelKey);
    setGrid(createBoard(cfg.rows, cfg.cols, cfg.types));
    setSelected(null);
    setHintPair(null);
    setLaserPath(null);
    setScore(0);
    setCombo(0);
    setTimeLeft(cfg.time);
    setShufflesLeft(3);
    setStatus("playing");
    lastMatchAt.current = 0;
  }, [levelKey]);

  useEffect(() => () => window.clearTimeout(laserTimer.current), []);

  useEffect(() => {
    if (status !== "playing") return undefined;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          setStatus("lost");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [status]);

  useEffect(() => {
    if (score > bestScore) onBestScore(score);
  }, [score, bestScore, onBestScore]);

  function handleSelect(r, c) {
    if (status !== "playing" || grid[r][c] === 0) return;
    setHintPair(null);

    if (!selected) {
      setSelected([r, c]);
      return;
    }

    const [sr, sc] = selected;
    if (sr === r && sc === c) {
      setSelected(null);
      return;
    }

    const path = findPath(grid, level.rows, level.cols, sr, sc, r, c);
    if (!path) {
      setSelected([r, c]);
      return;
    }

    // Match!
    const now = Date.now();
    const nextCombo = now - lastMatchAt.current < 4000 ? combo + 1 : 1;
    lastMatchAt.current = now;
    const gained = 20 * Math.min(nextCombo, 5);

    setLaserPath(path);
    setSelected(null);
    setCombo(nextCombo);

    const nextGrid = grid.map((row) => [...row]);
    nextGrid[sr][sc] = 0;
    nextGrid[r][c] = 0;

    const leftCount = nextGrid.reduce((sum, row) => sum + row.filter((v) => v !== 0).length, 0);
    const nextScore = score + gained + (leftCount === 0 ? timeLeft * 5 : 0);
    setScore(nextScore);

    window.clearTimeout(laserTimer.current);
    laserTimer.current = window.setTimeout(() => {
      setLaserPath(null);
      if (leftCount === 0) {
        setGrid(nextGrid);
        setStatus("won");
      } else if (!findAnyHint(nextGrid, level.rows, level.cols)) {
        setGrid(reshuffleRemaining(nextGrid, level.rows, level.cols));
      } else {
        setGrid(nextGrid);
      }
    }, 240);
  }

  function handleHint() {
    if (status !== "playing") return;
    const found = findAnyHint(grid, level.rows, level.cols);
    if (found) {
      setHintPair(found);
      setSelected(null);
    } else {
      setGrid((prev) => reshuffleRemaining(prev, level.rows, level.cols));
    }
  }

  function handleShuffle() {
    if (status !== "playing" || shufflesLeft <= 0) return;
    setShufflesLeft((s) => s - 1);
    setSelected(null);
    setHintPair(null);
    setGrid((prev) => reshuffleRemaining(prev, level.rows, level.cols));
  }

  const laserPoints = useMemo(() => {
    if (!laserPath) return "";
    // Map padded coords (0..cols+1, 0..rows+1) into SVG viewBox (0..cols*100, 0..rows*100)
    return laserPath
      .map(([pr, pc]) => {
        const x = (pc - 0.5) * 100;
        const y = (pr - 0.5) * 100;
        return `${x},${y}`;
      })
      .join(" ");
  }, [laserPath]);

  return (
    <div>
      <div className="game-hud-row">
        <div className="game-hud-metrics">
          <div className="game-metric-chip">Điểm: <strong>{score}</strong></div>
          <div className="game-metric-chip">Kỷ lục: <strong>{Math.max(bestScore, score)}</strong></div>
          <div className="game-metric-chip">Thời gian: <strong>{timeLeft}s</strong></div>
          <div className="game-metric-chip">Còn lại: <strong>{remainingTiles / 2} cặp</strong></div>
          {combo > 1 && <div className="game-metric-chip is-combo">Combo: <strong>×{Math.min(combo, 5)}</strong></div>}
        </div>
        <div className="game-hud-actions">
          {Object.entries(LEVELS).map(([k, cfg]) => (
            <button
              key={k}
              type="button"
              className={`game-btn${levelKey === k ? " is-active" : ""}`}
              onClick={() => startNewGame(k)}
            >
              {cfg.label}
            </button>
          ))}
          <button type="button" className="game-btn" onClick={handleHint} disabled={status !== "playing"}>
            Gợi ý
          </button>
          <button type="button" className="game-btn" onClick={handleShuffle} disabled={status !== "playing" || shufflesLeft <= 0}>
            Đảo bàn ({shufflesLeft})
          </button>
          <button type="button" className="game-btn is-gold" onClick={() => startNewGame(levelKey)}>
            Chơi mới
          </button>
        </div>
      </div>

      {status === "won" && (
        <div className="game-banner-status" role="status">
          <span>Xuất sắc! Bạn đã nối hết bàn cà phê với {score} điểm (thưởng +{timeLeft * 5} điểm thời gian)!</span>
          <button type="button" className="game-btn is-gold" onClick={() => startNewGame(levelKey)}>Chơi ván mới</button>
        </div>
      )}
      {status === "lost" && (
        <div className="game-banner-status is-over" role="status">
          <span>Hết giờ rồi! Tổng điểm đạt được: {score} điểm.</span>
          <button type="button" className="game-btn is-gold" onClick={() => startNewGame(levelKey)}>Thử lại</button>
        </div>
      )}

      <div className="pika-board-wrap">
        <div className="pika-grid" style={{ gridTemplateColumns: `repeat(${level.cols}, minmax(0, 1fr))` }}>
          {grid.map((row, r) =>
            row.map((cell, c) => {
              const tile = TILES[cell - 1];
              const isSelected = selected && selected[0] === r && selected[1] === c;
              const isHint = hintPair && ((hintPair[0][0] === r && hintPair[0][1] === c) || (hintPair[1][0] === r && hintPair[1][1] === c));
              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  disabled={cell === 0 || status !== "playing"}
                  aria-label={tile ? `Ô ${r + 1}-${c + 1}` : "Ô trống"}
                  className={`pika-cell${cell === 0 ? " is-empty" : ""}${isSelected ? " is-selected" : ""}${isHint ? " is-hint" : ""}`}
                  style={tile ? { background: tile.bg, borderColor: isSelected ? "#ea580c" : tile.border, "--tile-shadow": tile.shadow } : undefined}
                  onClick={() => handleSelect(r, c)}
                >
                  {tile?.icon || ""}
                </button>
              );
            }),
          )}
        </div>

        {laserPath && (
          <svg
            className="pika-laser-svg"
            viewBox={`0 0 ${level.cols * 100} ${level.rows * 100}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <polyline
              points={laserPoints}
              fill="none"
              stroke="#ea580c"
              strokeWidth="18"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.48"
            />
            <polyline
              points={laserPoints}
              fill="none"
              stroke="#fde047"
              strokeWidth="9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>
    </div>
  );
}
