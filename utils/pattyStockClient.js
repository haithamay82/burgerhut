import { cartLineProductId, customizationKey } from "@/hooks/useCart";
import {
  isLaffaBurgerId,
  normalizeLaffaPattyGrams,
} from "@/utils/laffaBurgerPatty";
import { insufficientPattiesUiMessage } from "@/utils/pattyCheckoutErrorText";

/**
 * מדמה את העגלה אחרי הוספת שורה (כולל מיזוג לפי customizationKey).
 * @param {object[]} cartItems
 * @param {object} newLine — אותו אובייקט שמועבר ל־addItem
 * @returns {object[]}
 */
export function simulateCartAfterAdd(cartItems, newLine) {
  const inc = Math.max(1, Number(newLine.quantity) || 1);
  const pid =
    cartLineProductId(newLine) ||
    (typeof newLine.productId === "string" ? newLine.productId : "");
  const keyed = { ...newLine, productId: pid, quantity: inc };
  const key = customizationKey(keyed);
  const next = cartItems.map((row) => ({ ...row }));
  const idx = next.findIndex((row) => customizationKey(row) === key);
  if (idx >= 0) {
    next[idx] = {
      ...next[idx],
      quantity: Math.max(1, Number(next[idx].quantity) || 1) + inc,
    };
    return next;
  }
  return [...next, keyed];
}

/**
 * עגלה אחרי שינוי כמות לשורה אחת (כמו updateQuantity בעגלה).
 * @param {object[]} cartItems
 * @param {string} lineId
 * @param {number} newQty
 */
export function simulateCartAfterQuantityUpdate(cartItems, lineId, newQty) {
  const q = Math.max(1, Math.floor(Number(newQty) || 1));
  const lid = String(lineId || "").trim();
  return cartItems.map((row) =>
    row.id === lid ? { ...row, quantity: q } : row
  );
}

/**
 * הודעת מחסור קציצות — כמו בצ'קאאוט כשה-API מחזיר shortfalls, אחרת הודעת תקרה.
 * @param {(k: string) => string} t
 * @param {{ error?: string, pattyShortfalls?: unknown, pattyAffectedLines?: unknown, pattyCeiling?: number, pattyQtyAttempted?: number }} check
 */
export function formatPattyValidationFailure(t, check) {
  if (
    check &&
    Array.isArray(check.pattyShortfalls) &&
    check.pattyShortfalls.length > 0
  ) {
    return insufficientPattiesUiMessage(
      t,
      check.pattyShortfalls,
      check.pattyAffectedLines
    );
  }
  return pattyInsufficientAddToCartMessage(t, check);
}

/**
 * הודעה קצרה לעגלה / הוספה כשאין מספיק קציצות (לא כמו טקסט הארוך של שליחת הזמנה).
 * @param {(k: string) => string} t
 * @param {{ error?: string, pattyShortfalls?: unknown, pattyAffectedLines?: unknown, pattyCeiling?: number, pattyQtyAttempted?: number }} check
 */
export function pattyCartShortageMessage(t, check) {
  const sf = check?.pattyShortfalls?.[0];
  const affected = Array.isArray(check?.pattyAffectedLines)
    ? check.pattyAffectedLines
    : [];
  if (sf && affected.length > 0) {
    const g = Number(sf.g);
    const have = Number(sf.have);
    const name =
      String(affected[0]?.name || "").trim() || t("ui.pattyCartUnknownItem");
    const gStr = Number.isFinite(g) ? String(g) : "?";
    let stockPhrase;
    if (!Number.isFinite(have) || have < 1) {
      stockPhrase = t("ui.pattyCartHavePattyZero").replace("{g}", gStr);
    } else if (have === 1) {
      stockPhrase = t("ui.pattyCartHavePattyOne").replace("{g}", gStr);
    } else {
      stockPhrase = t("ui.pattyCartHavePattyMany")
        .replace("{g}", gStr)
        .replace("{have}", String(Math.floor(have)));
    }
    return t("ui.pattyCartBumpShort")
      .replace("{stock}", stockPhrase)
      .replace("{name}", name);
  }
  return formatPattyValidationFailure(t, check);
}

/**
 * טקסט להתראה כשחסר מלאי קציצות להוספה לעגלה (לפי תקרה מול כמות שניסו).
 * @param {(k: string) => string} t
 * @param {{ error?: string, pattyCeiling?: number, pattyQtyAttempted?: number }} check
 */
export function pattyInsufficientAddToCartMessage(t, check) {
  if (check.error === "network") return t("ui.pattyStockCheckFailed");
  const c = Number(check.pattyCeiling);
  const q = Number(check.pattyQtyAttempted);
  if (
    Number.isFinite(c) &&
    Number.isFinite(q) &&
    q > c
  ) {
    if (c <= 0) {
      return t("ui.pattyInsufficientTypeExhausted");
    }
    if (c === 1) {
      return t("ui.pattyInsufficientCapOne");
    }
    return t("ui.pattyInsufficientCapMany").replace(/{max}/g, String(c));
  }
  return t("ui.pattyInsufficientForMealFallback");
}

/**
 * בודק מול השרת אם מלאי הקציצות מספיק לכל השורות (אחרי מיזוג).
 * @param {object[]} lines — תוצאת simulateCartAfterAdd
 * @param {string} [hintProductId] — מזהה מנה לחישוב תקרה/כמות לצורך הודעה
 * @returns {Promise<{ ok: boolean, error?: string, pattyCeiling?: number, pattyQtyAttempted?: number }>}
 */
export async function validatePattyStockForSimulatedCart(
  lines,
  hintProductId,
  hintSpecialPattyGrams
) {
  const hint =
    typeof hintProductId === "string" && hintProductId.trim()
      ? hintProductId.trim()
      : undefined;
  const hintSp = isLaffaBurgerId(hint)
    ? normalizeLaffaPattyGrams(hintSpecialPattyGrams)
    : hint === "special-lettuce-burger"
      ? 160
      : hint && hint.startsWith("special-") && hint !== "special-cheese-bomb"
        ? Number(hintSpecialPattyGrams) === 220
          ? 220
          : 200
        : undefined;
  try {
    const r = await fetch("/api/inventory/validate-patties", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lines,
        ...(hint ? { hintProductId: hint } : {}),
        ...(hint && (hint.startsWith("special-") || isLaffaBurgerId(hint))
          ? { hintSpecialPattyGrams: hintSp }
          : {}),
      }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: "network" };
    if (d.skipped) return { ok: true };
    if (d.ok) return { ok: true };
    const pattyCeiling = Number(d.pattyCeiling);
    const pattyQtyAttempted = Number(d.pattyQtyAttempted);
    return {
      ok: false,
      error: "insufficient_patties",
      ...(Array.isArray(d.pattyShortfalls) && d.pattyShortfalls.length
        ? { pattyShortfalls: d.pattyShortfalls }
        : {}),
      ...(Array.isArray(d.pattyAffectedLines)
        ? { pattyAffectedLines: d.pattyAffectedLines }
        : {}),
      ...(Number.isFinite(pattyCeiling) ? { pattyCeiling } : {}),
      ...(Number.isFinite(pattyQtyAttempted)
        ? { pattyQtyAttempted }
        : {}),
    };
  } catch {
    return { ok: false, error: "network" };
  }
}
