import { Link } from "react-router";
import { useAuth } from "@/features/auth/useAuth";
import {
  usePermission,
  useWorkspace,
} from "@/features/workspaces/useWorkspace";
import { EmptyState } from "@/shared/components/EmptyState";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";

export function WorkspaceOverviewPage() {
  const { user, profile } = useAuth();
  const { activeWorkspace, permissions, permissionsLoading, workspaces } =
    useWorkspace();
  const canReadMembers = usePermission("members.read");
  const canManageSettings = usePermission("workspace.settings.manage");
  const canReadAudit = usePermission("audit.read");

  if (!activeWorkspace || permissionsLoading) {
    return <LoadingSkeleton rows={5} />;
  }

  const permList = Array.from(permissions).sort();
  const basePath = `/w/${activeWorkspace.slug}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">
            {activeWorkspace.name}
          </h1>
          <p className="text-[14px] text-[var(--texto-3)]">
            {activeWorkspace.organization_name} · Sesión activa como{" "}
            <span className="font-medium text-[var(--texto-2)]">
              {profile?.full_name || user?.email}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success">Espacio activo</Badge>
          <Badge variant="neutral">{activeWorkspace.role_name}</Badge>
        </div>
      </div>

      <Alert variant="info">
        <span>
          Núcleo multi-workspace y RBAC activo (Fase 2). La autorización se
          resuelve en PostgreSQL para cada consulta y RPC sin almacenar datos
          operativos en el navegador.
        </span>
      </Alert>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--texto-3)]">
              Aislamiento de espacio
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="text-[20px] font-bold font-mono-data">
              /{activeWorkspace.slug}
            </div>
            <p className="text-[13px] text-[var(--texto-3)]">
              Zona horaria: {activeWorkspace.timezone} · Moneda:{" "}
              {activeWorkspace.currency_code}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--texto-3)]">
              Permisos efectivos en BD
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="text-[20px] font-bold">
              {permList.length} permisos
            </div>
            <p className="text-[13px] text-[var(--texto-3)]">
              Rol asignado en este espacio: {activeWorkspace.role_name}.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--texto-3)]">
              Membresías del usuario
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="text-[20px] font-bold">
              {workspaces.length}{" "}
              {workspaces.length === 1 ? "espacio" : "espacios"}
            </div>
            <p className="text-[13px] text-[var(--texto-3)]">
              {workspaces.length > 1 ? (
                <Link to="/espacios" className="underline font-medium">
                  Cambiar entre espacios
                </Link>
              ) : (
                "Identidad aislada por organización y lavadero."
              )}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="p-5 space-y-3">
        <h2 className="text-[16px] font-semibold">
          Accesos habilitados en Fase 2
        </h2>
        <div className="flex flex-wrap gap-2">
          {canReadMembers && (
            <Link
              to={`${basePath}/equipo`}
              className="px-3 py-2 rounded-[8px] border border-[var(--borde)] text-[13px] font-medium hover:bg-[var(--superficie-2)]"
            >
              Equipo e invitaciones
            </Link>
          )}
          {canManageSettings && (
            <Link
              to={`${basePath}/configuracion`}
              className="px-3 py-2 rounded-[8px] border border-[var(--borde)] text-[13px] font-medium hover:bg-[var(--superficie-2)]"
            >
              Configuración del espacio
            </Link>
          )}
          {canReadAudit && (
            <Link
              to={`${basePath}/auditoria`}
              className="px-3 py-2 rounded-[8px] border border-[var(--borde)] text-[13px] font-medium hover:bg-[var(--superficie-2)]"
            >
              Registro de auditoría
            </Link>
          )}
          <Link
            to="/perfil"
            className="px-3 py-2 rounded-[8px] border border-[var(--borde)] text-[13px] font-medium hover:bg-[var(--superficie-2)]"
          >
            Mi perfil y sesiones
          </Link>
        </div>

        <div className="pt-2 border-t border-[var(--borde)]">
          <div className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--texto-3)] mb-2">
            Códigos de permiso activos en este workspace
          </div>
          <div className="flex flex-wrap gap-1.5">
            {permList.map((code) => (
              <Badge key={code} variant="neutral" className="font-mono-data">
                {code}
              </Badge>
            ))}
          </div>
        </div>
      </Card>

      <Card>
        <EmptyState
          title="Módulos operativos (Fases 3 a 7) aún sin habilitar"
          description="Clientes, vehículos, servicios, agenda de boxes, trabajos, caja y CRM WhatsApp se incorporarán progresivamente a partir de la Fase 3."
        />
      </Card>
    </div>
  );
}
