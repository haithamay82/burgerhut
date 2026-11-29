import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export const THEME_STORAGE_KEY = "bh_theme_v1";
export const THEME_DARK = "dark";
export const THEME_LIGHT = "light";

/** @param {string | null | undefined} value */
export function normalizeTheme(value) {
  return value === THEME_LIGHT ? THEME_LIGHT : THEME_DARK;
}

/** @param {"dark" | "light"} theme */
export function applyThemeClass(theme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (theme === THEME_LIGHT) {
    root.classList.add("light");
    root.dataset.theme = THEME_LIGHT;
    root.style.colorScheme = "light";
  } else {
    root.classList.remove("light");
    root.dataset.theme = THEME_DARK;
    root.style.colorScheme = "dark";
  }
}

const ThemeContext = createContext({
  theme: THEME_DARK,
  isLight: false,
  setTheme: /** @type {(theme: "dark" | "light") => void} */ (() => {}),
  toggleTheme: () => {},
});

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(THEME_DARK);

  useEffect(() => {
    try {
      const stored = normalizeTheme(
        window.localStorage.getItem(THEME_STORAGE_KEY)
      );
      setThemeState(stored);
      applyThemeClass(stored);
    } catch {
      applyThemeClass(THEME_DARK);
    }
  }, []);

  const setTheme = useCallback((next) => {
    const normalized = normalizeTheme(next);
    setThemeState(normalized);
    applyThemeClass(normalized);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalized);
    } catch {
      /* ignore */
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === THEME_LIGHT ? THEME_DARK : THEME_LIGHT);
  }, [setTheme, theme]);

  const value = useMemo(
    () => ({
      theme,
      isLight: theme === THEME_LIGHT,
      setTheme,
      toggleTheme,
    }),
    [theme, setTheme, toggleTheme]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
