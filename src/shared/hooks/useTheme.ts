import { useCallback, useEffect, useState } from "react";

export type BoxikTheme = "claro" | "oscuro";

const THEME_STORAGE_KEY = "boxik-tema";

function readInitialTheme(): BoxikTheme {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === "oscuro" ? "oscuro" : "claro";
  } catch {
    return "claro";
  }
}

export function useTheme(): {
  theme: BoxikTheme;
  setTheme: (next: BoxikTheme) => void;
  toggleTheme: () => void;
} {
  const [theme, setThemeState] = useState<BoxikTheme>(readInitialTheme);

  useEffect(() => {
    if (theme === "oscuro") {
      document.documentElement.setAttribute("data-tema", "oscuro");
    } else {
      document.documentElement.removeAttribute("data-tema");
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignorar errores de cuota en modo privado
    }
  }, [theme]);

  const setTheme = useCallback((next: BoxikTheme) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === "claro" ? "oscuro" : "claro"));
  }, []);

  return { theme, setTheme, toggleTheme };
}
