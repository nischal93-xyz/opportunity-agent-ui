import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

type Theme = "light" | "dark" | "system";

interface ThemeState {
  theme: Theme;
  resolved: "light" | "dark";
  setTheme: (t: Theme) => void;
  toggle: () => void;
}

const STORAGE_KEY = "oa-theme";
const ThemeContext = createContext<ThemeState | null>(null);

const systemDark = () => window.matchMedia("(prefers-color-scheme: dark)").matches;

function readStored(): Theme {
  try {
    const t = localStorage.getItem(STORAGE_KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

/**
 * Turns every CSS transition off for one frame while the theme class flips, so
 * background and text swap in the same paint (no light/dark contrast flash).
 * Same technique as next-themes' `disableTransitionOnChange`.
 */
function withoutTransitions(apply: () => void) {
  const style = document.createElement("style");
  style.appendChild(document.createTextNode("*,*::before,*::after{transition:none!important}"));
  document.head.appendChild(style);
  apply();
  // Force a style recalculation before transitions come back.
  void window.getComputedStyle(document.body).opacity;
  requestAnimationFrame(() => requestAnimationFrame(() => style.remove()));
}

function applyTheme(resolved: "light" | "dark", disableTransitionOnChange: boolean) {
  const root = document.documentElement;
  const run = () => {
    root.classList.toggle("dark", resolved === "dark");
    root.style.colorScheme = resolved;
  };
  if (disableTransitionOnChange) withoutTransitions(run);
  else run();
}

export function ThemeProvider({ children, disableTransitionOnChange = true }: { children: ReactNode; disableTransitionOnChange?: boolean }) {
  const [theme, setThemeState] = useState<Theme>(readStored);
  const [system, setSystem] = useState<"light" | "dark">(() => (systemDark() ? "dark" : "light"));
  const resolved = theme === "system" ? system : theme;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => setSystem(mq.matches ? "dark" : "light");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  useEffect(() => applyTheme(resolved, disableTransitionOnChange), [resolved, disableTransitionOnChange]);

  const setTheme = useCallback((t: Theme) => {
    try {
      if (t === "system") localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, t);
    } catch {
      /* private mode: theme still applies for this visit */
    }
    setThemeState(t);
  }, []);

  const value = useMemo<ThemeState>(
    () => ({ theme, resolved, setTheme, toggle: () => setTheme(resolved === "dark" ? "light" : "dark") }),
    [theme, resolved, setTheme],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTheme(): ThemeState {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
