import { useTheme, THEME_LIGHT } from "@/contexts/ThemeContext";
import { useLocale } from "@/contexts/LocaleContext";

export default function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const { t } = useLocale();
  const isLight = theme === THEME_LIGHT;

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-900/50 text-amber-300 transition-colors duration-[250ms] hover:border-primary/60 hover:bg-slate-800/70 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/55 sm:h-9 sm:w-9"
      aria-label={isLight ? t("theme.toDark") : t("theme.toLight")}
      title={isLight ? t("theme.toDark") : t("theme.toLight")}
    >
      {isLight ? (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden>
          <path d="M21 14.3A8.4 8.4 0 0 1 9.7 3 7.2 7.2 0 1 0 21 14.3Z" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <circle cx="12" cy="12" r="4.2" fill="currentColor" stroke="none" />
          <path
            strokeLinecap="round"
            d="M12 2.8v2.1M12 19.1v2.1M21.2 12h-2.1M4.9 12H2.8M18.5 5.5l-1.5 1.5M7 17l-1.5 1.5M18.5 18.5 17 17M7 7 5.5 5.5"
          />
        </svg>
      )}
    </button>
  );
}
