/** משחק נחש ההמבורגר מוצג רק להזמנות מעל סכום זה */
export const SNAKE_GAME_MIN_ORDER_TOTAL_NIS = 200;

/** קופון הפרס: אחוז מעלות ההזמנה לשימוש בהזמנה הבאה */
export const SNAKE_PRIZE_PERCENT = 20;

/** יעד ניקוד האתגר. זמנית 5 לבדיקה — להחזיר ל־40 אחרי הבדיקה */
export const SNAKE_CHALLENGE_SCORE = 5;

/**
 * @param {unknown} total
 * @returns {number}
 */
export function snakePrizeValueNis(total) {
  const n = Number(total);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round((n * SNAKE_PRIZE_PERCENT) / 100);
}

/**
 * @param {unknown} total
 * @returns {boolean}
 */
export function isSnakeGameOrderEligible(total) {
  const n = Number(total);
  return Number.isFinite(n) && n > SNAKE_GAME_MIN_ORDER_TOTAL_NIS;
}

/**
 * משחק מותר רק אחרי אישור המטבח (בהכנה / מוכנה / נמסרה).
 * @param {unknown} status
 * @returns {boolean}
 */
export function isSnakeGamePlayAllowed(status) {
  const s = String(status || "");
  return s === "preparing" || s === "ready" || s === "delivered";
}

/**
 * הזמנה שנדחתה או בוטלה — לא מציגים את המשחק בכלל.
 * @param {unknown} status
 * @returns {boolean}
 */
export function isSnakeGameHiddenForStatus(status) {
  const s = String(status || "");
  return s === "rejected" || s === "cancelled";
}
