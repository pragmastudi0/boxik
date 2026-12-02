import { QueryClientProvider } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Toaster } from "sonner";
import { AppThemeContext } from "@/app/theme-context";
import { AuthProvider } from "@/features/auth/AuthContext";
import { WorkspaceProvider } from "@/features/workspaces/WorkspaceContext";
import { useTheme } from "@/shared/hooks/useTheme";
import { createBoxikQueryClient } from "@/shared/lib/query-client";

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(createBoxikQueryClient);
  const { theme, setTheme, toggleTheme } = useTheme();

  const themeValue = useMemo(
    () => ({ theme, setTheme, toggleTheme }),
    [theme, setTheme, toggleTheme],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AppThemeContext.Provider value={themeValue}>
        <AuthProvider>
          <WorkspaceProvider>
            {children}
            <Toaster
              position="bottom-left"
              toastOptions={{
                style: {
                  background: "#101418",
                  color: "#F5F6F6",
                  border: "1px solid rgba(245, 246, 246, 0.12)",
                  borderRadius: "8px",
                },
              }}
            />
          </WorkspaceProvider>
        </AuthProvider>
      </AppThemeContext.Provider>
    </QueryClientProvider>
  );
}
