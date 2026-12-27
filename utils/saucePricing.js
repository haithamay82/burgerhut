const STANDARD_EXTRA = 4;

/** רטבים במחיר קבוע — לא נכללים ברוטב החינם ולא ב־4₪ לרוטב נוסף */
export const FIXED_SAUCE_PRICES = {
  sauce_cheddar: 8,
  sauce_house_regular_large: 10,
  sauce_house_spicy_large: 10,
  sauce_bbq_large: 10,
  sauce_sweet_chili_large: 10,
  sauce_hot_chili_large: 10,
  sauce_garlic_large: 10,
};

export const FIXED_PRICE_SAUCE_IDS = new Set(Object.keys(FIXED_SAUCE_PRICES));

/**
 * רוטב ראשון שאינו במחיר קבוע — בחינם. כל רוטב סטנדרטי נוסף — 4₪.
 * צ'דר תמיד 8₪. כל רוטב גדול תמיד 10₪.
 * הסדר הוא סדר הבחירה של הלקוח.
 *
 * @param {string[]} selectedOrder
 * @returns {{ total: number, details: { id: string, charge: number }[] }}
 */
export function computeSaucesCharge(selectedOrder) {
  let total = 0;
  let freeStandardUsed = false;
  const details = [];

  for (const id of selectedOrder) {
    const fixed = FIXED_SAUCE_PRICES[id];
    if (fixed != null) {
      total += fixed;
      details.push({ id, charge: fixed });
      continue;
    }
    if (!freeStandardUsed) {
      freeStandardUsed = true;
      details.push({ id, charge: 0 });
      continue;
    }
    total += STANDARD_EXTRA;
    details.push({ id, charge: STANDARD_EXTRA });
  }

  return { total, details };
}

/**
 * מחיר יחידה נוספת אם מוסיפים מנה אחת של הרוטב בסוף הרשימה (סדר הבחירה).
 * @param {string} id
 * @param {string[]} currentOrder
 * @returns {number}
 */
export function marginalSauceCharge(id, currentOrder) {
  const next = [...currentOrder, id];
  const { details } = computeSaucesCharge(next);
  const row = details[details.length - 1];
  return row?.charge ?? 0;
}
