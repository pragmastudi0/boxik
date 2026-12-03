import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  usePermission,
  useWorkspace,
} from "@/features/workspaces/useWorkspace";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import {
  StatusChip,
  type OperationalStatus,
} from "@/shared/components/StatusChip";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { DEFAULT_TIME_ZONE, formatInZone } from "@/shared/lib/workspace-time";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";

interface ServiceJsonItem {
  id: string;
  name: string;
  estimated_minutes: number;
}

export function MyJobsPage() {
  const { activeWorkspace } = useWorkspace();
  const canReadAssigned = usePermission("jobs.read_assigned");
  const canReadAgenda = usePermission("agenda.read");
  const canWork = usePermission("appointments.work");
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const wsId = activeWorkspace?.workspace_id ?? "";

  const [includeCompleted, setIncludeCompleted] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const jobsQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "my-jobs", { includeCompleted }),
    enabled: Boolean(supabase && wsId && (canReadAssigned || canReadAgenda)),
    queryFn: async () => {
      if (!supabase) return [];
      const { data, error } = await supabase.rpc("get_my_assigned_jobs", {
        p_workspace_id: wsId,
        p_include_completed: includeCompleted,
      });
      if (error) throw error;
      return data;
    },
  });

  const handleAdvance = async (
    appointmentId: string,
    toStatus: "in_progress" | "ready",
  ) => {
    if (!supabase) return;
    setBusyId(appointmentId);
    try {
      const { error } = await supabase.rpc("transition_appointment", {
        p_appointment_id: appointmentId,
        p_to_status: toStatus,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success(
        toStatus === "in_progress"
          ? "Trabajo iniciado."
          : "Vehículo marcado como listo.",
      );
      await queryClient.invalidateQueries({
        queryKey: workspaceQueryKey(wsId, "my-jobs"),
      });
    } finally {
      setBusyId(null);
    }
  };

  if (!canReadAssigned && !canReadAgenda) {
    return (
      <Card>
        <EmptyState
          title="Acceso restringido"
          description="Tu rol no tiene permiso para consultar trabajos asignados."
        />
      </Card>
    );
  }

  if (jobsQuery.isLoading) {
    return <LoadingSkeleton rows={4} />;
  }

  if (jobsQuery.isError) {
    return (
      <ErrorState
        description="No pudimos cargar tus trabajos asignados."
        onRetry={() => {
          void jobsQuery.refetch();
        }}
      />
    );
  }

  const jobs = jobsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">
            Mis trabajos asignados
          </h1>
          <p className="text-[14px] text-[var(--texto-3)]">
            Cola operativa acotada a tus vehículos asignados (sin exposición de
            datos comerciales).
          </p>
        </div>

        <label
          className="flex items-center gap-2 text-[13px] text-[var(--texto-2)] cursor-pointer"
          data-tour="jobs-completed-toggle"
        >
          <input
            type="checkbox"
            checked={includeCompleted}
            onChange={(e) => {
              setIncludeCompleted(e.target.checked);
            }}
          />
          <span>Incluir entregados / finalizados</span>
        </label>
      </div>

      {jobs.length === 0 ? (
        <Card data-tour="jobs-list">
          <EmptyState
            title="Sin trabajos asignados"
            description="Cuando recepción o administración te asigne un vehículo, aparecerá aquí."
          />
        </Card>
      ) : (
        <div
          className="grid grid-cols-1 md:grid-cols-2 gap-4"
          data-tour="jobs-list"
        >
          {jobs.map((job) => {
            const svcs = Array.isArray(job.services)
              ? (job.services as unknown as ServiceJsonItem[])
              : [];
            return (
              <Card key={job.assignment_id} className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="neutral" className="patente">
                    {job.vehicle_plate}
                  </Badge>
                  <StatusChip status={job.status as OperationalStatus} />
                </div>

                <div>
                  <h2 className="text-[16px] font-semibold">
                    {job.vehicle_brand} {job.vehicle_model}
                    {job.vehicle_color ? ` · ${job.vehicle_color}` : ""}
                  </h2>
                  <p className="text-[13px] text-[var(--texto-3)]">
                    Cliente: {job.customer_first_name} ·{" "}
                    {job.box_name || "Sin box"} ·{" "}
                    {formatInZone(
                      job.scheduled_start,
                      "dd/MM HH:mm",
                      activeWorkspace?.timezone ?? DEFAULT_TIME_ZONE,
                    )}
                  </p>
                </div>

                {svcs.length > 0 && (
                  <ul className="space-y-1 text-[13px] border-t border-[var(--borde)] pt-2.5">
                    {svcs.map((s) => (
                      <li key={s.id} className="flex justify-between">
                        <span>{s.name}</span>
                        <span className="text-[var(--texto-3)] num-tabular">
                          {s.estimated_minutes} min
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                {job.vehicle_notes && (
                  <p className="text-[12px] text-[var(--texto-2)] bg-black/[0.03] rounded-[6px] p-2">
                    Cuidado vehículo: {job.vehicle_notes}
                  </p>
                )}

                {job.notes && (
                  <p className="text-[12px] text-[var(--texto-2)] bg-black/[0.03] rounded-[6px] p-2">
                    Indicaciones del turno: {job.notes}
                  </p>
                )}

                {canWork && (
                  <div className="pt-2 flex flex-wrap gap-2">
                    {job.status === "received" && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={!isOnline || busyId === job.appointment_id}
                        loading={busyId === job.appointment_id}
                        onClick={() => {
                          void handleAdvance(job.appointment_id, "in_progress");
                        }}
                      >
                        Iniciar lavado
                      </Button>
                    )}
                    {job.status === "in_progress" && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={!isOnline || busyId === job.appointment_id}
                        loading={busyId === job.appointment_id}
                        onClick={() => {
                          void handleAdvance(job.appointment_id, "ready");
                        }}
                      >
                        Marcar listo
                      </Button>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
