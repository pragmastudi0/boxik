import { BoxikIcon } from "@/shared/components/BoxikIcons";
import { Button } from "@/shared/ui/button";

export function ErrorState({
  title = "No pudimos cargar esta información",
  description = "Revisá tu conexión y probá de nuevo.",
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="max-w-[400px] mx-auto py-10 px-4 text-center space-y-3"
    >
      <div
        className="w-11 h-11 rounded-[10px] mx-auto flex items-center justify-center"
        style={{
          backgroundColor: "var(--cancelado-fondo)",
          color: "var(--cancelado)",
        }}
      >
        <BoxikIcon name="alerta" size={20} />
      </div>
      <h3 className="text-[16px] font-semibold">{title}</h3>
      <p className="text-[14px] text-[var(--texto-2)]">{description}</p>
      {onRetry && (
        <Button type="button" variant="secondary" onClick={onRetry}>
          Reintentar
        </Button>
      )}
    </div>
  );
}
