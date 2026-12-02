import { useState } from "react";
import { registerSW } from "virtual:pwa-register";
import { AppProviders } from "@/app/providers";
import { AppRouter } from "@/app/router";
import { PwaUpdateBanner } from "@/shared/components/PwaUpdateBanner";

export function RootApp() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [updateSwFn] = useState<(() => Promise<void>) | null>(() => {
    if (typeof window === "undefined") return null;
    const update = registerSW({
      onNeedRefresh() {
        setNeedRefresh(true);
      },
    });
    return () => update(true);
  });

  return (
    <AppProviders>
      <AppRouter />
      <PwaUpdateBanner
        needRefresh={needRefresh}
        onUpdate={() => {
          void updateSwFn?.();
        }}
        onDismiss={() => {
          setNeedRefresh(false);
        }}
      />
    </AppProviders>
  );
}
