import { BoxikIcon } from "@/shared/components/BoxikIcons";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";

export function ConnectivityBanner() {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="connectivity-banner"
      className="w-full px-4 py-2.5 text-[13px] font-medium flex items-center justify-center gap-2 border-b"
      style={{
        backgroundColor: "var(--pendiente-fondo)",
        color: "var(--pendiente)",
        borderColor: "var(--borde)",
      }}
    >
      <BoxikIcon name="wifi-off" size={16} />
      <span>
        Sin conexión. Podés consultar lo que ya está en pantalla, pero no
        guardar cambios hasta reconectar.
      </span>
    </div>
  );
}
