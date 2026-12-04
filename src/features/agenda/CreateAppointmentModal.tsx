import { useRef, useState } from "react";
import { toast } from "sonner";
import type { AgendaService } from "@/features/agenda/agenda-model";
import { AvailabilityPicker } from "@/features/agenda/AvailabilityPicker";
import { IntakePicker } from "@/features/agenda/IntakePicker";
import { submitLabel } from "@/features/agenda/intake-model";
import { useAppointmentIntake } from "@/features/agenda/useAppointmentIntake";
import { usePermission } from "@/features/workspaces/useWorkspace";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { formatMoneyFromMinor } from "@/shared/lib/money";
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
  boxes,
  services,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  wsId: string;
  timeZone: string;
  defaultDateStr: string;
  boxes: Array<{ id: string; name: string }>;
  services: AgendaService[];
  onCreated: () => Promise<void>;
}) {
  const canReceive = usePermission("appointments.receive");
  const canAuthorizeOffHours = usePermission("appointments.schedule_exception");
  const isOnline = useOnlineStatus();
  const supabase = getSupabaseClient();

  const intake = useAppointmentIntake(wsId);
  const searchRef = useRef<HTMLInputElement>(null);
  // Una clave por apertura del formulario: el doble clic y los reintentos no duplican nada
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [showErrors, setShowErrors] = useState(false);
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

  const payload = intake.payload;
  const label = submitLabel({
    isWalkIn,
    newCustomer: intake.selection?.customer.kind === "new",
    newVehicle: intake.selection?.vehicle?.kind === "new",
  });

  const handleSubmit = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (busy || !supabase || !wsId) return;
    if (!payload) {
      setShowErrors(true);
      toast.error(intake.blocker ?? "Completá el cliente y el vehículo.");
      if (!intake.selection) searchRef.current?.focus();
      return;
    }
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

      // Una sola operación atómica: si la reserva falla, no queda ningún alta
      const { error } = await supabase.rpc("create_appointment_with_intake", {
        p_workspace_id: wsId,
        p_idempotency_key: idempotencyKey,
        p_customer_id: payload.customerId,
        p_new_customer: payload.newCustomer
          ? {
              full_name: payload.newCustomer.full_name,
              phone_raw: payload.newCustomer.phone_raw,
              phone_e164: payload.newCustomer.phone_e164,
            }
          : undefined,
        p_vehicle_id: payload.vehicleId,
        p_new_vehicle: payload.newVehicle
          ? {
              plate_raw: payload.newVehicle.plate_raw,
              plate_format: payload.newVehicle.plate_format,
              vehicle_type: payload.newVehicle.vehicle_type,
              brand: payload.newVehicle.brand,
              model: payload.newVehicle.model,
              color: payload.newVehicle.color,
            }
          : undefined,
        p_box_id: boxId || undefined,
        p_scheduled_start: startIso,
        p_service_ids: selectedServiceIds,
        p_is_walk_in: isWalkIn,
        p_notes: notes.trim() || undefined,
        p_off_hours_reason: offHoursReason.trim() || undefined,
      });

      if (error) {
        // Los datos cargados se conservan para corregir y reintentar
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
      <DialogContent
        className="max-w-[580px]"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          searchRef.current?.focus();
        }}
      >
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

          <IntakePicker
            intake={intake}
            showErrors={showErrors}
            searchRef={searchRef}
          />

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
            <Button type="submit" disabled={!isOnline} loading={busy}>
              {label}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
