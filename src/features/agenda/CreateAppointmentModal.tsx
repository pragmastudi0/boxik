import { useState } from "react";
import { toast } from "sonner";
import type { AgendaService } from "@/features/agenda/agenda-model";
import { AvailabilityPicker } from "@/features/agenda/AvailabilityPicker";
import { usePermission } from "@/features/workspaces/useWorkspace";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { formatMoneyFromMinor } from "@/shared/lib/money";
import { formatPlateForDisplay, type PlateFormat } from "@/shared/lib/plate";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { zonedToIso } from "@/shared/lib/workspace-time";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { FormField } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

export function CreateAppointmentModal({
  open,
  onOpenChange,
  wsId,
  timeZone,
  defaultDateStr,
  customers,
  vehicles,
  boxes,
  services,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  wsId: string;
  timeZone: string;
  defaultDateStr: string;
  customers: Array<{ id: string; full_name: string }>;
  vehicles: Array<{
    id: string;
    customer_id: string;
    brand: string;
    model: string;
    plate_normalized: string | null;
    plate_format: string;
  }>;
  boxes: Array<{ id: string; name: string }>;
  services: AgendaService[];
  onCreated: () => Promise<void>;
}) {
  const canReceive = usePermission("appointments.receive");
  const canAuthorizeOffHours = usePermission("appointments.schedule_exception");
  const isOnline = useOnlineStatus();
  const supabase = getSupabaseClient();

  const [customerId, setCustomerId] = useState(customers[0]?.id ?? "");
  const customerVehicles = vehicles.filter((v) => v.customer_id === customerId);
  const [vehicleId, setVehicleId] = useState(customerVehicles[0]?.id ?? "");
  const [boxId, setBoxId] = useState(boxes[0]?.id ?? "");
  const [dateStr, setDateStr] = useState(defaultDateStr);
  const [timeStr, setTimeStr] = useState("10:00");
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>(
    services[0] ? [services[0].id] : [],
  );
  const [isWalkIn, setIsWalkIn] = useState(false);
  const [notes, setNotes] = useState("");
  const [offHoursReason, setOffHoursReason] = useState("");
  const [busy, setBusy] = useState(false);

  const handleCustomerChange = (nextCustId: string) => {
    setCustomerId(nextCustId);
    const firstVeh = vehicles.find((v) => v.customer_id === nextCustId);
    setVehicleId(firstVeh?.id ?? "");
  };

  const toggleService = (svcId: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(svcId)
        ? prev.filter((id) => id !== svcId)
        : [...prev, svcId],
    );
  };

  const selectedTotalMinor = services
    .filter((s) => selectedServiceIds.includes(s.id))
    .reduce((acc, s) => acc + s.price_minor, 0);
  const selectedTotalMinutes = services
    .filter((s) => selectedServiceIds.includes(s.id))
    .reduce((acc, s) => acc + s.estimated_minutes, 0);

  const handleSubmit = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (!supabase || !wsId || !customerId || !vehicleId) return;
    if (selectedServiceIds.length === 0) {
      toast.error("Seleccioná al menos un servicio.");
      return;
    }
    if (!isWalkIn && (!dateStr || !timeStr)) {
      toast.error("Elegí la fecha y la hora del turno.");
      return;
    }
    setBusy(true);
    try {
      const startIso = isWalkIn
        ? new Date().toISOString()
        : zonedToIso(dateStr, timeStr, timeZone);

      const { error } = await supabase.rpc("create_appointment", {
        p_workspace_id: wsId,
        p_customer_id: customerId,
        p_vehicle_id: vehicleId,
        p_box_id: (boxId || null) as unknown as string,
        p_scheduled_start: startIso,
        p_service_ids: selectedServiceIds,
        p_is_walk_in: isWalkIn,
        p_notes: notes.trim() || undefined,
        p_off_hours_reason: offHoursReason.trim() || undefined,
      });

      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }

      toast.success(
        isWalkIn ? "Vehículo recibido en planta." : "Turno reservado.",
      );
      await onCreated();
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[580px]">
        <DialogHeader>
          <DialogTitle>Nuevo turno o recepción</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="px-6 py-4 space-y-4 max-h-[75vh] overflow-y-auto"
        >
          {canReceive && (
            <label
              className="flex items-center gap-2 text-[14px] font-medium cursor-pointer"
              data-tour="appointment-walkin"
            >
              <input
                type="checkbox"
                checked={isWalkIn}
                onChange={(e) => {
                  setIsWalkIn(e.target.checked);
                }}
              />
              <span>
                Recepción directa sin turno previo (entra como Recibido)
              </span>
            </label>
          )}

          <div
            className="grid grid-cols-1 md:grid-cols-2 gap-3"
            data-tour="appointment-customer"
          >
            <FormField label="Cliente" htmlFor="ag-cust" required>
              <select
                id="ag-cust"
                value={customerId}
                onChange={(e) => {
                  handleCustomerChange(e.target.value);
                }}
                className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
              >
                <option value="">Seleccionar cliente...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Vehículo" htmlFor="ag-veh" required>
              <select
                id="ag-veh"
                value={vehicleId}
                onChange={(e) => {
                  setVehicleId(e.target.value);
                }}
                className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
              >
                <option value="">Seleccionar vehículo...</option>
                {customerVehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {formatPlateForDisplay(
                      v.plate_normalized,
                      v.plate_format as PlateFormat,
                    )}{" "}
                    · {v.brand} {v.model}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          <div
            className="grid grid-cols-1 md:grid-cols-3 gap-3"
            data-tour="appointment-schedule"
          >
            <FormField label="Box" htmlFor="ag-box">
              <select
                id="ag-box"
                value={boxId}
                onChange={(e) => {
                  setBoxId(e.target.value);
                }}
                className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
              >
                <option value="">Sin box asignado</option>
                {boxes.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Fecha" htmlFor="ag-date">
              <Input
                id="ag-date"
                type="date"
                disabled={isWalkIn}
                value={dateStr}
                onChange={(e) => {
                  setDateStr(e.target.value);
                }}
              />
            </FormField>

            <FormField label="Hora" htmlFor="ag-time">
              <Input
                id="ag-time"
                type="time"
                disabled={isWalkIn}
                value={timeStr}
                onChange={(e) => {
                  setTimeStr(e.target.value);
                }}
              />
            </FormField>
          </div>

          <div data-tour="appointment-services">
            <div className="text-[13px] font-medium mb-2">
              Servicios ({selectedServiceIds.length} seleccionados ·{" "}
              {selectedTotalMinutes} min ·{" "}
              <span className="num-tabular font-semibold">
                {formatMoneyFromMinor(selectedTotalMinor)}
              </span>
              )
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto border border-[var(--borde)] rounded-[8px] p-2.5">
              {services.map((s) => {
                const checked = selectedServiceIds.includes(s.id);
                return (
                  <label
                    key={s.id}
                    className="flex items-start gap-2 text-[13px] cursor-pointer p-1.5 rounded-[6px] hover:bg-black/[0.03]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        toggleService(s.id);
                      }}
                    />
                    <span className="flex-1">
                      <span className="font-medium block">{s.name}</span>
                      <span className="text-[12px] text-[var(--texto-3)] num-tabular">
                        {formatMoneyFromMinor(s.price_minor)} ·{" "}
                        {s.estimated_minutes} min
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {!isWalkIn && (
            <div data-tour="appointment-availability">
              <AvailabilityPicker
                wsId={wsId}
                timeZone={timeZone}
                boxId={boxId}
                dateStr={dateStr}
                timeStr={timeStr}
                durationMinutes={selectedTotalMinutes}
                onPick={setTimeStr}
                canAuthorizeOffHours={canAuthorizeOffHours}
                offHoursReason={offHoursReason}
                onOffHoursReasonChange={setOffHoursReason}
              />
            </div>
          )}

          {isWalkIn && canAuthorizeOffHours && (
            <FormField
              label="Motivo, si es fuera del horario de atención"
              htmlFor="ag-off-hours"
            >
              <Input
                id="ag-off-hours"
                value={offHoursReason}
                onChange={(e) => {
                  setOffHoursReason(e.target.value);
                }}
              />
            </FormField>
          )}

          <FormField label="Notas" htmlFor="ag-notes">
            <Input
              id="ag-notes"
              placeholder="Indicaciones especiales para el equipo"
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
              }}
            />
          </FormField>

          <DialogFooter className="px-0 pb-0" data-tour="appointment-submit">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={!isOnline || !customerId || !vehicleId}
              loading={busy}
            >
              {isWalkIn ? "Recibir vehículo" : "Confirmar turno"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
