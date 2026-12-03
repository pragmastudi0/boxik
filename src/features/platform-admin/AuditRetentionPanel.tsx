import { useQuery } from "@tanstack/react-query";
import { getSupabaseClient } from "@/shared/lib/supabase";

interface RetentionPreview {
  purge_enabled: boolean;
  cutoff: string;
  eligible_count: number;
  excluded_expired: {
    financial: number;
    protected: number;
    unclassified: number;
    on_hold: number;
  };
  active_holds: Array<{ id: string; reason: string }>;
  recent_runs: Array<{
    id: number;
    started_at: string;
    status: "completed" | "skipped" | "failed";
    deleted_count: number;
  }>;
}

const RUN_STATUS_LABELS = {
  completed: "Completada",
  skipped: "Omitida",
  failed: "Falló",
};

/**
 * Simulación de la limpieza (D-16). Solo lectura: la activación y la ejecución
 * se hacen por RPC, pendientes de aprobación (ver docs/DEPLOYMENT.md).
 */
export function AuditRetentionPanel() {
  const supabase = getSupabaseClient();
  const previewQuery = useQuery({
    queryKey: ["platform", "audit-retention"],
    enabled: Boolean(supabase),
    queryFn: async () => {
      if (!supabase) return null;
      const { data, error } = await supabase.rpc(
        "platform_audit_retention_preview",
      );
      if (error) throw error;
      return data as unknown as RetentionPreview;
    },
  });

  if (previewQuery.isError) {
    return (
      <p className="text-[12px] text-[#A9B0B6]">
        No pudimos calcular la simulación de limpieza.
      </p>
    );
  }
  const preview = previewQuery.data;
  if (!preview) return null;
  const excluded = preview.excluded_expired;

  return (
    <div className="space-y-1.5 text-[12px] text-[#A9B0B6] border-t border-white/10 pt-3">
      <p className="text-[13px] font-semibold text-[#F5F6F6]">
        {preview.purge_enabled ? "Limpieza activa" : "Limpieza inactiva"}
      </p>
      <p>
        Simulación al {new Date(preview.cutoff).toLocaleDateString("es-AR")}:{" "}
        {preview.eligible_count} eventos operativos vencidos se eliminarían.
      </p>
      <p>
        Vencidos que se conservan: {excluded.financial} financieros,{" "}
        {excluded.protected} protegidos, {excluded.unclassified} sin clasificar
        y {excluded.on_hold} retenidos por incidentes.
      </p>
      {preview.active_holds.map((h) => (
        <p key={h.id}>Retención vigente: {h.reason}</p>
      ))}
      {preview.recent_runs.map((r) => (
        <p key={r.id}>
          {new Date(r.started_at).toLocaleString("es-AR")} ·{" "}
          {RUN_STATUS_LABELS[r.status]} · {r.deleted_count} eliminados
        </p>
      ))}
    </div>
  );
}
