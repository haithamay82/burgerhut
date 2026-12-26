import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "@/contexts/LocaleContext";
import {
  SNAKE_CHALLENGE_SCORE,
  SNAKE_PRIZE_PERCENT,
  snakePrizeValueNis,
} from "@/utils/snakeGameEligibility";

const COLS = 14;
const ROWS = 14;
const TICK_MS = 160;
/** אורך מינימלי: ראש + 3 חלקים */
const MIN_LEN = 4;
const CHALLENGE_SCORE = SNAKE_CHALLENGE_SCORE;

const DIRS = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  w: { x: 0, y: -1 },
  s: { x: 0, y: 1 },
  a: { x: -1, y: 0 },
  d: { x: 1, y: 0 },
};

let snakeAudioCtx = null;

function getSnakeAudioCtx() {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!snakeAudioCtx || snakeAudioCtx.state === "closed") {
    snakeAudioCtx = new AC();
  }
  return snakeAudioCtx;
}

function playSnakeTone({ freq, duration = 0.12, type = "sine", gain = 0.08 }) {
  const ctx = getSnakeAudioCtx();
  if (!ctx) return;
  const run = () => {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  };
  if (ctx.state === "suspended") {
    void ctx.resume().then(run).catch(() => {});
  } else {
    run();
  }
}

function playEatSound() {
  playSnakeTone({ freq: 660, duration: 0.09, type: "square", gain: 0.07 });
  window.setTimeout(() => {
    playSnakeTone({ freq: 880, duration: 0.1, type: "square", gain: 0.06 });
  }, 70);
}

function playShrinkSound() {
  playSnakeTone({ freq: 320, duration: 0.14, type: "sawtooth", gain: 0.06 });
  window.setTimeout(() => {
    playSnakeTone({ freq: 180, duration: 0.18, type: "triangle", gain: 0.05 });
  }, 90);
}

function playWinSound() {
  playSnakeTone({ freq: 523, duration: 0.12, type: "sine", gain: 0.08 });
  window.setTimeout(
    () => playSnakeTone({ freq: 659, duration: 0.12, type: "sine", gain: 0.08 }),
    100
  );
  window.setTimeout(
    () => playSnakeTone({ freq: 784, duration: 0.18, type: "sine", gain: 0.09 }),
    200
  );
}

function keyOf(cell) {
  return `${cell.x},${cell.y}`;
}

function randomEmptyCell(snake) {
  const occupied = new Set(snake.map(keyOf));
  const free = [];
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      const cell = { x, y };
      if (!occupied.has(keyOf(cell))) free.push(cell);
    }
  }
  if (!free.length) return { x: 0, y: 0 };
  return free[Math.floor(Math.random() * free.length)];
}

function initialState() {
  const midX = Math.floor(COLS / 2);
  const midY = Math.floor(ROWS / 2);
  /** ראש + 3 חלקי גוף */
  const snake = [
    { x: midX, y: midY },
    { x: midX - 1, y: midY },
    { x: midX - 2, y: midY },
    { x: midX - 3, y: midY },
  ];
  return {
    snake,
    dir: { x: 1, y: 0 },
    pendingDir: { x: 1, y: 0 },
    food: randomEmptyCell(snake),
    score: 0,
    best: 0,
    running: false,
    challengeReported: false,
    winShown: false,
  };
}

/**
 * משחק נחש שאוכל המבורגר — להמתנה בזמן הכנת הזמנה.
 */
export default function BurgerSnakeGame({
  className = "",
  playEnabled = true,
  orderNumber = "",
  orderTotal = null,
}) {
  const { t, locale } = useLocale();
  const stateRef = useRef(initialState());
  const playEnabledRef = useRef(playEnabled);
  playEnabledRef.current = playEnabled;
  const prizeRequestRef = useRef(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [running, setRunning] = useState(false);
  const [frame, setFrame] = useState(0);
  const [winners, setWinners] = useState(null);
  const [showWin, setShowWin] = useState(false);
  const [prizeCoupon, setPrizeCoupon] = useState(null);
  const [prizeLoading, setPrizeLoading] = useState(false);
  const [prizeError, setPrizeError] = useState(false);
  const [copied, setCopied] = useState(false);
  const boardRef = useRef(null);
  const prizeValue = snakePrizeValueNis(orderTotal);
  const orderOn = String(orderNumber || "").trim();

  const bump = useCallback(() => setFrame((n) => n + 1), []);

  const setDir = useCallback((next) => {
    const cur = stateRef.current.dir;
    if (cur.x + next.x === 0 && cur.y + next.y === 0) return;
    stateRef.current.pendingDir = next;
  }, []);

  const applyPrizePayload = useCallback((d) => {
    if (Number.isFinite(Number(d?.winners))) {
      setWinners(Number(d.winners));
    }
    const coupon = d?.coupon;
    if (coupon && String(coupon.code || "").trim()) {
      setPrizeCoupon({
        code: String(coupon.code).trim().toUpperCase(),
        value: Number(coupon.value) || 0,
        percentage: Number(coupon.percentage) || SNAKE_PRIZE_PERCENT,
        expiresAt: Number(coupon.expiresAt) || 0,
        used: Boolean(coupon.used),
      });
      setPrizeError(false);
      return true;
    }
    return false;
  }, []);

  const reportChallengeWin = useCallback(async () => {
    if (!orderOn || prizeRequestRef.current) return;
    prizeRequestRef.current = true;
    setPrizeLoading(true);
    setPrizeError(false);
    try {
      const r = await fetch("/api/snake-challenge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ score: CHALLENGE_SCORE, orderNumber: orderOn }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !applyPrizePayload(d)) {
        setPrizeError(true);
      }
    } catch {
      setPrizeError(true);
    }
    prizeRequestRef.current = false;
    setPrizeLoading(false);
  }, [applyPrizePayload, orderOn]);

  const copyPrizeCode = useCallback(async () => {
    const code = String(prizeCoupon?.code || "").trim();
    if (!code || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  }, [prizeCoupon?.code]);

  const formatPrizeDate = useCallback(
    (ts) => {
      const d = new Date(Number(ts) || Date.now());
      const intlLocale = locale === "ar" ? "ar-EG" : "he-IL";
      return new Intl.DateTimeFormat(intlLocale, {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
      }).format(d);
    },
    [locale]
  );

  const start = useCallback(() => {
    if (!playEnabledRef.current) return;
    const next = initialState();
    next.best = stateRef.current.best;
    next.running = true;
    stateRef.current = next;
    setScore(0);
    setBest(next.best);
    setShowWin(false);
    setRunning(true);
    bump();
  }, [bump]);

  const pauseToggle = useCallback(() => {
    if (!playEnabledRef.current) return;
    const s = stateRef.current;
    if (!s.snake.length) return;
    s.running = !s.running;
    setRunning(s.running);
  }, []);

  useEffect(() => {
    if (playEnabled) return;
    const s = stateRef.current;
    if (!s.running) return;
    s.running = false;
    setRunning(false);
  }, [playEnabled]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const qs = orderOn
          ? `?on=${encodeURIComponent(orderOn)}`
          : "";
        const r = await fetch(`/api/snake-challenge${qs}`, { cache: "no-store" });
        const d = await r.json().catch(() => ({}));
        if (!cancelled && r.ok) {
          applyPrizePayload(d);
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyPrizePayload, orderOn]);

  useEffect(() => {
    const onKey = (e) => {
      const dir = DIRS[e.key] || DIRS[String(e.key || "").toLowerCase()];
      if (!dir) return;
      e.preventDefault();
      if (!playEnabledRef.current) return;
      if (!stateRef.current.running) {
        stateRef.current.running = true;
        setRunning(true);
      }
      setDir(dir);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setDir]);

  useEffect(() => {
    const id = window.setInterval(() => {
      const s = stateRef.current;
      if (!playEnabledRef.current || !s.running) return;

      s.dir = s.pendingDir;
      const head = s.snake[0];
      const nx = (head.x + s.dir.x + COLS) % COLS;
      const ny = (head.y + s.dir.y + ROWS) % ROWS;
      const nextHead = { x: nx, y: ny };

      const hitSelf = s.snake.some(
        (seg, i) => i > 0 && seg.x === nextHead.x && seg.y === nextHead.y
      );

      let body = s.snake;
      if (hitSelf) {
        playShrinkSound();
        const prevLen = body.length;
        const shrinkTo = Math.max(MIN_LEN, Math.ceil(prevLen / 2));
        const lost = Math.max(0, prevLen - shrinkTo);
        s.snake = [nextHead, ...body.slice(0, shrinkTo - 1)];
        if (lost > 0) {
          s.score = Math.max(0, s.score - lost);
          setScore(s.score);
        }
        bump();
        return;
      }

      const ate = nextHead.x === s.food.x && nextHead.y === s.food.y;
      if (ate) {
        playEatSound();
        s.snake = [nextHead, ...body];
        s.score += 1;
        if (s.score > s.best) s.best = s.score;
        s.food = randomEmptyCell(s.snake);
        setScore(s.score);
        setBest(s.best);
        if (s.score >= CHALLENGE_SCORE && !s.winShown) {
          s.winShown = true;
          s.running = false;
          setRunning(false);
          setShowWin(true);
          playWinSound();
          void reportChallengeWin();
        }
      } else {
        s.snake = [nextHead, ...body.slice(0, body.length - 1)];
      }
      bump();
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [bump, reportChallengeWin]);

  void frame;
  const { snake, food } = stateRef.current;
  const snakeSet = new Set(snake.map(keyOf));
  const headKey = snake[0] ? keyOf(snake[0]) : "";

  return (
    <section
      className={`bh-keep-dark w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900/70 p-3 text-center ${className}`}
      dir="rtl"
      aria-label={t("snake.title")}
    >
      <p className="text-[13px] font-semibold text-gray-400">{t("snake.title")}</p>
      <p className="mt-1 text-[13px] leading-snug text-gray-500">
        {t("snake.hint")}
      </p>
      <p className="mt-2 rounded-lg border border-amber-700/40 bg-amber-950/30 px-2.5 py-2 text-sm font-semibold leading-snug text-amber-100">
        {t("snake.challenge")
          .replace("{n}", String(SNAKE_CHALLENGE_SCORE))
          .replace("{pct}", String(SNAKE_PRIZE_PERCENT))
          .replace("{value}", String(prizeValue || 0))}
      </p>
      <div className="mt-2 flex flex-col items-center gap-1 text-sm">
        <div className="flex items-center justify-center gap-4">
          <p className="font-bold text-amber-200">
            {t("snake.score").replace("{n}", String(score))}
          </p>
          <p className="text-sm text-gray-400">
            {t("snake.best").replace("{n}", String(best))}
          </p>
        </div>
        <p className="text-[13px] text-emerald-300/90">
          {t("snake.winners").replace(
            "{n}",
            winners == null ? "…" : String(winners)
          )}
        </p>
      </div>

      <div className="relative mx-auto mt-3 w-full max-w-[280px]">
        <div
          ref={boardRef}
          dir="ltr"
          className="aspect-square w-full touch-none select-none overflow-hidden rounded-xl border border-slate-700 bg-slate-950"
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${ROWS}, minmax(0, 1fr))`,
          }}
        >
          {Array.from({ length: ROWS * COLS }, (_, i) => {
            const x = i % COLS;
            const y = Math.floor(i / COLS);
            const k = `${x},${y}`;
            const isHead = k === headKey;
            const isBody = snakeSet.has(k);
            const isFood = food.x === x && food.y === y;
            return (
              <div
                key={k}
                className={`relative flex items-center justify-center overflow-visible leading-none ${
                  isHead
                    ? "bg-primary text-black"
                    : isBody
                      ? "bg-amber-500/80"
                      : "bg-transparent"
                }`}
              >
                {isFood ? (
                  <span
                    className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 text-[22px] sm:text-[26px]"
                    aria-hidden
                  >
                    🍔
                  </span>
                ) : isHead ? (
                  "●"
                ) : (
                  ""
                )}
              </div>
            );
          })}
        </div>
        {!playEnabled ? (
          <div
            className="absolute inset-0 z-20 flex items-center justify-center rounded-xl bg-slate-950/90 p-3"
            role="status"
          >
            <p className="text-sm font-semibold leading-snug text-amber-100">
              {t("snake.lockedPending")}
            </p>
          </div>
        ) : showWin ? (
          <div
            className="absolute inset-0 z-20 flex items-center justify-center rounded-xl bg-slate-950/90 p-3"
            role="status"
          >
            <div className="space-y-2 text-center">
              <p className="text-sm font-extrabold text-primary">
                {t("snake.winTitle")}
              </p>
              {prizeCoupon ? (
                <>
                  <p className="text-sm font-semibold leading-snug text-amber-100">
                    {t("snake.winBody")
                      .replace("{value}", String(prizeCoupon.value || 0))
                      .replace(
                        "{pct}",
                        String(prizeCoupon.percentage || SNAKE_PRIZE_PERCENT)
                      )}
                  </p>
                  <p className="text-lg font-extrabold tracking-wide text-white">
                    {prizeCoupon.code}
                  </p>
                  {prizeCoupon.expiresAt ? (
                    <p className="text-xs text-slate-200">
                      {t("snake.winExpiry").replace(
                        "{date}",
                        formatPrizeDate(prizeCoupon.expiresAt)
                      )}
                    </p>
                  ) : null}
                  {prizeCoupon.used ? (
                    <p className="text-xs font-semibold text-amber-200">
                      {t("snake.prizeUsed")}
                    </p>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void copyPrizeCode()}
                    className="inline-flex w-full items-center justify-center rounded-full border border-emerald-400/50 bg-emerald-900/50 px-3 py-2 text-sm font-extrabold text-emerald-100"
                  >
                    {copied ? t("snake.winCopied") : t("snake.winCopy")}
                  </button>
                </>
              ) : prizeError ? (
                <>
                  <p className="text-sm font-semibold leading-snug text-amber-100">
                    {t("snake.winError")}
                  </p>
                  <button
                    type="button"
                    onClick={() => void reportChallengeWin()}
                    className="inline-flex w-full items-center justify-center rounded-full border border-primary/50 bg-primary/20 px-3 py-2 text-sm font-extrabold text-primary"
                  >
                    {t("snake.winRetry")}
                  </button>
                </>
              ) : (
                <p
                  className="text-sm font-semibold text-amber-100"
                  aria-busy={prizeLoading}
                >
                  {t("snake.winLoading")}
                </p>
              )}
              <button
                type="button"
                onClick={() => setShowWin(false)}
                className="inline-flex w-full items-center justify-center rounded-full border border-slate-500 bg-slate-800 px-3 py-2 text-sm font-semibold text-gray-100"
              >
                {t("snake.winClose")}
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {prizeCoupon && !showWin ? (
        <div className="mx-auto mt-3 w-full max-w-[280px] rounded-xl border border-emerald-400/40 bg-emerald-950/40 px-3 py-2 text-center">
          <p className="text-sm font-extrabold text-emerald-100">
            {t("snake.prizeReady")}
          </p>
          <p className="mt-1 text-sm font-semibold text-amber-100">
            {t("snake.winBody")
              .replace("{value}", String(prizeCoupon.value || 0))
              .replace(
                "{pct}",
                String(prizeCoupon.percentage || SNAKE_PRIZE_PERCENT)
              )}
          </p>
          <p className="mt-1 text-lg font-extrabold tracking-wide text-white">
            {prizeCoupon.code}
          </p>
          {prizeCoupon.expiresAt ? (
            <p className="text-xs text-slate-200">
              {t("snake.winExpiry").replace(
                "{date}",
                formatPrizeDate(prizeCoupon.expiresAt)
              )}
            </p>
          ) : null}
          {prizeCoupon.used ? (
            <p className="mt-1 text-xs font-semibold text-amber-200">
              {t("snake.prizeUsed")}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => void copyPrizeCode()}
            className="mt-2 inline-flex w-full items-center justify-center rounded-full border border-emerald-400/50 bg-emerald-900/50 px-3 py-2 text-sm font-extrabold text-emerald-100"
          >
            {copied ? t("snake.winCopied") : t("snake.winCopy")}
          </button>
        </div>
      ) : null}

      <div
        className="mx-auto mt-3 flex w-full max-w-[280px] items-center justify-between gap-3"
        dir="ltr"
      >
        <button
          type="button"
          onClick={start}
          disabled={!playEnabled}
          className="rounded-lg border border-primary/50 bg-primary/15 px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/25 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {!running && score === 0 ? t("snake.play") : t("snake.restart")}
        </button>
        <button
          type="button"
          onClick={pauseToggle}
          disabled={!playEnabled || (!running && score === 0)}
          className="rounded-lg border border-slate-600 bg-slate-800/80 px-3 py-2 text-sm font-semibold text-gray-100 hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {running ? t("snake.pause") : t("snake.resume")}
        </button>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1.5 justify-items-center" dir="ltr">
        <span />
        <button
          type="button"
          aria-label={t("snake.up")}
          disabled={!playEnabled}
          onClick={() => {
            if (!playEnabledRef.current) return;
            if (!stateRef.current.running) {
              stateRef.current.running = true;
              setRunning(true);
            }
            setDir({ x: 0, y: -1 });
          }}
          className="h-[2.75rem] w-[3.3rem] rounded-lg border border-slate-600 bg-slate-800 text-xl text-gray-100 active:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          ▲
        </button>
        <span />
        <button
          type="button"
          aria-label={t("snake.left")}
          disabled={!playEnabled}
          onClick={() => {
            if (!playEnabledRef.current) return;
            if (!stateRef.current.running) {
              stateRef.current.running = true;
              setRunning(true);
            }
            setDir({ x: -1, y: 0 });
          }}
          className="h-[2.75rem] w-[3.3rem] rounded-lg border border-slate-600 bg-slate-800 text-xl text-gray-100 active:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          ◀
        </button>
        <button
          type="button"
          aria-label={t("snake.down")}
          disabled={!playEnabled}
          onClick={() => {
            if (!playEnabledRef.current) return;
            if (!stateRef.current.running) {
              stateRef.current.running = true;
              setRunning(true);
            }
            setDir({ x: 0, y: 1 });
          }}
          className="h-[2.75rem] w-[3.3rem] rounded-lg border border-slate-600 bg-slate-800 text-xl text-gray-100 active:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          ▼
        </button>
        <button
          type="button"
          aria-label={t("snake.right")}
          disabled={!playEnabled}
          onClick={() => {
            if (!playEnabledRef.current) return;
            if (!stateRef.current.running) {
              stateRef.current.running = true;
              setRunning(true);
            }
            setDir({ x: 1, y: 0 });
          }}
          className="h-[2.75rem] w-[3.3rem] rounded-lg border border-slate-600 bg-slate-800 text-xl text-gray-100 active:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          ▶
        </button>
      </div>
    </section>
  );
}
