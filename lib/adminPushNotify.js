import webpush from "web-push";
import {
  listAdminPushSubscriptions,
  removeAdminPushSubscriptionByEndpoint,
  saveAdminPushLastResult,
} from "@/lib/adminPushSubscriptions";
import { getTranslator } from "@/utils/i18n";
import { formatIls } from "@/utils/cartMoney";
import { buildOrderItemsHeadlinesPlain } from "@/utils/whatsapp";
import { buildAdminKitchenPrepPlainSuffix } from "@/utils/adminKitchenPrepAppend";

let vapidReady = false;

function ensureWebPushConfigured() {
  if (vapidReady) return true;
  const pub = String(process.env.VAPID_PUBLIC_KEY || "").trim();
  const priv = String(process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject = String(
    process.env.VAPID_SUBJECT || "mailto:admin@burgerhut.local"
  ).trim();
  if (!pub || !priv) return false;
  try {
    webpush.setVapidDetails(subject, pub, priv);
    vapidReady = true;
    return true;
  } catch {
    return false;
  }
}

const PUSH_SEND_CONCURRENCY = 25;
const ADMIN_PUSH_BODY_MAX_CHARS = 3800;
const PUSH_SEND_ATTEMPTS = 3;

function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** כשל רשת / עומס — שווה ניסיון נוסף. מנוי מת אינו חוזר. */
function isRetryablePushError(error) {
  const status = Number(error?.statusCode);
  if (!Number.isFinite(status) || status <= 0) return true;
  return status === 408 || status === 429 || status >= 500;
}

/** @param {number} status */
export function isStalePushSubscriptionError(status) {
  return status === 404 || status === 410 || status === 401 || status === 403;
}

/**
 * @param {string} payload JSON
 * @param {string} [kind]
 * @returns {Promise<{ ok: true, sent: number, failed: number, removed: number, retried: number } | { ok: false, error: string }>}
 */
async function broadcastAdminPushPayload(payload, kind = "order") {
  if (!ensureWebPushConfigured()) {
    return { ok: false, error: "vapid_not_configured" };
  }
  const subs = await listAdminPushSubscriptions();
  if (!subs.length) {
    return { ok: false, error: "no_subscriptions" };
  }

  const sendOne = async (sub) => {
    let retried = 0;
    for (let attempt = 0; attempt < PUSH_SEND_ATTEMPTS; attempt += 1) {
      try {
        await webpush.sendNotification(sub, payload, {
          TTL: 3600,
          urgency: "high",
        });
        return { sent: 1, failed: 0, removed: 0, retried };
      } catch (e) {
        const status = Number(e?.statusCode);
        if (isStalePushSubscriptionError(status)) {
          const ep = String(sub?.endpoint || "").slice(0, 72);
          console.warn(
            "[adminPush] stale subscription",
            status,
            ep || "(no endpoint)"
          );
          await removeAdminPushSubscriptionByEndpoint(sub?.endpoint);
          return { sent: 0, failed: 1, removed: 1, retried };
        }
        const canRetry =
          isRetryablePushError(e) && attempt < PUSH_SEND_ATTEMPTS - 1;
        if (canRetry) {
          retried += 1;
          await wait(250 * (attempt + 1));
          continue;
        }
        const ep = String(sub?.endpoint || "").slice(0, 72);
        console.warn(
          "[adminPush] send failed",
          Number.isFinite(status) && status > 0 ? status : "?",
          e?.message || e,
          ep || "(no endpoint)"
        );
        return { sent: 0, failed: 1, removed: 0, retried };
      }
    }
    return { sent: 0, failed: 1, removed: 0, retried };
  };

  let sent = 0;
  let failed = 0;
  let removed = 0;
  let retried = 0;
  for (let i = 0; i < subs.length; i += PUSH_SEND_CONCURRENCY) {
    const chunk = subs.slice(i, i + PUSH_SEND_CONCURRENCY);
    const results = await Promise.all(chunk.map((sub) => sendOne(sub)));
    for (const row of results) {
      sent += row.sent;
      failed += row.failed;
      removed += row.removed;
      retried += row.retried;
    }
  }

  const summary = { sent, failed, removed, retried };
  await saveAdminPushLastResult({ ...summary, kind, at: Date.now() });
  return { ok: true, ...summary };
}

/** @returns {Promise<{ ok: true, sent: number, failed: number, removed: number } | { ok: false, error: string }>} */
export async function sendAdminTestPush() {
  const payload = JSON.stringify({
    title: "בדיקת Push — Burger Hut",
    body: "אם קיבלתם את זה — ההתראות עובדות.",
    url: "/admin/orders",
    tag: `bh-push-test-${Date.now()}`,
    sentAt: Date.now(),
  });
  return broadcastAdminPushPayload(payload, "test");
}

/**
 * שליחת Web Push לכל המנויים (מנהלים) — אחרי הזמנה חדשה.
 * לא זורק חוץ. חייב להסתיים לפני סיום ה-handler ב-serverless (Vercel), אחרת השליחה נקטעת.
 * @param {{ orderNumber?: number|string, couponCode?: string, couponDiscountNis?: number|string, items?: unknown[] }} p
 */
export async function broadcastNewOrderToAdmins(p) {
  const tr = getTranslator("he");
  const num = p?.orderNumber != null ? String(p.orderNumber).trim() : "";
  const disc = Number(p?.couponDiscountNis);
  const code = String(p?.couponCode || "").trim().toUpperCase();
  let body = tr("admin.newOrderNotifyBodyNoNum");
  if (Number.isFinite(disc) && disc > 0) {
    body += tr("admin.newOrderNotifyCouponDiscount").replace(
      "{amount}",
      formatIls(disc)
    );
  }
  if (code) {
    body += tr("admin.newOrderNotifyCouponCode").replace("{code}", code);
  }
  const itemsPlain =
    Array.isArray(p?.items) && p.items.length
      ? buildOrderItemsHeadlinesPlain(p.items, "he")
      : "";
  if (itemsPlain) {
    body += `\n\n${itemsPlain}`;
  }
  body += buildAdminKitchenPrepPlainSuffix(tr, p?.items, "he");
  if (body.length > ADMIN_PUSH_BODY_MAX_CHARS) {
    body = `${body.slice(0, ADMIN_PUSH_BODY_MAX_CHARS - 1)}…`;
  }
  const payload = JSON.stringify({
    title: "הזמנה חדשה — Burger Hut",
    body,
    url: "/admin/orders?kitchenRing=1",
    tag: num ? `bh-order-${num}` : `bh-order-${Date.now()}`,
    kind: "new_order",
    renotify: true,
    requireInteraction: true,
    vibrate: [300, 120, 300, 120, 500],
    sentAt: Date.now(),
  });

  const result = await broadcastAdminPushPayload(payload, "order");
  if (!result.ok) {
    if (result.error === "vapid_not_configured") {
      console.warn("[adminPush] skip: VAPID not configured");
    } else if (result.error === "no_subscriptions") {
      console.warn("[adminPush] skip: no subscriptions");
    }
  }
  return result;
}

/**
 * התראת מנהל/עובד כשלקוח ביטל הזמנת מזומן.
 * @param {{ orderNumber?: number|string }} p
 */
export async function broadcastCustomerCancelledOrderToAdmins(p) {
  const num = p?.orderNumber != null ? String(p.orderNumber).trim() : "";
  const body = "הלקוח ביטל הזמנה";
  const payload = JSON.stringify({
    title: "הזמנה בוטלה — Burger Hut",
    body,
    url: "/admin/orders",
    tag: num ? `bh-order-cancel-${num}` : `bh-order-cancel-${Date.now()}`,
    sentAt: Date.now(),
  });
  const result = await broadcastAdminPushPayload(payload, "cancel");
  if (!result.ok) {
    if (result.error === "vapid_not_configured") {
      console.warn("[adminPush] cancel notify skip: VAPID not configured");
    } else if (result.error === "no_subscriptions") {
      console.warn("[adminPush] cancel notify skip: no subscriptions");
    }
  }
}

/**
 * תזכורת Push אחת — הזמנות ממתינות לאישור יותר מדקה (מקבץ).
 * @param {{ orderNumbers?: Array<number|string> }} p
 */
export async function broadcastPendingAcceptReminderToAdmins(p) {
  const tr = getTranslator("he");
  const nums = (Array.isArray(p?.orderNumbers) ? p.orderNumbers : [])
    .map((n) => String(n ?? "").trim())
    .filter(Boolean);
  const title = tr("admin.pendingAcceptRemindTitle");
  let body;
  if (nums.length <= 1) {
    body = tr("admin.pendingAcceptRemindBodyNoNum");
  } else {
    body = tr("admin.pendingAcceptRemindLocalBody").replace(
      "{c}",
      String(nums.length)
    );
  }
  const payload = JSON.stringify({
    title,
    body,
    url: "/admin/orders?kitchenRing=1",
    // Stable tag so concurrent devices collapse into one notification tray entry.
    tag: "bh-order-pending-reminder",
    kind: "pending_accept_reminder",
    renotify: true,
    requireInteraction: true,
    vibrate: [300, 120, 300, 120, 500],
    sentAt: Date.now(),
  });
  const result = await broadcastAdminPushPayload(payload, "reminder");
  if (!result.ok) {
    if (result.error === "vapid_not_configured") {
      console.warn("[adminPush] pending reminder skip: VAPID not configured");
    } else if (result.error === "no_subscriptions") {
      console.warn("[adminPush] pending reminder skip: no subscriptions");
    }
  }
  return result;
}

/**
 * התראת מנהל כשעובד מדווח / מעדכן שעת כניסה ויציאה.
 * @param {{ employeeName?: string, employeeId?: string, start?: string, end?: string, dayKey?: string, isUpdate?: boolean }} p
 */
export async function broadcastEmployeeHoursToAdmins(p) {
  const name = String(p?.employeeName || "").trim() || "עובד";
  const start = String(p?.start || "").trim() || "—";
  const end = String(p?.end || "").trim() || "—";
  const dayKey = String(p?.dayKey || "").trim();
  const employeeId = String(p?.employeeId || "").trim();
  const isUpdate = Boolean(p?.isUpdate);
  const title = isUpdate
    ? "עדכון שעות עובד — Burger Hut"
    : "דיווח שעות עובד — Burger Hut";
  const body = `העובד ${name} נכנס בשעה ${start} ויצא בשעה ${end}`;
  const payload = JSON.stringify({
    title,
    body,
    url: "/admin/orders",
    tag:
      employeeId && dayKey
        ? `bh-emp-hours-${employeeId}-${dayKey}`
        : `bh-emp-hours-${Date.now()}`,
    sentAt: Date.now(),
  });

  const result = await broadcastAdminPushPayload(payload, "hours");
  if (!result.ok) {
    if (result.error === "vapid_not_configured") {
      console.warn("[adminPush] employee hours skip: VAPID not configured");
    } else if (result.error === "no_subscriptions") {
      console.warn("[adminPush] employee hours skip: no subscriptions");
    }
  }
  return result;
}
