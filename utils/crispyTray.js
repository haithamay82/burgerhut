/** מגש קריספי — מנה ללא לחם, בחירת משקל. */
export const CRISPY_TRAY_PRODUCT_ID = "crispy-chicken-tray";

export const CRISPY_TRAY_GRAM_CHOICES = [
  { grams: 400, extraNis: 0 },
  { grams: 500, extraNis: 20 },
];

/** @param {unknown} id */
export function isCrispyTrayId(id) {
  return String(id || "") === CRISPY_TRAY_PRODUCT_ID;
}

/** @param {unknown} grams */
export function normalizeCrispyTrayGrams(grams) {
  return Number(grams) === 500 ? 500 : 400;
}

/** @param {unknown} grams */
export function crispyTrayExtraNis(grams) {
  return normalizeCrispyTrayGrams(grams) === 500 ? 20 : 0;
}

/**
 * @param {unknown} grams
 * @param {(key: string) => string} t
 */
export function crispyTraySizeLabel(grams, t) {
  return `${normalizeCrispyTrayGrams(grams)}${t("wa.gramsUnit")}`;
}
