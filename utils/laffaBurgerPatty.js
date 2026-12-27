/** טורטיה בורגר — מנה מותאמת בקטלוג, קטגוריית בורגרים. */
export const LAFFA_BURGER_ID = "laffaburger";

export const LAFFA_PATTY_CHOICES = [
  { grams: 160, extraNis: 0 },
  { grams: 200, extraNis: 10 },
  { grams: 220, extraNis: 15 },
];

/** @param {unknown} id */
export function isLaffaBurgerId(id) {
  return String(id || "") === LAFFA_BURGER_ID;
}

/** @param {unknown} grams */
export function normalizeLaffaPattyGrams(grams) {
  const n = Number(grams);
  if (n === 200 || n === 220) return n;
  return 160;
}

/** @param {unknown} grams */
export function laffaPattyExtraNis(grams) {
  const g = normalizeLaffaPattyGrams(grams);
  return LAFFA_PATTY_CHOICES.find((row) => row.grams === g)?.extraNis || 0;
}

/**
 * @param {Record<number, number> | null | undefined} pattyStock
 * @param {(grams: number) => boolean} canBuild
 */
/**
 * @param {unknown} productId
 * @param {unknown} grams
 * @param {(key: string) => string} t
 */
export function laffaPattySummary(productId, grams, t) {
  if (!isLaffaBurgerId(productId)) return "";
  return `${t("ui.specialPattyTitle")}: ${normalizeLaffaPattyGrams(grams)}${t("wa.gramsUnit")}`;
}

export function laffaPattyDefaultForStock(pattyStock, canBuild) {
  if (!pattyStock || typeof pattyStock !== "object" || typeof canBuild !== "function") {
    return 160;
  }
  if (canBuild(160)) return 160;
  if (canBuild(200)) return 200;
  if (canBuild(220)) return 220;
  return 160;
}
