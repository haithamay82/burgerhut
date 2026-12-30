import { formatIls } from "@/utils/cartMoney";
import { MAX_REQUESTED_DRINK_QTY } from "@/utils/requestedDrink";

/**
 * @param {{
 *   options: { id: string, label: string, price: number, image?: string, unavailable?: boolean }[],
 *   selectedId: string,
 *   qty: number,
 *   onChange: (id: string, qty: number) => void,
 *   disabled?: boolean,
 *   compact?: boolean,
 *   t: (key: string) => string,
 * }} props
 */
export default function MealDrinkChoices({
  options,
  selectedId,
  qty,
  onChange,
  disabled = false,
  compact = false,
  t,
}) {
  const selectedQty = Math.max(1, Math.floor(Number(qty) || 1));

  return (
    <div
      className={`grid grid-cols-1 ${compact ? "gap-1.5 sm:grid-cols-2" : "gap-2 sm:grid-cols-2"}`}
    >
      {options.map((opt) => {
        const selected = selectedId === opt.id;
        const blocked = disabled || opt.unavailable;
        return (
          <div
            key={opt.id}
            className={`flex w-full items-center gap-1.5 rounded-lg border ${
              compact ? "px-1.5 py-1.5 text-[10px]" : "gap-2 px-2 py-2 text-[11px]"
            } ${
              selected
                ? "border-primary bg-primary/10 text-primary"
                : compact
                  ? "border-bh-border-strong text-bh-muted"
                  : "border-slate-700 text-gray-300"
            } ${blocked ? "opacity-50" : ""}`}
          >
            <button
              type="button"
              disabled={blocked}
              onClick={() => {
                if (blocked) return;
                if (selected) {
                  onChange(opt.id, Math.min(MAX_REQUESTED_DRINK_QTY, selectedQty + 1));
                  return;
                }
                onChange(opt.id, 1);
              }}
              className={`flex min-w-0 flex-1 items-center text-start ${
                compact ? "gap-1.5" : "gap-2"
              } ${blocked ? "cursor-not-allowed" : ""}`}
            >
              {opt.image ? (
                <img
                  src={opt.image}
                  alt=""
                  className={`${
                    compact ? "h-7 w-7" : "h-8 w-8"
                  } shrink-0 rounded-md border object-cover ${
                    compact ? "border-bh-border-strong" : "border-slate-700"
                  }`}
                  loading="lazy"
                />
              ) : (
                <span
                  className={`${
                    compact ? "h-7 w-7" : "h-8 w-8"
                  } shrink-0 rounded-md border ${
                    compact
                      ? "border-bh-border-strong bg-bh-elevated"
                      : "border-slate-700 bg-slate-800/80"
                  }`}
                  aria-hidden
                />
              )}
              <span className="min-w-0 flex-1 leading-snug">
                {opt.label}
                {opt.unavailable ? (
                  <span
                    className={`mt-0.5 block font-semibold text-amber-400/90 ${
                      compact ? "text-[9px]" : "text-[10px]"
                    }`}
                  >
                    {t("ui.outOfStock")}
                  </span>
                ) : null}
              </span>
              <span
                className={`shrink-0 tabular-nums ${
                  compact ? "text-[9px] text-bh-faint" : "text-[10px] text-gray-400"
                }`}
              >
                +₪{formatIls(opt.price)}
              </span>
            </button>
            {selected ? (
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={t("ui.drinkQtyDecrease")}
                  onClick={() => {
                    if (disabled) return;
                    if (selectedQty <= 1) {
                      onChange("", 0);
                      return;
                    }
                    onChange(opt.id, selectedQty - 1);
                  }}
                  className={`flex items-center justify-center rounded-full border leading-none ${
                    compact ? "h-6 w-6 text-sm" : "h-7 w-7 text-base"
                  } ${
                    compact ? "border-bh-border-strong" : "border-slate-600"
                  } disabled:opacity-50`}
                >
                  −
                </button>
                <span className="w-4 text-center text-[11px] font-semibold tabular-nums">
                  {selectedQty}
                </span>
                <button
                  type="button"
                  disabled={disabled || selectedQty >= MAX_REQUESTED_DRINK_QTY}
                  aria-label={t("ui.drinkQtyIncrease")}
                  onClick={() => {
                    if (disabled) return;
                    onChange(
                      opt.id,
                      Math.min(MAX_REQUESTED_DRINK_QTY, selectedQty + 1)
                    );
                  }}
                  className={`flex items-center justify-center rounded-full border leading-none ${
                    compact ? "h-6 w-6 text-sm" : "h-7 w-7 text-base"
                  } ${
                    compact ? "border-bh-border-strong" : "border-slate-600"
                  } disabled:opacity-50`}
                >
                  +
                </button>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
