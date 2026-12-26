import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "@/contexts/LocaleContext";
import { formatCountdown } from "@/utils/orderFulfillment";
import {
  SNAKE_CHALLENGE_SCORE,
  SNAKE_PRIZE_PERCENT,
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

function SpinningBurgerWaitMark() {
  return (
    <div className="bh-snake-wait-stage relative mx-auto h-[8.5rem] w-[8.5rem]">
      <div
        className="bh-snake-wait-glow absolute inset-3 rounded-full bg-amber-400/25 blur-xl"
        aria-hidden
      />
      <div
        className="bh-snake-wait-ring absolute inset-0 rounded-full border-[3px] border-amber-300/20 border-t-amber-300 border-r-orange-400"
        aria-hidden
      />
      <div className="absolute inset-[14px] overflow-hidden rounded-full border border-amber-200/30 bg-black shadow-[0_0_24px_rgba(251,191,36,0.28)]">
        <img
          src="/menu/burger-160.png"
          alt=""
          className="bh-snake-wait-burger h-full w-full object-cover object-center"
        />
      </div>
    </div>
  );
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
  prepEndsAt = null,
}) {
  const { t, locale } = useLocale();
  const stateRef = useRef(initialState());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const prepEndsMs = Date.parse(String(prepEndsAt || ""));
  const hasPrepTimer = Number.isFinite(prepEndsMs);
  const remainingMs = hasPrepTimer ? Math.max(0, prepEndsMs - nowMs) : null;
  const prepExpired = remainingMs === 0;
  const canPlay = Boolean(playEnabled) && !prepExpired;
  const playEnabledRef = useRef(canPlay);
  playEnabledRef.current = canPlay;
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
  const [showUnlockCue, setShowUnlockCue] = useState(false);
  const boardRef = useRef(null);
  const wasLockedRef = useRef(!playEnabled);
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
    setNowMs(Date.now());
    if (!hasPrepTimer) return undefined;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasPrepTimer, prepEndsAt]);

  useEffect(() => {
    if (canPlay) return;
    const s = stateRef.current;
    if (!s.running) return;
    s.running = false;
    setRunning(false);
  }, [canPlay]);

  useEffect(() => {
    if (!playEnabled) {
      wasLockedRef.current = true;
      setShowUnlockCue(false);
      return undefined;
    }
    if (!wasLockedRef.current) return undefined;
    wasLockedRef.current = false;
    setShowUnlockCue(true);
    return undefined;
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
      className={`bh-keep-dark relative w-full max-w-sm overflow-hidden rounded-2xl border border-slate-700 bg-slate-900/70 p-3 text-center ${className}`}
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
          .replace("{pct}", String(SNAKE_PRIZE_PERCENT))}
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
        {remainingMs != null ? (
          <div className="mb-1 flex justify-start" dir="ltr">
            <p
              className="rounded-md border border-amber-500/40 bg-amber-950/50 px-2 py-0.5 text-[12px] font-extrabold tabular-nums text-amber-100"
              aria-label={t("snake.prepRemaining")}
            >
              {formatCountdown(remainingMs)}
            </p>
          </div>
        ) : null}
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
        {showWin ? (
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
                    {t("snake.winBody").replace(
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
            {t("snake.winBody").replace(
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
          disabled={!canPlay}
          className="rounded-lg border border-primary/50 bg-primary/15 px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/25 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {!running && score === 0 ? t("snake.play") : t("snake.restart")}
        </button>
        <button
          type="button"
          onClick={pauseToggle}
          disabled={!canPlay || (!running && score === 0)}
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
          disabled={!canPlay}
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
          disabled={!canPlay}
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
          disabled={!canPlay}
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
          disabled={!canPlay}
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

      {!playEnabled ? (
        <div
          className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/95 px-4 py-5 backdrop-blur-[3px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="snake-wait-title"
          aria-describedby="snake-wait-desc"
        >
          <div className="w-full max-w-[17.5rem] rounded-2xl border border-amber-400/35 bg-gradient-to-b from-slate-900 via-slate-950 to-black px-4 py-5 shadow-[0_18px_40px_rgba(0,0,0,0.45)]">
            <SpinningBurgerWaitMark />
            <p
              id="snake-wait-title"
              className="mt-4 text-base font-extrabold leading-snug text-amber-100"
            >
              {t("snake.lockedTitle")}
            </p>
            <p
              id="snake-wait-desc"
              className="mt-2 text-sm font-semibold leading-snug text-slate-200"
            >
              {t("snake.lockedPending")}
            </p>
            <p className="mt-3 rounded-xl border border-amber-500/30 bg-amber-950/35 px-3 py-2 text-[13px] font-semibold leading-snug text-amber-100">
              {t("snake.lockedTease")
                .replace("{n}", String(SNAKE_CHALLENGE_SCORE))
                .replace("{pct}", String(SNAKE_PRIZE_PERCENT))}
            </p>
            <div
              className="mt-3 flex items-center justify-center gap-1.5"
              aria-hidden
            >
              <span className="bh-snake-wait-dot h-1.5 w-1.5 rounded-full bg-amber-300" />
              <span
                className="bh-snake-wait-dot h-1.5 w-1.5 rounded-full bg-amber-300"
                style={{ animationDelay: "0.15s" }}
              />
              <span
                className="bh-snake-wait-dot h-1.5 w-1.5 rounded-full bg-amber-300"
                style={{ animationDelay: "0.3s" }}
              />
            </div>
          </div>
        </div>
      ) : playEnabled && prepExpired ? (
        <div
          className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/90 px-4 py-5"
          role="status"
        >
          <div className="w-full max-w-[17.5rem] rounded-2xl border border-amber-400/35 bg-slate-950 px-4 py-5 text-center">
            <p className="text-base font-extrabold leading-snug text-amber-100">
              {t("snake.timeUpTitle")}
            </p>
            <p className="mt-2 text-sm font-semibold leading-snug text-slate-200">
              {t("snake.timeUpBody")}
            </p>
          </div>
        </div>
      ) : showUnlockCue ? (
        <div
          className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/80 px-4 py-5"
          role="status"
        >
          <button
            type="button"
            onClick={() => {
              setShowUnlockCue(false);
              start();
            }}
            className="w-full max-w-[17.5rem] rounded-2xl border border-emerald-400/40 bg-gradient-to-b from-emerald-950 via-slate-950 to-black px-4 py-5 text-center shadow-[0_18px_40px_rgba(0,0,0,0.45)]"
          >
            <SpinningBurgerWaitMark />
            <p className="mt-4 text-base font-extrabold leading-snug text-emerald-100">
              {t("snake.unlockedTitle")}
            </p>
            <p className="mt-2 text-sm font-semibold leading-snug text-slate-200">
              {t("snake.unlockedBody")}
            </p>
            <span className="mt-4 inline-flex w-full items-center justify-center rounded-full bg-primary px-3 py-2 text-sm font-extrabold text-black">
              {t("snake.play")}
            </span>
          </button>
        </div>
      ) : null}
    </section>
  );
}
