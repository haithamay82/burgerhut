import { safeQty } from "@/utils/cartMoney";
import { requestedDrinkChoicesFromLine } from "@/utils/requestedDrink";

/**
 * @param {unknown} line
 * @returns {string}
 */
function lineProductId(line) {
  if (!line || typeof line !== "object") return "";
  const productId = String(line.productId || "").trim();
  if (productId) return productId;
  const id = String(line.id || "").trim();
  if (id.includes(":")) return id.split(":")[0];
  return id;
}

/**
 * @param {unknown} line
 * @returns {boolean}
 */
function isStandaloneDrinkLine(line) {
  if (!line || typeof line !== "object") return false;
  if (String(line.menuCategory || "").trim() === "drinks") return true;
  return lineProductId(line).startsWith("drink-");
}

/**
 * סיכום שתייה בהזמנה: שתייה שנבחרה עם מנה, ושתייה שהוזמנה בנפרד.
 * @param {unknown[]} items
 * @param {"he"|"ar"} [sortLocale]
 * @returns {{ key: string, label: string, qty: number }[]}
 */
export function aggregateDrinksCartSummary(items, sortLocale = "he") {
  if (!Array.isArray(items)) return [];
  const acc = new Map();

  const add = (key, label, qty) => {
    const id = String(key || "").trim();
    const name = String(label || "").trim() || id;
    if (!id || qty <= 0) return;
    const cur = acc.get(id);
    if (cur) {
      cur.qty += qty;
      if (!cur.label && name) cur.label = name;
    } else {
      acc.set(id, { key: id, label: name, qty });
    }
  };

  for (const line of items) {
    if (!line || typeof line !== "object") continue;
    const qty = safeQty(line);
    if (isStandaloneDrinkLine(line)) {
      add(lineProductId(line), line.name, qty);
    }
    for (const choice of requestedDrinkChoicesFromLine(line)) {
      add(choice.id, choice.label, qty * choice.qty);
    }
  }

  const loc = sortLocale === "ar" ? "ar" : "he";
  return [...acc.values()].sort((a, b) =>
    a.label.localeCompare(b.label, loc, { sensitivity: "base" })
  );
}
