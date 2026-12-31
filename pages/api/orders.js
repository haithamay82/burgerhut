import crypto from "crypto";
import {
  appendOrder,
  decorateOrderFulfillment,
  deleteOrderById,
  listOrdersForAdmin,
  markOrderDoneById,
  updateOrderFulfillmentById,
} from "@/lib/ordersStore";
import { broadcastNewOrderToAdmins } from "@/lib/adminPushNotify";
import { notifyCustomerOrderFulfillmentPush } from "@/lib/customerPushNotify";
import {
  deductPattyStockForOrder,
  getInventoryPayload,
  getUnavailableIds,
} from "@/lib/inventoryStore";
import {
  aggregatePattyCountsFromOrderItems,
  pattyDemandFitsStock,
  collectPattyAffectedLines,
  computePattyShortfalls,
} from "@/utils/burgerPattyPrep";
import { getCatalogEditor } from "@/lib/catalogStore";
import { INVENTORY_MANAGED_SALAD_IDS } from "@/utils/menuData";
import {
  allBurgerToppingIdsFromEditor,
  managedMenuProductIdsFromEditor,
} from "@/utils/mergeMenuCatalog";
import { isOrderingAllowedAt } from "@/utils/orderingHours";
import { isValidScheduledReadyAt } from "@/utils/orderFulfillment";
import { getBusinessHours } from "@/lib/businessHoursStore";
import { isManualStoreClosedNow } from "@/lib/storeCloseStore";
import { readCouponByCode, writeCoupon } from "@/lib/couponStore";
import {
  authorizeAdminOnly,
  authorizeAdminOrEmployee,
  filterOrdersForEmployeeJerusalem,
  isOrderInEmployeeWindowJerusalem,
} from "@/lib/adminAuth";

function lineProductId(line) {
  return (
    line?.productId ||
    (typeof line?.id === "string" && line.id.includes(":")
      ? line.id.split(":")[0]
      : line?.id) ||
    ""
  );
}

function sumTotal(items) {
  if (!Array.isArray(items)) return 0;
  return items.reduce((s, i) => {
    const q = Number(i.quantity) || 0;
    const p = Number(i.price) || 0;
    return s + p * q;
  }, 0);
}

function authErrorResponse(res, auth) {
  if (auth.reason === "not_configured") {
    return res.status(503).json({
      ok: false,
      error: "admin_not_configured",
      hint: "Set ADMIN_ORDERS_SECRET in .env.local or Vercel env.",
    });
  }
  if (auth.reason === "forbidden") {
    return res.status(403).json({ ok: false, error: "forbidden" });
  }
  return res.status(401).json({ ok: false, error: "unauthorized" });
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    const auth = authorizeAdminOrEmployee(req);
    if (!auth.ok) {
      return authErrorResponse(res, auth);
    }
    const allOrders = await listOrdersForAdmin();
    const scoped =
      auth.role === "employee"
        ? filterOrdersForEmployeeJerusalem(allOrders)
        : allOrders;
    const orders = scoped.map((o) => decorateOrderFulfillment(o));
    return res.status(200).json({ ok: true, orders, role: auth.role });
  }

  if (req.method === "POST") {
    const {
      customer,
      items,
      payment,
      total,
      channel,
      meta,
      couponCode,
      deferCouponConsume,
      deferAdminPush,
      scheduledReadyAt: scheduledReadyAtRaw,
    } = req.body || {};

    if (!customer || typeof customer !== "object") {
      return res.status(400).json({ ok: false, error: "invalid_customer" });
    }
    if (!Array.isArray(items) || !items.length) {
      return res.status(400).json({ ok: false, error: "empty_cart" });
    }

    const businessDays = await getBusinessHours();
    const now = new Date();
    if (!isOrderingAllowedAt(now, businessDays)) {
      return res.status(403).json({ ok: false, error: "ordering_closed" });
    }
    if (await isManualStoreClosedNow(businessDays, now)) {
      return res.status(403).json({ ok: false, error: "ordering_closed" });
    }

    let scheduledReadyAt = null;
    if (
      scheduledReadyAtRaw != null &&
      String(scheduledReadyAtRaw).trim() !== ""
    ) {
      const iso = String(scheduledReadyAtRaw).trim();
      if (!isValidScheduledReadyAt(iso, now.getTime())) {
        return res.status(400).json({ ok: false, error: "invalid_scheduled_ready" });
      }
      scheduledReadyAt = iso;
    }

    const unavailable = new Set(await getUnavailableIds());
    const editor = await getCatalogEditor();
    const managedProductIds = managedMenuProductIdsFromEditor(editor);
    const burgerToppingIds = allBurgerToppingIdsFromEditor(editor);
    for (const line of items) {
      const pid = lineProductId(line);
      // מנות / שתייה / צדדיים וכו׳ שסומנו כלא זמינים במלאי
      if (pid && managedProductIds.has(pid) && unavailable.has(pid)) {
        return res.status(400).json({ ok: false, error: "item_unavailable" });
      }
      const drinkChoices = Array.isArray(line?.requestedDrinkChoices)
        ? line.requestedDrinkChoices
        : [];
      const drinkIds = drinkChoices.length
        ? drinkChoices.map((choice) => String(choice?.id || "").trim())
        : [String(line?.requestedDrinkId || "").trim()];
      if (
        drinkIds.some(
          (drinkId) =>
            drinkId &&
            managedProductIds.has(drinkId) &&
            unavailable.has(drinkId)
        )
      ) {
        return res.status(400).json({ ok: false, error: "item_unavailable" });
      }
      const tops = line.toppings;
      if (Array.isArray(tops)) {
        for (const top of tops) {
          const tid = top?.id;
          if (
            typeof tid === "string" &&
            burgerToppingIds.has(tid) &&
            unavailable.has(tid)
          ) {
            return res.status(400).json({ ok: false, error: "item_unavailable" });
          }
        }
      }
      const sals = line.salads;
      if (Array.isArray(sals)) {
        for (const sal of sals) {
          const sid = sal?.id;
          if (
            typeof sid === "string" &&
            INVENTORY_MANAGED_SALAD_IDS.has(sid) &&
            unavailable.has(sid)
          ) {
            return res.status(400).json({ ok: false, error: "item_unavailable" });
          }
        }
      }
    }

    const invPayload = await getInventoryPayload();
    /** @type {{ counts: Record<number, number>, qty600: number } | null} */
    let pattyPrepForDeduction = null;
    if (invPayload.pattyStock != null) {
      const prep = aggregatePattyCountsFromOrderItems(items);
      if (!pattyDemandFitsStock(prep.counts, invPayload.pattyStock)) {
        const pattyShortfalls = computePattyShortfalls(
          prep.counts,
          invPayload.pattyStock
        );
        const deficientGrams = pattyShortfalls.map((s) => s.g);
        const pattyAffectedLines = collectPattyAffectedLines(
          items,
          deficientGrams
        );
        return res.status(400).json({
          ok: false,
          error: "insufficient_patties",
          pattyShortfalls,
          pattyAffectedLines,
        });
      }
      pattyPrepForDeduction = prep;
    }

    let couponToConsume = null;
    const code = String(couponCode || "").trim().toUpperCase();
    if (code) {
      try {
        const coupon = await readCouponByCode(code);
        if (!coupon) return res.status(400).json({ ok: false, error: "coupon_invalid" });
        if (coupon.used) return res.status(400).json({ ok: false, error: "coupon_used" });
        if (Date.now() > Number(coupon.expiresAt || 0)) {
          return res.status(400).json({ ok: false, error: "coupon_expired" });
        }
        couponToConsume = coupon;
      } catch {
        return res.status(400).json({ ok: false, error: "coupon_invalid" });
      }
    }

    const computed = sumTotal(items);
    const clientTotal = Number(total);
    const bodyMeta =
      meta && typeof meta === "object" && !Array.isArray(meta) ? { ...meta } : {};
    const deferPush = Boolean(deferAdminPush);
    const paymentMethod = String(payment || "cash").trim().toLowerCase() || "cash";
    let adminPushConfirmSecret = null;
    let customerCancelSecret = null;
    let orderMeta = bodyMeta;
    if (deferPush) {
      adminPushConfirmSecret = crypto.randomBytes(16).toString("hex");
      orderMeta = {
        ...bodyMeta,
        adminPushDeferred: true,
        adminPushSecretHash: crypto
          .createHash("sha256")
          .update(adminPushConfirmSecret)
          .digest("hex"),
      };
    } else if (paymentMethod === "cash") {
      customerCancelSecret = crypto.randomBytes(16).toString("hex");
      orderMeta = {
        ...bodyMeta,
        customerCancelSecretHash: crypto
          .createHash("sha256")
          .update(customerCancelSecret)
          .digest("hex"),
      };
    }

    const row = await appendOrder({
      customer,
      items,
      payment: payment || "cash",
      total: Number.isFinite(clientTotal) ? clientTotal : computed,
      channel: channel || "checkout",
      meta: orderMeta,
      scheduledReadyAt,
    });

    if (pattyPrepForDeduction) {
      try {
        await deductPattyStockForOrder(pattyPrepForDeduction.counts);
      } catch {
        /* ההזמנה נשמרה; ניכוי נכשל — לא מחזירים שגיאה ללקוח */
      }
    }

    const shouldConsumeCouponNow =
      couponToConsume && !Boolean(deferCouponConsume);

    if (shouldConsumeCouponNow) {
      try {
        const nextCoupon = {
          ...couponToConsume,
          used: true,
          usedAt: Date.now(),
          usedByOrderNumber: String(row.orderNumber ?? "").trim(),
        };
        await writeCoupon(nextCoupon);
      } catch {
        /* ignore coupon write failure after order creation */
      }
    }

    if (!deferPush) {
      try {
        await broadcastNewOrderToAdmins({
          orderNumber: row.orderNumber,
          couponCode: row.customer?.couponCode,
          couponDiscountNis: row.customer?.couponDiscountNis,
          items: row.items,
        });
      } catch (e) {
        console.warn("[adminPush] broadcast failed", e?.message || e);
      }
    }

    const out = { ok: true, order: row };
    if (adminPushConfirmSecret) {
      out.adminPushConfirmSecret = adminPushConfirmSecret;
    }
    if (customerCancelSecret) {
      out.customerCancelSecret = customerCancelSecret;
    }
    return res.status(201).json(out);
  }

  if (req.method === "DELETE") {
    const auth = authorizeAdminOnly(req);
    if (!auth.ok) {
      return authErrorResponse(res, auth);
    }
    const rawId = req.query.id;
    const id = typeof rawId === "string" ? rawId.trim() : "";
    if (!id) {
      return res.status(400).json({ ok: false, error: "missing_id" });
    }
    const result = await deleteOrderById(id);
    if (!result.ok) {
      if (result.error === "not_found") {
        return res.status(404).json({ ok: false, error: "not_found" });
      }
      return res.status(400).json({ ok: false, error: result.error });
    }
    return res.status(200).json({ ok: true });
  }

  if (req.method === "PATCH") {
    const auth = authorizeAdminOrEmployee(req);
    if (!auth.ok) {
      return authErrorResponse(res, auth);
    }
    const rawId = req.query.id;
    const id = typeof rawId === "string" ? rawId.trim() : "";
    if (!id) {
      return res.status(400).json({ ok: false, error: "missing_id" });
    }
    if (auth.role === "employee") {
      const allOrders = await listOrdersForAdmin();
      const target = allOrders.find((o) => o && o.id === id);
      if (!target || !isOrderInEmployeeWindowJerusalem(target)) {
        return res.status(403).json({ ok: false, error: "forbidden" });
      }
    }
    const action = String(req.body?.action || "").trim();
    const result = action
      ? await updateOrderFulfillmentById(id, {
          action,
          prepMinutes: req.body?.prepMinutes,
        })
      : await markOrderDoneById(id);
    if (!result.ok) {
      if (result.error === "not_found") {
        return res.status(404).json({ ok: false, error: "not_found" });
      }
      return res.status(400).json({ ok: false, error: result.error });
    }
    if (result.notifyEvent && result.order) {
      try {
        await notifyCustomerOrderFulfillmentPush({
          order: result.order,
          event: result.notifyEvent,
        });
      } catch (e) {
        console.warn(
          "[customerPush] fulfillment notify failed",
          e?.message || e
        );
      }
    }
    return res.status(200).json({
      ok: true,
      already: Boolean(result.already),
      order: result.order ? decorateOrderFulfillment(result.order) : null,
    });
  }

  res.setHeader("Allow", "GET, POST, DELETE, PATCH");
  return res.status(405).json({ ok: false, error: "method_not_allowed" });
}
