/** משחק נחש ההמבורגר מוצג רק להזמנות מעל סכום זה */
export const SNAKE_GAME_MIN_ORDER_TOTAL_NIS = 50;

/** קופון הפרס: אחוז הנחה על ההזמנה הבאה שבה מממשים את הקופון */
export const SNAKE_PRIZE_PERCENT = 20;

/** יעד ניקוד האתגר */
export const SNAKE_CHALLENGE_SCORE = 40;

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
