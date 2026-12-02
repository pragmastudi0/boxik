import { useQuery } from "@tanstack/react-query";
import {
  usePermission,
  useWorkspace,
} from "@/features/workspaces/useWorkspace";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { Badge } from "@/shared/ui/badge";
import { Card } from "@/shared/ui/card";

export function AuditLogsPage() {
  const { activeWorkspace } = useWorkspace();
  const canReadAudit = usePermission("audit.read");
  const supabase = getSupabaseClient();
  const wsId = activeWorkspace?.workspace_id ?? "";

  const auditQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "audit-logs"),
    enabled: Boolean(supabase && wsId && canReadAudit),
    queryFn: async () => {
      if (!supabase) return [];
      const { data, error } = await supabase
        .from("audit_logs")
        .select(
          "id, workspace_id, actor_user_id, actor_is_platform_admin, action, entity_type, entity_id, before, after, created_at",
        )
        .eq("workspace_id", wsId)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data;
    },
  });

  if (!canReadAudit) {
    return (
      <Card>
        <EmptyState
          title="Acceso restringido"
          description="Tu rol actual no tiene el permiso audit.read para ver la auditoría del espacio."
        />
      </Card>
    );
  }

  if (auditQuery.isLoading) {
    return <LoadingSkeleton rows={6} />;
  }

  if (auditQuery.isError) {
    return (
      <ErrorState
        description="No pudimos cargar el registro de auditoría."
        onRetry={() => {
          void auditQuery.refetch();
        }}
      />
    );
  }

  const logs = auditQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[24px] leading-[32px]">
          Auditoría del espacio
        </h1>
        <p className="text-[14px] text-[var(--texto-3)]">
          Registro inmutable (append-only) de eventos sensibles en{" "}
          <strong>{activeWorkspace?.name}</strong>.
        </p>
      </div>

      {logs.length === 0 ? (
        <Card>
          <EmptyState
            title="Sin eventos registrados todavía"
            description="Las invitaciones, cambios de rol, revocaciones y cambios de configuración quedan trazados aquí."
          />
        </Card>
      ) : (
        <Card className="p-4 md:p-5 divide-y divide-[var(--borde)]">
          {logs.map((row) => (
            <div
              key={row.id}
              className="py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-2"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="neutral" className="font-mono-data">
                    {row.action}
                  </Badge>
                  <span className="text-[13px] font-medium">
                    {row.entity_type}
                  </span>
                  {row.entity_id && (
                    <span className="text-[12px] font-mono-data text-[var(--texto-3)]">
                      #{row.entity_id.slice(0, 8)}
                    </span>
                  )}
                </div>
                {row.after && (
                  <pre className="text-[11px] font-mono-data text-[var(--texto-3)] whitespace-pre-wrap break-all">
                    {JSON.stringify(row.after)}
                  </pre>
                )}
              </div>
              <div className="text-[12px] font-mono-data text-[var(--texto-3)] shrink-0">
                {new Date(row.created_at).toLocaleString("es-AR")}
              </div>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
