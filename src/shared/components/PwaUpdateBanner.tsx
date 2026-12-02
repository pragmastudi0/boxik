import { Button } from "@/shared/ui/button";

export function PwaUpdateBanner({
  needRefresh,
  onUpdate,
  onDismiss,
}: {
  needRefresh: boolean;
  onUpdate: () => void;
  onDismiss: () => void;
}) {
  if (!needRefresh) {
    return null;
  }

  return (
    <div
      role="status"
      data-testid="pwa-update-banner"
      className="fixed bottom-20 md:bottom-5 right-4 z-50 max-w-[360px] rounded-[12px] border border-[var(--borde)] bg-[#101418] text-[#F5F6F6] p-4 shadow-[var(--sombra)] space-y-3"
    >
      <div className="text-[13px] leading-[18px]">
        Hay una nueva versión de Boxik lista para usar.
      </div>
      <div className="flex items-center justify-end gap-2">
        <Button
          type="button"
          size="sm"
          variant="tertiary"
          className="text-[#A9B0B6] hover:text-[#F5F6F6]"
          onClick={onDismiss}
        >
          Más tarde
        </Button>
        <Button
          type="button"
          size="sm"
          style={{ backgroundColor: "#FF5A1F", color: "#101418" }}
          onClick={onUpdate}
        >
          Actualizar ahora
        </Button>
      </div>
    </div>
  );
}
