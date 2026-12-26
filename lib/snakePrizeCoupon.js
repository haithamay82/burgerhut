import { generateCoupon, MIN_COUPON_DISPLAY_VALUE_NIS } from "@/lib/coupon";
import {
  readCouponByCode,
  readSnakePrizeCode,
  writeCoupon,
  writeSnakePrizeCode,
} from "@/lib/couponStore";
import { findOrderByOrderNumber } from "@/lib/ordersStore";
import { resolveFulfillment } from "@/utils/orderFulfillment";
import {
  isSnakeGameOrderEligible,
  isSnakeGamePlayAllowed,
  SNAKE_PRIZE_PERCENT,
  snakePrizeValueNis,
} from "@/utils/snakeGameEligibility";

/**
 * @param {object | null | undefined} coupon
 */
export function publicSnakePrizeCoupon(coupon) {
  if (!coupon || typeof coupon !== "object") return null;
  const value = Number(coupon.value);
  if (!Number.isFinite(value)) return null;
  return {
    code: String(coupon.code || "").trim().toUpperCase(),
    value,
    percentage: Number(coupon.percentage) || SNAKE_PRIZE_PERCENT,
    expiresAt: Number(coupon.expiresAt) || 0,
    used: Boolean(coupon.used),
    baseAmount: Number(coupon.baseAmount) || 0,
  };
}

/**
 * קופון קיים להזמנה, בלי ליצור חדש.
 * @param {string | number} orderNumber
 */
export async function getSnakePrizeCoupon(orderNumber) {
  const code = await readSnakePrizeCode(orderNumber);
  if (!code) return null;
  const coupon = await readCouponByCode(code);
  return publicSnakePrizeCoupon(coupon);
}

/**
 * יוצר קופון של 20% מעלות ההזמנה, פעם אחת להזמנה שאושרה.
 * @param {string | number} orderNumber
 */
export async function issueSnakePrizeCoupon(orderNumber) {
  const on = String(orderNumber || "").trim();
  if (!/^\d{3,8}$/.test(on)) {
    return { ok: false, error: "invalid_order_number" };
  }

  const order = await findOrderByOrderNumber(on);
  if (!order) return { ok: false, error: "not_found" };

  const fulfillment = resolveFulfillment(order);
  if (!isSnakeGamePlayAllowed(fulfillment.status)) {
    return { ok: false, error: "not_approved" };
  }
  if (!isSnakeGameOrderEligible(order.total)) {
    return { ok: false, error: "order_too_small" };
  }

  const existing = await getSnakePrizeCoupon(on);
  if (existing?.code) {
    return { ok: true, coupon: existing, created: false };
  }

  const value = snakePrizeValueNis(order.total);
  if (value < MIN_COUPON_DISPLAY_VALUE_NIS) {
    return { ok: false, error: "value_too_small" };
  }

  const coupon = generateCoupon({
    orderId: String(order.id || ""),
    sourceOrderNumber: on,
    amount: Number(order.total) || 0,
    percentage: SNAKE_PRIZE_PERCENT,
  });
  if (!coupon) return { ok: false, error: "value_too_small" };
  coupon.source = "snake_challenge";

  await writeCoupon(coupon);
  await writeSnakePrizeCode(on, coupon.code, coupon.expiresAt);
  return {
    ok: true,
    coupon: publicSnakePrizeCoupon(coupon),
    created: true,
  };
}
