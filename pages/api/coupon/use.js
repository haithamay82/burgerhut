import { readCouponByCode, writeCoupon } from "@/lib/couponStore";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "method_not_allowed" });
  }

  const body = req.body || {};
  const code = String(body.code || "").trim().toUpperCase();
  if (!code) return res.status(400).json({ ok: false, error: "missing_code" });
  const usedForOrder =
    body.orderNumber !== undefined && body.orderNumber !== null
      ? String(body.orderNumber).trim()
      : "";

  try {
    const coupon = await readCouponByCode(code);
    if (!coupon) return res.status(404).json({ ok: false, error: "invalid" });
    if (coupon.used) return res.status(400).json({ ok: false, error: "already_used" });
    if (Date.now() > Number(coupon.expiresAt || 0)) {
      return res.status(400).json({ ok: false, error: "expired" });
    }
    const next = {
      ...coupon,
      used: true,
      usedAt: Date.now(),
    };
    if (usedForOrder) {
      next.usedByOrderNumber = usedForOrder;
    }
    await writeCoupon(next);
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(500).json({
      ok: false,
      error: "coupon_use_failed",
      message: e instanceof Error ? e.message : "unknown",
    });
  }
}
