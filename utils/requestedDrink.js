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
 * @param {unknown} raw
 * @returns {{ id: string, label: string, price: number, qty: number } | null}
 */
function normalizeDrinkChoice(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = String(raw.id || "").trim();
  if (!id) return null;
  const qty = normalizeRequestedDrinkQty(raw.qty, true);
  const price = Number(raw.price);
  return {
    id,
    label: String(raw.label || "").trim() || id,
    price: Number.isFinite(price) ? price : 0,
    qty,
  };
}

/**
 * @param {unknown} line
 * @returns {{ id: string, label: string, price: number, qty: number }[]}
 */
export function requestedDrinkChoicesFromLine(line) {
  if (Array.isArray(line?.requestedDrinkChoices)) {
    const out = [];
    const seen = new Set();
    for (const raw of line.requestedDrinkChoices) {
      const choice = normalizeDrinkChoice(raw);
      if (!choice || seen.has(choice.id)) continue;
      seen.add(choice.id);
      out.push(choice);
    }
    if (out.length) return out;
  }
  const id = String(line?.requestedDrinkId || "").trim();
  if (!id) return [];
  const qty = normalizeRequestedDrinkQty(line?.requestedDrinkQty, true);
  const total = Number(line?.requestedDrinkPrice);
  const unit =
    Number.isFinite(total) && qty > 0 ? total / qty : Number.isFinite(total) ? total : 0;
  return [
    {
      id,
      label: String(line?.requestedDrinkLabel || "").trim() || id,
      price: unit,
      qty,
    },
  ];
}

/**
 * @param {unknown} line
 * @returns {number}
 */
export function requestedDrinkQtyFromLine(line) {
  return requestedDrinkChoicesFromLine(line).reduce(
    (sum, choice) => sum + choice.qty,
    0
  );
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
  const choices = requestedDrinkChoicesFromLine(line);
  if (!choices.length) return "";
  return choices
    .map((choice) => formatRequestedDrinkLabel(choice.label, choice.qty))
    .filter(Boolean)
    .join(", ");
}

/**
 * @param {Record<string, number>} qtyById
 * @param {{ id: string, label: string, price: number }[]} drinkOptions
 * @returns {{
 *   requestedDrinkChoices: { id: string, label: string, price: number, qty: number }[],
 *   requestedDrinkId: string,
 *   requestedDrinkQty: number,
 *   requestedDrinkLabel: string,
 *   requestedDrinkPrice: number,
 * } | null}
 */
export function buildRequestedDrinkCartFields(qtyById, drinkOptions) {
  const map = qtyById && typeof qtyById === "object" ? qtyById : {};
  const choices = [];
  for (const opt of Array.isArray(drinkOptions) ? drinkOptions : []) {
    const qty = Math.floor(Number(map[opt.id]) || 0);
    if (qty < 1) continue;
    choices.push({
      id: opt.id,
      label: opt.label,
      price: Number(opt.price) || 0,
      qty: Math.min(MAX_REQUESTED_DRINK_QTY, qty),
    });
  }
  if (!choices.length) return null;
  return {
    requestedDrinkChoices: choices,
    requestedDrinkId: choices[0].id,
    requestedDrinkQty: choices[0].qty,
    requestedDrinkLabel: choices
      .map((choice) => formatRequestedDrinkLabel(choice.label, choice.qty))
      .join(", "),
    requestedDrinkPrice: choices.reduce(
      (sum, choice) => sum + choice.price * choice.qty,
      0
    ),
  };
}

/**
 * @param {unknown} line
 * @returns {string}
 */
export function requestedDrinkCustomizationKey(line) {
  return requestedDrinkChoicesFromLine(line)
    .map((choice) => `${choice.id}:${choice.qty}`)
    .sort()
    .join(",");
}

/**
 * @param {Record<string, number>} qtyById
 * @returns {Record<string, number>}
 */
export function requestedDrinkQtyMapFromLine(line) {
  /** @type {Record<string, number>} */
  const map = {};
  for (const choice of requestedDrinkChoicesFromLine(line)) {
    map[choice.id] = choice.qty;
  }
  return map;
}
