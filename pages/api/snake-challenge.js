import {
  getSnakeChallengeWinners,
  incrementSnakeChallengeWinners,
} from "@/lib/snakeChallengeStore";
import {
  getSnakePrizeCoupon,
  issueSnakePrizeCoupon,
} from "@/lib/snakePrizeCoupon";
import { SNAKE_CHALLENGE_SCORE } from "@/utils/snakeGameEligibility";

/**
 * GET  — מספר מי שצלחו את האתגר, ואם נשלח ?on= קופון קיים להזמנה
 * POST — ניקוד האתגר בהזמנה מאושרת: קופון 20% לשימוש בהזמנה הבאה
 */
export default async function handler(req, res) {
  res.setHeader(
    "Cache-Control",
    "private, no-store, no-cache, must-revalidate, max-age=0"
  );

  if (req.method === "GET") {
    const winners = await getSnakeChallengeWinners();
    const onRaw = req.query?.on;
    const on =
      typeof onRaw === "string"
        ? onRaw.trim()
        : Array.isArray(onRaw)
          ? String(onRaw[0] || "").trim()
          : "";
    const coupon = on ? await getSnakePrizeCoupon(on) : null;
    return res.status(200).json({ ok: true, winners, coupon });
  }

  if (req.method === "POST") {
    const score = Number(req.body?.score);
    const orderNumber = String(req.body?.orderNumber || "").trim();
    if (!Number.isFinite(score) || score < SNAKE_CHALLENGE_SCORE) {
      return res.status(400).json({ ok: false, error: "invalid_score" });
    }
    const issued = await issueSnakePrizeCoupon(orderNumber);
    if (!issued.ok) {
      const status = issued.error === "not_found" ? 404 : 400;
      return res.status(status).json({ ok: false, error: issued.error });
    }
    const winners = issued.created
      ? await incrementSnakeChallengeWinners()
      : await getSnakeChallengeWinners();
    return res.status(200).json({
      ok: true,
      winners,
      created: Boolean(issued.created),
      coupon: issued.coupon,
    });
  }

  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ ok: false, error: "method_not_allowed" });
}
