/** מתחת לסכום זה לא יוצרים / לא מחזירים קופון ללקוח */
export const MIN_COUPON_DISPLAY_VALUE_NIS = 2;

export function generateCoupon({
  orderId,
  sourceOrderNumber,
  amount,
  percentage,
}) {
  const safeAmount = Number(amount) || 0;
  const safePct = Number(percentage) || 0;
  const value = Math.round((safeAmount * safePct) / 100);
  if (!Number.isFinite(value) || value < MIN_COUPON_DISPLAY_VALUE_NIS) {
    return null;
  }
  const code = "BH" + Math.random().toString(36).substring(2, 8).toUpperCase();
  const now = Date.now();
  const srcOn =
    sourceOrderNumber != null && String(sourceOrderNumber).trim() !== ""
      ? String(sourceOrderNumber).trim()
      : "";

  return {
    code,
    value,
    percentage: safePct,
    orderId: String(orderId || ""),
    sourceOrderNumber: srcOn,
    baseAmount: safeAmount,
    used: false,
    createdAt: now,
    expiresAt: now + 1000 * 60 * 60 * 24 * 30, // 30 days
  };
}

/**
 * קופון אחוזים: ההנחה מחושבת לפי סכום ההזמנה שבה מממשים אותו.
 * @param {object | null | undefined} coupon
 */
export function isPercentDiscountCoupon(coupon) {
  if (!coupon || typeof coupon !== "object") return false;
  if (String(coupon.discountMode || "") === "percent") return true;
  return String(coupon.source || "") === "snake_challenge";
}

/**
 * @param {{
 *   orderId?: unknown,
 *   sourceOrderNumber?: unknown,
 *   percentage?: unknown,
 *   source?: unknown,
 * }} p
 */
export function generatePercentCoupon(p) {
  const safePct = Number(p?.percentage) || 0;
  if (!Number.isFinite(safePct) || safePct <= 0) return null;
  const code = "BH" + Math.random().toString(36).substring(2, 8).toUpperCase();
  const now = Date.now();
  const srcOn =
    p?.sourceOrderNumber != null && String(p.sourceOrderNumber).trim() !== ""
      ? String(p.sourceOrderNumber).trim()
      : "";
  return {
    code,
    value: 0,
    percentage: safePct,
    discountMode: "percent",
    orderId: String(p?.orderId || ""),
    sourceOrderNumber: srcOn,
    baseAmount: 0,
    source: p?.source != null ? String(p.source) : "",
    used: false,
    createdAt: now,
    expiresAt: now + 1000 * 60 * 60 * 24 * 30,
  };
}

/**
 * @param {object | null | undefined} coupon
 * @param {unknown} orderTotal
 */
export function couponDiscountNisForTotal(coupon, orderTotal) {
  const total = Number(orderTotal);
  if (!coupon || !Number.isFinite(total) || total <= 0) return 0;
  if (isPercentDiscountCoupon(coupon)) {
    const pct = Number(coupon.percentage) || 0;
    if (!Number.isFinite(pct) || pct <= 0) return 0;
    return Math.max(0, Math.min(total, Math.round((total * pct) / 100)));
  }
  const value = Number(coupon.value);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.max(0, Math.min(total, value));
}
