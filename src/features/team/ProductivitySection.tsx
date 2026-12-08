import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import {
  periodRange,
  todayInZone,
  zonedToIso,
} from "@/shared/lib/workspace-time";
import { Card } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";

export function ProductivitySection({
  wsId,
  timeZone,
}: {
  wsId: string;
  timeZone: string;
}) {
  const supabase = getSupabaseClient();
  // null = mes en curso en la zona del lavadero
  const [pickedFrom, setFromDate] = useState<string | null>(null);
  const [pickedTo, setToDate] = useState<string | null>(null);
  const today = todayInZone(timeZone);
  const fromDate = pickedFrom ?? `${today.slice(0, 8)}01`;
  const toDate = pickedTo ?? today;

  const query = useQuery({
    queryKey: workspaceQueryKey(wsId, "productivity", { fromDate, toDate }),
    enabled: Boolean(supabase && wsId),
    queryFn: async () => {
      if (!supabase) return [];
      const { data, error } = await supabase.rpc("productivity_by_employee", {
        p_workspace_id: wsId,
        p_from: zonedToIso(fromDate, "00:00", timeZone),
        p_to: periodRange(toDate, "day", timeZone).endIso,
      });
      if (error) throw error;
      return data;
    },
  });

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold">
            Productividad ponderada por complejidad
          </h2>
          <p className="text-[13px] text-[var(--texto-3)]">
            Los puntos de complejidad de trabajos compartidos se dividen
            equitativamente entre operarios asignados.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            aria-label="Desde"
            value={fromDate}
            onChange={(e) => {
              if (e.target.value) setFromDate(e.target.value);
            }}
            className="w-auto"
          />
          <Input
            type="date"
            aria-label="Hasta"
            value={toDate}
            onChange={(e) => {
              if (e.target.value) setToDate(e.target.value);
            }}
            className="w-auto"
          />
        </div>
      </div>

      {query.isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : query.isError ? (
        <ErrorState
          description="No pudimos cargar la productividad."
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[540px]">
            <thead>
              <tr className="border-b border-[var(--borde)] text-[12px] uppercase tracking-wider text-[var(--texto-3)]">
                <th className="py-2.5 px-3 font-semibold">Operario</th>
                <th className="py-2.5 px-3 font-semibold text-right">
                  Vehículos
                </th>
                <th className="py-2.5 px-3 font-semibold text-right">
                  Servicios
                </th>
                <th className="py-2.5 px-3 font-semibold text-right">
                  Minutos est.
                </th>
                <th className="py-2.5 px-3 font-semibold text-right">
                  Puntos ponderados
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--borde)] text-[14px]">
              {(query.data ?? []).map((p) => (
                <tr key={p.employee_id}>
                  <td className="py-2.5 px-3 font-medium">{p.employee_name}</td>
                  <td className="py-2.5 px-3 text-right num-tabular">
                    {p.vehicles_count}
                  </td>
                  <td className="py-2.5 px-3 text-right num-tabular">
                    {p.services_count}
                  </td>
                  <td className="py-2.5 px-3 text-right num-tabular">
                    {p.estimated_minutes_total} min
                  </td>
                  <td className="py-2.5 px-3 text-right num-tabular font-semibold">
                    {p.weighted_complexity_points}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
