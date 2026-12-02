import { useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { useAuth } from "@/features/auth/useAuth";
import { type UserWorkspaceSummary } from "@/features/workspaces/workspace-context";
import { BoxikLogoHorizontal } from "@/shared/components/BoxikIcons";
import { ConnectivityBanner } from "@/shared/components/ConnectivityBanner";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";

export function SuspendedWorkspacePage({
  workspace,
  canSwitchWorkspace,
}: {
  workspace: UserWorkspaceSummary;
  canSwitchWorkspace: boolean;
}) {
  const { signOut } = useAuth();
  const isOnline = useOnlineStatus();
  const navigate = useNavigate();
  const supabase = getSupabaseClient();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const handleExport = async () => {
    if (!supabase) return;
    setExportError(null);
    setExporting(true);
    try {
      const { data, error } = await supabase.rpc(
        "export_suspended_workspace_data",
        {
          p_workspace_id: workspace.workspace_id,
        },
      );
      if (error) {
        setExportError(mapDatabaseErrorMessage(error));
        return;
      }
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `boxik-${workspace.slug}-export.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success("Exportación de datos descargada.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: "var(--fondo)", color: "var(--texto)" }}
    >
      <ConnectivityBanner />

      <header className="border-b border-[var(--borde)] bg-[var(--superficie)]">
        <div className="max-w-[760px] mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <BoxikLogoHorizontal height={24} variant="color" />
          <div className="flex items-center gap-2">
            {canSwitchWorkspace && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  void navigate("/espacios");
                }}
              >
                Mis espacios
              </Button>
            )}
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => {
                void signOut();
              }}
            >
              Cerrar sesión
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <Card className="w-full max-w-[580px] p-6 space-y-5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h1 className="font-display text-[22px] leading-[28px]">
              {workspace.name}
            </h1>
            <Badge variant="warning">Espacio suspendido</Badge>
          </div>

          <Alert variant="warning">
            <span>
              Este espacio de trabajo se encuentra temporalmente suspendido y no
              permite operaciones comerciales ni ediciones.
              {workspace.suspended_reason
                ? ` Motivo: ${workspace.suspended_reason}`
                : ""}
            </span>
          </Alert>

          {workspace.is_owner ? (
            <div className="space-y-3 pt-2 border-t border-[var(--borde)]">
              <p className="text-[13px] text-[var(--texto-2)]">
                Como Propietario del espacio conservás acceso autónomo para
                descargar una copia de tus datos vigentes sin reactivar la
                operación ni depender de soporte.
              </p>
              {exportError && (
                <Alert variant="danger">
                  <span>{exportError}</span>
                </Alert>
              )}
              <Button
                type="button"
                variant="secondary"
                disabled={!isOnline || exporting}
                onClick={() => {
                  void handleExport();
                }}
              >
                {exporting
                  ? "Generando exportación…"
                  : "Exportar datos propios (JSON)"}
              </Button>
            </div>
          ) : (
            <p className="text-[13px] text-[var(--texto-3)]">
              Contactá al Propietario de tu empresa para obtener más información
              sobre la reactivación.
            </p>
          )}
        </Card>
      </main>
    </div>
  );
}
