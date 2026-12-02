import { QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Toaster } from "sonner";
import { PlatformConsoleApp } from "@/features/platform-admin/PlatformConsoleApp";
import { createBoxikQueryClient } from "@/shared/lib/query-client";

export function PlatformRoot() {
  const [queryClient] = useState(createBoxikQueryClient);

  return (
    <QueryClientProvider client={queryClient}>
      <PlatformConsoleApp />
      <Toaster
        position="bottom-left"
        toastOptions={{
          style: {
            background: "#1A2026",
            color: "#F5F6F6",
            border: "1px solid rgba(245, 246, 246, 0.12)",
            borderRadius: "8px",
          },
        }}
      />
    </QueryClientProvider>
  );
}
