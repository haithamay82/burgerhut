/** שמירת עגלה, טיוטת תשלום והזמנה ממתינה — שורדת רענון, מעבר לאפליקציה אחרת ו־PWA */

export const CART_STORAGE_KEY = "burgerhut_cart_v1";
export const CHECKOUT_DRAFT_STORAGE_KEY = "burgerhut_checkout_draft_v1";
export const LAST_CUSTOMER_PATH_KEY = "burgerhut_last_customer_path_v1";
export const PENDING_ORDER_STORAGE_KEY = "burgerhut_pending_order";

const CART_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const DRAFT_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const PATH_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const PENDING_MAX_AGE_MS = 6 * 60 * 60 * 1000;

function canUseStorage() {
  return typeof window !== "undefined";
}

function readJson(storage, key) {
  if (!canUseStorage()) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeJson(storage, key, value) {
  if (!canUseStorage()) return;
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

function removeKey(storage, key) {
  if (!canUseStorage()) return;
  try {
    storage.removeItem(key);
  } catch {
    /* ignore */
  }
}

function isFresh(savedAt, maxAgeMs) {
  const ts = Number(savedAt) || 0;
  return Boolean(ts) && Date.now() - ts <= maxAgeMs;
}

function normalizeCartItems(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === "object")
    .map((item) => ({
      ...item,
      quantity: Math.max(1, Number(item.quantity) || 1),
    }));
}

export function readPersistedCart() {
  const data = readJson(window.localStorage, CART_STORAGE_KEY);
  if (!data || data.v !== 1 || !isFresh(data.savedAt, CART_MAX_AGE_MS)) {
    if (data) removeKey(window.localStorage, CART_STORAGE_KEY);
    return [];
  }
  return normalizeCartItems(data.items);
}

export function writePersistedCart(items) {
  const next = normalizeCartItems(items);
  if (!next.length) {
    removeKey(window.localStorage, CART_STORAGE_KEY);
    return;
  }
  writeJson(window.localStorage, CART_STORAGE_KEY, {
    v: 1,
    savedAt: Date.now(),
    items: next,
  });
}

export function clearPersistedCart() {
  removeKey(window.localStorage, CART_STORAGE_KEY);
}

export function readCheckoutDraft() {
  const data = readJson(window.localStorage, CHECKOUT_DRAFT_STORAGE_KEY);
  if (!data || data.v !== 1 || !isFresh(data.savedAt, DRAFT_MAX_AGE_MS)) {
    if (data) removeKey(window.localStorage, CHECKOUT_DRAFT_STORAGE_KEY);
    return null;
  }
  return data.draft && typeof data.draft === "object" ? data.draft : null;
}

export function writeCheckoutDraft(draft) {
  if (!draft || typeof draft !== "object") return;
  writeJson(window.localStorage, CHECKOUT_DRAFT_STORAGE_KEY, {
    v: 1,
    savedAt: Date.now(),
    draft,
  });
}

export function clearCheckoutDraft() {
  removeKey(window.localStorage, CHECKOUT_DRAFT_STORAGE_KEY);
}

function isHomePath(path) {
  const p = String(path || "").trim();
  return p === "/" || p.startsWith("/?");
}

function isRestorableOrderPath(path) {
  const p = String(path || "").trim();
  return (
    p === "/checkout" ||
    p.startsWith("/checkout?") ||
    p.startsWith("/pay/bit") ||
    p.startsWith("/pay/card")
  );
}

export function readLastCustomerPath() {
  const data = readJson(window.localStorage, LAST_CUSTOMER_PATH_KEY);
  if (!data || data.v !== 1 || !isFresh(data.savedAt, PATH_MAX_AGE_MS)) {
    if (data) removeKey(window.localStorage, LAST_CUSTOMER_PATH_KEY);
    return null;
  }
  const path = String(data.path || "").trim();
  return isHomePath(path) || isRestorableOrderPath(path) ? path : null;
}

export function writeLastCustomerPath(path) {
  const next = String(path || "").trim();
  if (!isHomePath(next) && !isRestorableOrderPath(next)) return;
  writeJson(window.localStorage, LAST_CUSTOMER_PATH_KEY, {
    v: 1,
    savedAt: Date.now(),
    path: isHomePath(next) ? "/" : next,
  });
}

export function isRestorableCustomerOrderPath(path) {
  return isRestorableOrderPath(path);
}

export function writePendingOrder(payload) {
  if (!canUseStorage() || payload == null) return;
  const raw = typeof payload === "string" ? payload : JSON.stringify(payload);
  try {
    window.sessionStorage.setItem(PENDING_ORDER_STORAGE_KEY, raw);
  } catch {
    /* ignore */
  }
  try {
    const data = typeof payload === "string" ? JSON.parse(payload) : payload;
    writeJson(window.localStorage, PENDING_ORDER_STORAGE_KEY, {
      v: 1,
      savedAt: Date.now(),
      data,
    });
  } catch {
    /* ignore */
  }
}

export function readPendingOrderRaw() {
  if (!canUseStorage()) return null;
  try {
    const sessionRaw = window.sessionStorage.getItem(PENDING_ORDER_STORAGE_KEY);
    if (sessionRaw) return sessionRaw;
  } catch {
    /* ignore */
  }
  const stored = readJson(window.localStorage, PENDING_ORDER_STORAGE_KEY);
  if (!stored || stored.v !== 1 || !isFresh(stored.savedAt, PENDING_MAX_AGE_MS)) {
    if (stored) removeKey(window.localStorage, PENDING_ORDER_STORAGE_KEY);
    return null;
  }
  if (!stored.data || typeof stored.data !== "object") return null;
  try {
    const raw = JSON.stringify(stored.data);
    try {
      window.sessionStorage.setItem(PENDING_ORDER_STORAGE_KEY, raw);
    } catch {
      /* ignore */
    }
    return raw;
  } catch {
    return null;
  }
}

export function clearPendingOrder() {
  if (!canUseStorage()) return;
  removeKey(window.sessionStorage, PENDING_ORDER_STORAGE_KEY);
  removeKey(window.localStorage, PENDING_ORDER_STORAGE_KEY);
}
