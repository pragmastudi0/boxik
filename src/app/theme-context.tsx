import { createContext, useContext } from "react";
import type { BoxikTheme } from "@/shared/hooks/useTheme";

export interface AppThemeContextValue {
  theme: BoxikTheme;
  setTheme: (next: BoxikTheme) => void;
  toggleTheme: () => void;
}

export const AppThemeContext = createContext<AppThemeContextValue | null>(null);

export function useAppTheme(): AppThemeContextValue {
  const ctx = useContext(AppThemeContext);
  if (!ctx) {
    throw new Error("useAppTheme debe usarse dentro de AppProviders.");
  }
  return ctx;
}
