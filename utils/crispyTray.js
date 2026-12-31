/** מגש קריספי — מנה ללא לחם, בחירת משקל. */
export const CRISPY_TRAY_PRODUCT_ID = "crispy-chicken-tray";

export const CRISPY_TRAY_GRAM_CHOICES = [
  { grams: 400, extraNis: 0 },
  { grams: 500, extraNis: 15 },
  { grams: 600, extraNis: 30 },
];

/** @param {unknown} id */
export function isCrispyTrayId(id) {
  return String(id || "") === CRISPY_TRAY_PRODUCT_ID;
}

/** @param {unknown} grams */
export function normalizeCrispyTrayGrams(grams) {
  const n = Number(grams);
  return CRISPY_TRAY_GRAM_CHOICES.some((choice) => choice.grams === n) ? n : 400;
}

/** @param {unknown} grams */
export function crispyTrayExtraNis(grams) {
  const normalized = normalizeCrispyTrayGrams(grams);
  return (
    CRISPY_TRAY_GRAM_CHOICES.find((choice) => choice.grams === normalized)
      ?.extraNis || 0
  );
}

/**
 * @param {unknown} grams
 * @param {(key: string) => string} t
 */
export function crispyTraySizeLabel(grams, t) {
  return `${normalizeCrispyTrayGrams(grams)}${t("wa.gramsUnit")}`;
}
