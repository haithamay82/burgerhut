/**
 * @param {{ id: string, nameHe?: string, nameAr?: string }} item
 * @param {(k: string) => string} t
 * @param {'he'|'ar'} locale
 */
export function menuItemName(item, t, locale) {
  if (isLaffaBurgerId(item?.id)) {
    const renamed = t("menu.laffaburger.name");
    if (renamed && renamed !== "menu.laffaburger.name") return renamed;
  }
  if (locale === "ar" && item.nameAr) return item.nameAr;
  if (locale === "he" && item.nameHe) return item.nameHe;
  if (item.nameHe) return item.nameHe;
  if (item.nameAr) return item.nameAr;
  const key = `menu.${item.id}.name`;
  const v = t(key);
  return v === key ? item.id : v;
}

/**
 * @param {{ id: string, nameHe?: string, nameAr?: string }} row
 * @param {(k: string) => string} t
 * @param {'he'|'ar'} locale
 */
export function toppingDisplayName(row, t, locale) {
  if (locale === "ar" && row.nameAr) return row.nameAr;
  if (locale === "he" && row.nameHe) return row.nameHe;
  if (row.nameHe) return row.nameHe;
  if (row.nameAr) return row.nameAr;
  const key = `topping.${row.id}`;
  const v = t(key);
  return v === key ? row.id : v;
}

import { specialPattyGramsDefaultForStock } from "@/utils/specialBurgerDefaults";
import { applySpecialPattyGramsToMealDescription } from "@/utils/specialBurgerMealDescription";
import { isLaffaBurgerId } from "@/utils/laffaBurgerPatty";

/**
 * @param {{ id: string, category?: string, descHe?: string, descAr?: string }} item
 * @param {(k: string) => string} t
 * @param {'he'|'ar'} locale
 * @param {Record<number, number> | null | undefined} [pattyStock] — כשמוגדר, תיאור מיוחדים משקף משקל ברירת מחדל לפי מלאי
 */
export function menuItemDesc(item, t, locale, pattyStock) {
  if (locale === "ar" && item.descAr) return item.descAr;
  if (locale === "he" && item.descHe) return item.descHe;
  if (item.descHe) return item.descHe;
  if (item.descAr) return item.descAr;
  const key = `menu.${item.id}.desc`;
  const v = t(key);
  if (v === key) return "";
  if (
    pattyStock != null &&
    typeof pattyStock === "object" &&
    item?.category === "specials" &&
    item.id &&
    item.id !== "special-cheese-bomb" &&
    specialPattyGramsDefaultForStock(item.id, pattyStock) === 220
  ) {
    return applySpecialPattyGramsToMealDescription(v, locale, 220);
  }
  return v;
}
