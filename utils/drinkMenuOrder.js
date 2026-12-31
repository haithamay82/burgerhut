const BLUE_MOJITO_ID = "drink-blue-mojito";
const BLUE_DAY_ID = "bluday";

/**
 * בלו דיי מוצג מיד אחרי בלו מוחיטו, גם אם נוסף לקטלוג בסוף הרשימה.
 * @template {{ id?: string }} T
 * @param {T[]} items
 * @returns {T[]}
 */
export function sortDrinkMenuItems(items) {
  if (!Array.isArray(items) || items.length < 2) {
    return Array.isArray(items) ? items.slice() : [];
  }
  const list = items.slice();
  const dayIdx = list.findIndex((row) => String(row?.id || "") === BLUE_DAY_ID);
  const mojitoIdx = list.findIndex(
    (row) => String(row?.id || "") === BLUE_MOJITO_ID
  );
  if (dayIdx < 0 || mojitoIdx < 0 || dayIdx === mojitoIdx + 1) return list;
  const [day] = list.splice(dayIdx, 1);
  const insertAt =
    list.findIndex((row) => String(row?.id || "") === BLUE_MOJITO_ID) + 1;
  list.splice(insertAt, 0, day);
  return list;
}
