import { Link, Navigate, useNavigate } from "react-router";
import { useAuth } from "@/features/auth/useAuth";
import { useWorkspace } from "@/features/workspaces/useWorkspace";
import { BoxikLogoHorizontal } from "@/shared/components/BoxikIcons";
import { ConnectivityBanner } from "@/shared/components/ConnectivityBanner";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";

export function WorkspaceSelectorPage() {
  const { user, profile, signOut } = useAuth();
  const { workspaces, workspacesLoading, setActiveSlug } = useWorkspace();
  const navigate = useNavigate();

  if (!workspacesLoading && workspaces.length === 0) {
    return <Navigate to="/sin-espacio" replace />;
  }

  const singleWorkspace = workspaces.length === 1 ? workspaces[0] : undefined;
  if (!workspacesLoading && singleWorkspace) {
    return <Navigate to={`/w/${singleWorkspace.slug}`} replace />;
  }

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: "var(--fondo)", color: "var(--texto)" }}
    >
      <ConnectivityBanner />

      <header className="border-b border-[var(--borde)] bg-[var(--superficie)]">
        <div className="max-w-[960px] mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <BoxikLogoHorizontal height={24} variant="color" />
          <div className="flex items-center gap-3">
            <Link to="/perfil" className="text-[13px] font-medium underline">
              {profile?.full_name || user?.email || "Mi perfil"}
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

      <main className="max-w-[960px] w-full mx-auto px-4 py-8 space-y-6">
        <div className="space-y-1">
          <h1 className="font-display text-[24px] leading-[32px]">
            Seleccionar espacio de trabajo
          </h1>
          <p className="text-[14px] text-[var(--texto-3)]">
            Elegí el lavadero que querés operar. Cada espacio mantiene sus datos
            y permisos completamente aislados.
          </p>
        </div>

        {workspacesLoading ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {workspaces.map((ws) => (
              <Card
                key={ws.workspace_id}
                className="p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[12px] font-medium text-[var(--texto-3)]">
                      {ws.organization_name}
                    </span>
                    <Badge
                      variant={ws.status === "active" ? "success" : "warning"}
                    >
                      {ws.status === "active" ? "Activo" : "Suspendido"}
                    </Badge>
                  </div>
                  <h2 className="text-[18px] font-semibold">{ws.name}</h2>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="neutral">{ws.role_name}</Badge>
                    <span className="text-[12px] font-mono-data text-[var(--texto-3)]">
                      /{ws.slug}
                    </span>
                  </div>
                </div>

                <Button
                  type="button"
                  variant={ws.status === "active" ? "primary" : "secondary"}
                  onClick={() => {
                    setActiveSlug(ws.slug);
                    void navigate(`/w/${ws.slug}`);
                  }}
                >
                  {ws.status === "active"
                    ? "Ingresar al espacio"
                    : "Ver estado del espacio"}
                </Button>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
