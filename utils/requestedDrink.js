export const MAX_REQUESTED_DRINK_QTY = 20;

/**
 * @param {unknown} raw
 * @param {boolean} hasDrink
 * @returns {number}
 */
export function normalizeRequestedDrinkQty(raw, hasDrink) {
  if (!hasDrink) return 0;
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(MAX_REQUESTED_DRINK_QTY, n);
}

/**
 * @param {unknown} line
 * @returns {number}
 */
export function requestedDrinkQtyFromLine(line) {
  const id = String(line?.requestedDrinkId || "").trim();
  if (!id) return 0;
  return normalizeRequestedDrinkQty(line?.requestedDrinkQty, true);
}

/**
 * @param {unknown} name
 * @param {unknown} qty
 * @returns {string}
 */
export function formatRequestedDrinkLabel(name, qty) {
  const label = String(name || "")
    .trim()
    .replace(/\s*×\s*\d+$/u, "")
    .trim();
  if (!label) return "";
  const n = Math.max(1, Math.floor(Number(qty) || 1));
  return n > 1 ? `${label} ×${n}` : label;
}

/**
 * @param {unknown} line
 * @returns {string}
 */
export function requestedDrinkDisplayLabel(line) {
  const base = String(line?.requestedDrinkLabel || "").trim();
  if (!base) return "";
  return formatRequestedDrinkLabel(base, requestedDrinkQtyFromLine(line) || 1);
}

/**
 * @param {unknown} unitPrice
 * @param {unknown} qty
 * @returns {number}
 */
export function requestedDrinkLineExtra(unitPrice, qty) {
  const price = Number(unitPrice) || 0;
  const n = Math.max(1, Math.floor(Number(qty) || 1));
  return price * n;
}
