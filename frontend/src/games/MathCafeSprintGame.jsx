import { useEffect, useRef, useState } from "react";

const DIFFICULTIES = {
  easy: { label: "Khởi động", time: 60 },
  medium: { label: "Barista", time: 60 },
  hard: { label: "Cao thủ", time: 60 },
};

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function generateQuestion(diff) {
  const mode = Math.random();
  let expr = "";
  let context = "Tính nhanh";
  let answer = 0;

  if (mode < 0.35) {
    // Café order mental calculation!
    const cups = randInt(2, diff === "easy" ? 4 : diff === "medium" ? 6 : 9);
    const priceK = diff === "easy" ? randInt(2, 5) * 10 : randInt(3, 7) * 5 + 15;
    context = "Tính nhẩm hóa đơn LECKER";
    expr = `${cups} ly × ${priceK}k = ?`;
    answer = cups * priceK;
  } else if (diff === "easy") {
    const a = randInt(6, 28);
    const b = randInt(4, 22);
    if (Math.random() < 0.55) {
      expr = `${a} + ${b} = ?`;
      answer = a + b;
    } else {
      const hi = Math.max(a, b);
      const lo = Math.min(a, b);
      expr = `${hi} − ${lo} = ?`;
      answer = hi - lo;
    }
  } else if (diff === "medium") {
    const pick = randInt(0, 2);
    if (pick === 0) {
      const a = randInt(14, 58);
      const b = randInt(12, 46);
      expr = `${a} + ${b} = ?`;
      answer = a + b;
    } else if (pick === 1) {
      const a = randInt(4, 12);
      const b = randInt(3, 9);
      expr = `${a} × ${b} = ?`;
      answer = a * b;
    } else {
      const b = randInt(3, 9);
      const ans = randInt(4, 12);
      expr = `${b * ans} ÷ ${b} = ?`;
      answer = ans;
    }
  } else {
    const pick = randInt(0, 2);
    if (pick === 0) {
      const a = randInt(7, 15);
      const b = randInt(4, 12);
      const c = randInt(5, 25);
      expr = `${a} × ${b} + ${c} = ?`;
      answer = a * b + c;
    } else if (pick === 1) {
      const a = randInt(35, 95);
      const b = randInt(18, 65);
      const hi = Math.max(a, b);
      const lo = Math.min(a, b);
      expr = `${hi} − ${lo} = ?`;
      answer = hi - lo;
    } else {
      const a = randInt(6, 14);
      const b = randInt(6, 13);
      expr = `${a} × ${b} = ?`;
      answer = a * b;
    }
  }

  const options = new Set([answer]);
  while (options.size < 4) {
    const delta = randInt(1, Math.max(6, Math.round(Math.abs(answer) * 0.25)));
    const candidate = answer + (Math.random() < 0.5 ? delta : -delta);
    if (candidate > 0) options.add(candidate);
  }
  const shuffled = [...options].sort(() => Math.random() - 0.5);
  return { context, expr, answer, isK: expr.includes("k ="), options: shuffled };
}

export default function MathCafeSprintGame({ bestScore, onBestScore }) {
  const [diff, setDiff] = useState("medium");
  const [phase, setPhase] = useState("idle"); // idle | playing | done
  const [timeLeft, setTimeLeft] = useState(60);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [totalAnswered, setTotalAnswered] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [question, setQuestion] = useState(() => generateQuestion("medium"));
  const [feedback, setFeedback] = useState(null); // { picked, correct }
  const nextTimer = useRef(null);

  useEffect(() => () => window.clearTimeout(nextTimer.current), []);

  useEffect(() => {
    if (score > bestScore) onBestScore(score);
  }, [score, bestScore, onBestScore]);

  useEffect(() => {
    if (phase !== "playing") return undefined;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          setPhase("done");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  function start(nextDiff = diff) {
    window.clearTimeout(nextTimer.current);
    setDiff(nextDiff);
    setPhase("playing");
    setTimeLeft(DIFFICULTIES[nextDiff].time);
    setScore(0);
    setStreak(0);
    setTotalAnswered(0);
    setCorrectCount(0);
    setFeedback(null);
    setQuestion(generateQuestion(nextDiff));
  }

  function handleAnswer(choice) {
    if (phase !== "playing" || feedback) return;
    const isCorrect = choice === question.answer;
    setTotalAnswered((t) => t + 1);
    setFeedback({ picked: choice, correct: isCorrect });

    if (isCorrect) {
      const nextStreak = streak + 1;
      const mult = Math.min(5, 1 + Math.floor(nextStreak / 3));
      setStreak(nextStreak);
      setCorrectCount((c) => c + 1);
      setScore((s) => s + 15 * mult);
      if (nextStreak % 5 === 0) {
        setTimeLeft((t) => Math.min(60, t + 3));
      }
    } else {
      setStreak(0);
    }

    nextTimer.current = window.setTimeout(() => {
      setFeedback(null);
      setQuestion(generateQuestion(diff));
    }, 260);
  }

  const accuracy = totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 100;
  const pct = Math.max(0, Math.min(100, (timeLeft / DIFFICULTIES[diff].time) * 100));

  return (
    <div className="math-sprint-wrap">
      <div className="game-hud-row">
        <div className="game-hud-metrics">
          <div className="game-metric-chip">Điểm: <strong>{score}</strong></div>
          <div className="game-metric-chip">Kỷ lục: <strong>{Math.max(bestScore, score)}</strong></div>
          <div className="game-metric-chip">Thời gian: <strong>{timeLeft}s</strong></div>
          <div className="game-metric-chip">Chính xác: <strong>{accuracy}%</strong></div>
          {streak > 1 && <div className="game-metric-chip is-combo">Chuỗi: <strong>×{Math.min(5, 1 + Math.floor(streak / 3))}</strong></div>}
        </div>
        <div className="game-hud-actions">
          {Object.entries(DIFFICULTIES).map(([k, cfg]) => (
            <button key={k} type="button" className={`game-btn${diff === k ? " is-active" : ""}`} onClick={() => start(k)}>
              {cfg.label}
            </button>
          ))}
        </div>
      </div>

      <div className="math-timer-track" aria-hidden="true">
        <div className={`math-timer-fill${timeLeft <= 12 ? " is-low" : ""}`} style={{ width: `${pct}%` }} />
      </div>

      {phase === "idle" ? (
        <div className="math-question-card">
          <span className="math-question-context">Thử thách MathVision × LECKER</span>
          <div className="math-question-expr" style={{ fontSize: "clamp(22px, 4vw, 30px)", marginBottom: 12 }}>
            Tính nhanh 60 giây · Ghi chuỗi nhân điểm!
          </div>
          <p style={{ color: "#cbbba8", fontSize: 13.5, margin: "0 auto 18px", maxWidth: 440, lineHeight: 1.6 }}>
            Trả lời nhanh phép tính & hóa đơn cà phê. Mỗi chuỗi 5 câu đúng liên tiếp được thưởng thêm <strong>+3 giây</strong> và nhân hệ số điểm lên đến <strong>×5</strong>!
          </p>
          <button type="button" className="game-btn is-gold" onClick={() => start(diff)}>
            Bắt đầu thử thách 60s →
          </button>
        </div>
      ) : phase === "done" ? (
        <div className="math-question-card" role="status">
          <span className="math-question-context">Hết giờ!</span>
          <div className="math-question-expr" style={{ marginBottom: 10 }}>{score} điểm</div>
          <p style={{ color: "#cbbba8", fontSize: 14, margin: "0 0 18px" }}>
            Đúng <strong>{correctCount}/{totalAnswered}</strong> câu ({accuracy}%) · Kỷ lục: <strong>{Math.max(bestScore, score)}</strong>
          </p>
          <button type="button" className="game-btn is-gold" onClick={() => start(diff)}>
            Chơi lại ngay
          </button>
        </div>
      ) : (
        <>
          <div className="math-question-card">
            <span className="math-question-context">{question.context}</span>
            <div className="math-question-expr">{question.expr}</div>
          </div>

          <div className="math-options-grid">
            {question.options.map((opt) => {
              const cls = feedback
                ? opt === question.answer
                  ? " is-correct"
                  : opt === feedback.picked
                    ? " is-wrong"
                    : ""
                : "";
              return (
                <button
                  key={opt}
                  type="button"
                  disabled={Boolean(feedback)}
                  className={`math-option-btn${cls}`}
                  onClick={() => handleAnswer(opt)}
                >
                  {question.isK ? `${opt}k` : opt}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
