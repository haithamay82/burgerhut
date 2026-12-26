import { generatePercentCoupon } from "@/lib/coupon";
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
} from "@/utils/snakeGameEligibility";

/**
 * @param {object | null | undefined} coupon
 */
export function publicSnakePrizeCoupon(coupon) {
  if (!coupon || typeof coupon !== "object") return null;
  const code = String(coupon.code || "").trim().toUpperCase();
  if (!code) return null;
  return {
    code,
    value: Number(coupon.value) || 0,
    percentage: Number(coupon.percentage) || SNAKE_PRIZE_PERCENT,
    discountMode: "percent",
    expiresAt: Number(coupon.expiresAt) || 0,
    used: Boolean(coupon.used),
    baseAmount: 0,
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
 * יוצר קופון 20% על ההזמנה הבאה, פעם אחת להזמנה שאושרה.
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

  const existingCode = await readSnakePrizeCode(on);
  if (existingCode) {
    const existing = await readCouponByCode(existingCode);
    if (existing) {
      if (
        String(existing.discountMode || "") !== "percent" ||
        Number(existing.percentage) !== SNAKE_PRIZE_PERCENT
      ) {
        const patched = {
          ...existing,
          discountMode: "percent",
          percentage: SNAKE_PRIZE_PERCENT,
          source: "snake_challenge",
          value: 0,
          baseAmount: 0,
        };
        await writeCoupon(patched);
        return {
          ok: true,
          coupon: publicSnakePrizeCoupon(patched),
          created: false,
        };
      }
      return {
        ok: true,
        coupon: publicSnakePrizeCoupon(existing),
        created: false,
      };
    }
  }

  const coupon = generatePercentCoupon({
    orderId: String(order.id || ""),
    sourceOrderNumber: on,
    percentage: SNAKE_PRIZE_PERCENT,
    source: "snake_challenge",
  });
  if (!coupon) return { ok: false, error: "coupon_create_failed" };

  await writeCoupon(coupon);
  await writeSnakePrizeCode(on, coupon.code, coupon.expiresAt);
  return {
    ok: true,
    coupon: publicSnakePrizeCoupon(coupon),
    created: true,
  };
}
