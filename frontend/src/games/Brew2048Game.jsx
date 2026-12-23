import { useCallback, useEffect, useRef, useState } from "react";

const LABELS = {
  2: "Hạt xanh",
  4: "Rang mộc",
  8: "Xay mịn",
  16: "Espresso",
  32: "Americano",
  64: "Bạc xỉu",
  128: "Latte",
  256: "Cold Brew",
  512: "Matcha",
  1024: "Signature",
  2048: "LECKER",
};

function emptyBoard() {
  return Array.from({ length: 4 }, () => [0, 0, 0, 0]);
}

function addRandomTile(board) {
  const empties = [];
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      if (board[r][c] === 0) empties.push([r, c]);
    }
  }
  if (!empties.length) return board;
  const [r, c] = empties[Math.floor(Math.random() * empties.length)];
  const next = board.map((row) => [...row]);
  next[r][c] = Math.random() < 0.9 ? 2 : 4;
  return next;
}

function createInitialBoard() {
  return addRandomTile(addRandomTile(emptyBoard()));
}

function slideRowLeft(row) {
  const nums = row.filter((n) => n !== 0);
  const out = [];
  let gained = 0;
  for (let i = 0; i < nums.length; i += 1) {
    if (i + 1 < nums.length && nums[i] === nums[i + 1]) {
      const merged = nums[i] * 2;
      out.push(merged);
      gained += merged;
      i += 1;
    } else {
      out.push(nums[i]);
    }
  }
  while (out.length < 4) out.push(0);
  return { row: out, gained };
}

function rotateCW(board) {
  const next = emptyBoard();
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      next[c][3 - r] = board[r][c];
    }
  }
  return next;
}

function moveBoard(board, dir) {
  // Normalize direction to LEFT: left=0, down=1, right=2, up=3
  const rotations = { left: 0, down: 1, right: 2, up: 3 }[dir];
  let work = board.map((r) => [...r]);
  for (let i = 0; i < rotations; i += 1) work = rotateCW(work);

  let gained = 0;
  let moved = false;
  const slid = work.map((row) => {
    const res = slideRowLeft(row);
    gained += res.gained;
    if (res.row.some((v, idx) => v !== row[idx])) moved = true;
    return res.row;
  });

  let restored = slid;
  for (let i = 0; i < (4 - rotations) % 4; i += 1) restored = rotateCW(restored);
  return { board: restored, gained, moved };
}

function hasMoves(board) {
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      if (board[r][c] === 0) return true;
      if (c < 3 && board[r][c] === board[r][c + 1]) return true;
      if (r < 3 && board[r][c] === board[r + 1][c]) return true;
    }
  }
  return false;
}

export default function Brew2048Game({ bestScore, onBestScore }) {
  const [board, setBoard] = useState(createInitialBoard);
  const [prevState, setPrevState] = useState(null);
  const [score, setScore] = useState(0);
  const [won, setWon] = useState(false);
  const [over, setOver] = useState(false);
  const touchStart = useRef(null);

  useEffect(() => {
    if (score > bestScore) onBestScore(score);
  }, [score, bestScore, onBestScore]);

  const applyMove = useCallback((dir) => {
    setBoard((current) => {
      const res = moveBoard(current, dir);
      if (!res.moved) return current;
      setPrevState({ board: current, score });
      const withTile = addRandomTile(res.board);
      const nextScore = score + res.gained;
      setScore(nextScore);
      if (withTile.some((row) => row.some((v) => v >= 2048))) setWon(true);
      if (!hasMoves(withTile)) setOver(true);
      return withTile;
    });
  }, [score]);

  useEffect(() => {
    function onKeyDown(e) {
      const map = {
        ArrowLeft: "left",
        a: "left",
        A: "left",
        ArrowRight: "right",
        d: "right",
        D: "right",
        ArrowUp: "up",
        w: "up",
        W: "up",
        ArrowDown: "down",
        s: "down",
        S: "down",
      };
      const dir = map[e.key];
      if (!dir) return;
      e.preventDefault();
      applyMove(dir);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [applyMove]);

  function handleReset() {
    setBoard(createInitialBoard());
    setPrevState(null);
    setScore(0);
    setWon(false);
    setOver(false);
  }

  function handleUndo() {
    if (!prevState) return;
    setBoard(prevState.board);
    setScore(prevState.score);
    setOver(false);
    setPrevState(null);
  }

  function handleTouchStart(e) {
    const t = e.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
  }

  function handleTouchEnd(e) {
    if (!touchStart.current) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStart.current.x;
    const dy = t.clientY - touchStart.current.y;
    touchStart.current = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) applyMove(dx > 0 ? "right" : "left");
    else applyMove(dy > 0 ? "down" : "up");
  }

  return (
    <div>
      <div className="game-hud-row">
        <div className="game-hud-metrics">
          <div className="game-metric-chip">Điểm: <strong>{score}</strong></div>
          <div className="game-metric-chip">Kỷ lục: <strong>{Math.max(bestScore, score)}</strong></div>
        </div>
        <div className="game-hud-actions">
          <button type="button" className="game-btn" onClick={handleUndo} disabled={!prevState}>
            Hoàn tác
          </button>
          <button type="button" className="game-btn is-gold" onClick={handleReset}>
            Chơi mới
          </button>
        </div>
      </div>

      {won && !over && (
        <div className="game-banner-status" role="status">
          <span>Tuyệt vời! Bạn đã pha chế thành công ô 2048 LECKER GOLD! Bạn vẫn có thể tiếp tục ghi điểm cao hơn.</span>
        </div>
      )}
      {over && (
        <div className="game-banner-status is-over" role="status">
          <span>Hết nước đi! Điểm cuối cùng: {score}.</span>
          <button type="button" className="game-btn is-gold" onClick={handleReset}>Chơi lại</button>
        </div>
      )}

      <div className="g2048-wrap" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
        <div className="g2048-board" role="grid" aria-label="Bảng 2048 Pha Chế">
          {board.flatMap((row, r) =>
            row.map((val, c) => (
              <div
                key={`${r}-${c}`}
                className={`g2048-tile${val ? ` g2048-v${Math.min(val, 2048)}` : ""}`}
              >
                {val > 0 && (
                  <>
                    <strong>{val}</strong>
                    <small>{LABELS[val] || "LECKER"}</small>
                  </>
                )}
              </div>
            )),
          )}
        </div>

        <div className="game-dpad" aria-label="Phím điều hướng 2048">
          <span />
          <button type="button" aria-label="Lên" onClick={() => applyMove("up")}>↑</button>
          <span />
          <button type="button" aria-label="Trái" onClick={() => applyMove("left")}>←</button>
          <button type="button" aria-label="Xuống" onClick={() => applyMove("down")}>↓</button>
          <button type="button" aria-label="Phải" onClick={() => applyMove("right")}>→</button>
        </div>
      </div>
    </div>
  );
}
