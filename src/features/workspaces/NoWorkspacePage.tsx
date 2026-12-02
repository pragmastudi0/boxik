import { Link, Navigate } from "react-router";
import { useAuth } from "@/features/auth/useAuth";
import { useWorkspace } from "@/features/workspaces/useWorkspace";
import { BoxikLogoHorizontal } from "@/shared/components/BoxikIcons";
import { ConnectivityBanner } from "@/shared/components/ConnectivityBanner";
import { EmptyState } from "@/shared/components/EmptyState";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";

export function NoWorkspacePage() {
  const { user, signOut } = useAuth();
  const { workspaces, workspacesLoading } = useWorkspace();

  if (!workspacesLoading && workspaces.length > 0) {
    return <Navigate to="/espacios" replace />;
  }

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: "var(--fondo)", color: "var(--texto)" }}
    >
      <ConnectivityBanner />

      <header className="border-b border-[var(--borde)] bg-[var(--superficie)]">
        <div className="max-w-[760px] mx-auto px-4 h-16 flex items-center justify-between">
          <BoxikLogoHorizontal height={24} variant="color" />
          <div className="flex items-center gap-3">
            <Link to="/perfil" className="text-[13px] font-medium underline">
              Mi perfil
            </Link>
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
        <Card className="w-full max-w-[540px] p-6">
          <EmptyState
            title="Sin espacios de trabajo activos"
            description={`La cuenta ${user?.email ?? ""} no tiene membresías activas asignadas en este momento. Solicitá una invitación al administrador de tu empresa.`}
            actionLabel="Cerrar sesión"
            onAction={() => {
              void signOut();
            }}
          />
        </Card>
      </main>
    </div>
  );
}
