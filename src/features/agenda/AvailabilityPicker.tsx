import { useQuery } from "@tanstack/react-query";
import { fetchAllPages } from "@/shared/lib/fetch-all";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { formatInZone, zonedToIso } from "@/shared/lib/workspace-time";
import { Alert } from "@/shared/ui/alert";
import { FormField } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

/**
 * Horarios libres del box según horario de atención, excepciones y turnos
 * existentes (FR-AGD-03). Es una ayuda: la base impide los solapamientos y
 * exige permiso y motivo fuera de horario (D-11).
 */
export function AvailabilityPicker({
  wsId,
  timeZone,
  boxId,
  dateStr,
  timeStr,
  durationMinutes,
  onPick,
  canAuthorizeOffHours,
  offHoursReason,
  onOffHoursReasonChange,
}: {
  wsId: string;
  timeZone: string;
  boxId: string;
  dateStr: string;
  timeStr: string;
  durationMinutes: number;
  onPick: (timeStr: string) => void;
  canAuthorizeOffHours: boolean;
  offHoursReason: string;
  onOffHoursReasonChange: (reason: string) => void;
}) {
  const supabase = getSupabaseClient();
  const duration = Math.max(5, durationMinutes);

  const slotsQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "agenda", "availability", {
      dateStr,
      duration,
    }),
    enabled: Boolean(supabase && wsId && dateStr && durationMinutes > 0),
    queryFn: async () => {
      if (!supabase) return [];
      return fetchAllPages((from, to) =>
        supabase
          .rpc("check_availability", {
            p_workspace_id: wsId,
            p_date: dateStr,
            p_duration_minutes: duration,
          })
          .range(from, to),
      );
    },
  });

  if (durationMinutes === 0 || !dateStr) return null;
  if (slotsQuery.isError) {
    return (
      <Alert variant="warning">
        No pudimos consultar los horarios libres. Igual podés cargar la hora a
        mano.
      </Alert>
    );
  }
  if (!slotsQuery.data) return null;

  const offHoursNotice = (detail: string) => (
    <>
      <Alert variant="warning">
        {detail}{" "}
        {canAuthorizeOffHours
          ? "Podés autorizarlo como excepción: el motivo queda registrado en el historial y en auditoría."
          : "Tu rol no puede reservarlo. Pedile a quien administra tu espacio que autorice la excepción."}
      </Alert>
      {canAuthorizeOffHours && (
        <FormField label="Motivo de la excepción" htmlFor="ag-off-hours">
          <Input
            id="ag-off-hours"
            placeholder="Ej. Cliente de flota, coordinado con el encargado"
            value={offHoursReason}
            onChange={(e) => {
              onOffHoursReasonChange(e.target.value);
            }}
          />
        </FormField>
      )}
    </>
  );

  const slots = slotsQuery.data;
  const first = slots[0];
  const last = slots[slots.length - 1];
  if (!first || !last) {
    return (
      <div className="space-y-2">
        {offHoursNotice(
          "El lavadero no atiende en esa fecha o el turno no entra en el horario.",
        )}
      </div>
    );
  }

  const start = timeStr
    ? new Date(zonedToIso(dateStr, timeStr, timeZone)).getTime()
    : null;
  const outOfHours =
    start !== null &&
    (start < new Date(first.slot_start).getTime() ||
      start + duration * 60_000 > new Date(last.slot_end).getTime());

  const free = boxId
    ? slots.filter(
        (s) =>
          s.box_id === boxId &&
          s.is_available &&
          new Date(s.slot_start).getTime() >= slotsQuery.dataUpdatedAt,
      )
    : [];

  return (
    <div className="space-y-2">
      {outOfHours &&
        offHoursNotice(
          `Ese horario queda fuera de la atención del lavadero (${formatInZone(first.slot_start, "HH:mm", timeZone)} a ${formatInZone(last.slot_end, "HH:mm", timeZone)}).`,
        )}
      {boxId && (
        <div>
          <div className="text-[13px] font-medium mb-1.5">Horarios libres</div>
          {free.length === 0 ? (
            <p className="text-[13px] text-[var(--texto-3)]">
              No quedan horarios libres en este box para esa fecha.
            </p>
          ) : (
            <div
              className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto"
              role="group"
              aria-label="Horarios libres"
            >
              {free.map((s) => {
                const label = formatInZone(s.slot_start, "HH:mm", timeZone);
                return (
                  <button
                    key={s.slot_start}
                    type="button"
                    aria-pressed={label === timeStr}
                    onClick={() => {
                      onPick(label);
                    }}
                    className="focus-boxik h-8 px-2.5 rounded-[6px] border border-[var(--borde-campo)] text-[13px] num-tabular cursor-pointer aria-pressed:border-[var(--texto)] aria-pressed:font-semibold"
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
