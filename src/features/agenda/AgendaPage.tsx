import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addDays,
  endOfMonth,
  endOfWeek,
  format,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { es } from "date-fns/locale";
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
import { formatMoneyFromMinor, parseUserMoneyInput } from "@/shared/lib/money";
import { formatPlateForDisplay, type PlateFormat } from "@/shared/lib/plate";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { FormField } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

type AgendaViewMode = "day" | "week" | "month";

interface AppointmentItem {
  id: string;
  customer_id: string;
  vehicle_id: string;
  box_id: string | null;
  status: OperationalStatus;
  is_walk_in: boolean;
  scheduled_start: string;
  scheduled_end: string;
  total_minor: number;
  version: number;
  notes: string | null;
  customer_name: string;
  vehicle_label: string;
  vehicle_plate: string;
  box_name: string;
  balance_due_minor: number;
  net_paid_minor: number;
}

const NEXT_TRANSITIONS: Record<
  OperationalStatus,
  Array<{
    to: OperationalStatus;
    label: string;
    perm: string;
    requiresReason?: boolean;
    variant?: "primary" | "secondary" | "destructive";
  }>
> = {
  reserved: [
    {
      to: "received",
      label: "Recibir vehículo",
      perm: "appointments.receive",
      variant: "primary",
    },
    {
      to: "no_show",
      label: "Marcar ausente",
      perm: "appointments.cancel",
      variant: "secondary",
    },
    {
      to: "cancelled",
      label: "Cancelar turno",
      perm: "appointments.cancel",
      requiresReason: true,
      variant: "destructive",
    },
  ],
  received: [
    {
      to: "in_progress",
      label: "Iniciar lavado",
      perm: "appointments.work",
      variant: "primary",
    },
    {
      to: "cancelled",
      label: "Cancelar turno",
      perm: "appointments.cancel",
      requiresReason: true,
      variant: "destructive",
    },
  ],
  in_progress: [
    {
      to: "ready",
      label: "Marcar listo",
      perm: "appointments.work",
      variant: "primary",
    },
    {
      to: "received",
      label: "Volver a recibido",
      perm: "appointments.update",
      requiresReason: true,
      variant: "secondary",
    },
  ],
  ready: [
    {
      to: "delivered",
      label: "Entregar vehículo",
      perm: "appointments.deliver",
      variant: "primary",
    },
    {
      to: "in_progress",
      label: "Reabrir trabajo",
      perm: "appointments.work",
      requiresReason: true,
      variant: "secondary",
    },
  ],
  delivered: [],
  cancelled: [
    {
      to: "reserved",
      label: "Reactivar reserva",
      perm: "appointments.update",
      requiresReason: true,
      variant: "secondary",
    },
  ],
  no_show: [
    {
      to: "reserved",
      label: "Reactivar reserva",
      perm: "appointments.update",
      requiresReason: true,
      variant: "secondary",
    },
  ],
};

function CreateAppointmentModal({
  open,
  onOpenChange,
  wsId,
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
  services: Array<{
    id: string;
    name: string;
    price_minor: number;
    estimated_minutes: number;
  }>;
  onCreated: () => Promise<void>;
}) {
  const canReceive = usePermission("appointments.receive");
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
    setBusy(true);
    try {
      const startIso = isWalkIn
        ? new Date().toISOString()
        : new Date(`${dateStr}T${timeStr}:00`).toISOString();

      const { error } = await supabase.rpc("create_appointment", {
        p_workspace_id: wsId,
        p_customer_id: customerId,
        p_vehicle_id: vehicleId,
        p_box_id: (boxId || null) as unknown as string,
        p_scheduled_start: startIso,
        p_service_ids: selectedServiceIds,
        p_is_walk_in: isWalkIn,
        p_notes: notes.trim() || undefined,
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
            <label className="flex items-center gap-2 text-[14px] font-medium cursor-pointer">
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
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

          <div>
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

          <DialogFooter className="px-0 pb-0">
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

function AppointmentDetailModal({
  item,
  wsId,
  onClose,
  onChanged,
  employees,
  paymentMethods,
}: {
  item: AppointmentItem;
  wsId: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
  employees: Array<{ id: string; full_name: string }>;
  paymentMethods: Array<{ id: string; name: string }>;
}) {
  const { hasPermission } = useWorkspace();
  const canAssign = usePermission("assignments.manage");
  const canPay = usePermission("payments.create");
  const isOnline = useOnlineStatus();
  const supabase = getSupabaseClient();

  const [reasonInput, setReasonInput] = useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(
    employees[0]?.id ?? "",
  );
  const [payAmountPesos, setPayAmountPesos] = useState(
    item.balance_due_minor > 0 ? String(item.balance_due_minor / 100) : "",
  );
  const [payMethodId, setPayMethodId] = useState(paymentMethods[0]?.id ?? "");
  const [busy, setBusy] = useState(false);

  const detailQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "appointment-detail", item.id),
    enabled: Boolean(supabase && wsId),
    queryFn: async () => {
      if (!supabase) return { services: [], assignments: [], events: [] };
      const [
        { data: svcs, error: sErr },
        { data: assigns, error: aErr },
        { data: evts, error: eErr },
      ] = await Promise.all([
        supabase
          .from("appointment_services")
          .select(
            "id, service_name_snapshot, line_total_minor, estimated_minutes_snapshot",
          )
          .eq("workspace_id", wsId)
          .eq("appointment_id", item.id),
        supabase
          .from("appointment_assignments")
          .select("id, employee_id, assignment_role, unassigned_at")
          .eq("workspace_id", wsId)
          .eq("appointment_id", item.id)
          .is("unassigned_at", null),
        supabase
          .from("appointment_status_events")
          .select("id, from_status, to_status, reason, occurred_at")
          .eq("workspace_id", wsId)
          .eq("appointment_id", item.id)
          .order("occurred_at", { ascending: true }),
      ]);
      if (sErr) throw sErr;
      if (aErr) throw aErr;
      if (eErr) throw eErr;
      return {
        services: svcs,
        assignments: assigns,
        events: evts,
      };
    },
  });

  const handleTransition = async (
    toStatus: OperationalStatus,
    requiresReason?: boolean,
  ) => {
    if (!supabase) return;
    if (requiresReason && reasonInput.trim().length < 2) {
      toast.error("Ingresá un motivo en el campo de texto antes de confirmar.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("transition_appointment", {
        p_appointment_id: item.id,
        p_to_status: toStatus,
        p_reason: reasonInput.trim() || undefined,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Estado actualizado.");
      await onChanged();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleAssign = async () => {
    if (!supabase || !selectedEmployeeId) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("assign_employee", {
        p_appointment_id: item.id,
        p_employee_id: selectedEmployeeId,
        p_role: "worker",
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Operario asignado al trabajo.");
      await detailQuery.refetch();
      await onChanged();
    } finally {
      setBusy(false);
    }
  };

  const handleUnassign = async (assignmentId: string) => {
    if (!supabase) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("unassign_employee", {
        p_assignment_id: assignmentId,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Asignación removida.");
      await detailQuery.refetch();
      await onChanged();
    } finally {
      setBusy(false);
    }
  };

  const handleQuickPay = async () => {
    if (!supabase || !payMethodId) return;
    const minor = parseUserMoneyInput(payAmountPesos);
    if (minor === null || minor <= 0) {
      toast.error("Ingresá un importe válido.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("register_payment", {
        p_workspace_id: wsId,
        p_payment_method_id: payMethodId,
        p_amount_minor: minor,
        p_idempotency_key: `appt-${item.id}-${crypto.randomUUID()}`,
        p_appointment_id: item.id,
        p_customer_id: item.customer_id,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Cobro registrado en caja.");
      await onChanged();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const empNameMap = new Map(employees.map((e) => [e.id, e.full_name]));
  const availableTransitions = NEXT_TRANSITIONS[item.status].filter((t) =>
    hasPermission(t.perm),
  );

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-[640px]">
        <DialogHeader>
          <div className="flex items-center gap-2.5 flex-wrap">
            <Badge variant="neutral" className="patente">
              {item.vehicle_plate}
            </Badge>
            <DialogTitle>{item.customer_name}</DialogTitle>
            <StatusChip status={item.status} />
          </div>
        </DialogHeader>
        <div className="px-6 py-4 space-y-4 max-h-[75vh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-3 text-[13px] rounded-[10px] border border-[var(--borde)] p-3">
            <div>
              <div className="text-[var(--texto-3)]">Vehículo</div>
              <div className="font-medium">{item.vehicle_label}</div>
            </div>
            <div>
              <div className="text-[var(--texto-3)]">Horario / Box</div>
              <div className="font-medium">
                {format(new Date(item.scheduled_start), "HH:mm")} –{" "}
                {format(new Date(item.scheduled_end), "HH:mm")} ·{" "}
                {item.box_name}
              </div>
            </div>
            <div>
              <div className="text-[var(--texto-3)]">Total</div>
              <div className="font-semibold num-tabular">
                {formatMoneyFromMinor(item.total_minor)}
              </div>
            </div>
            <div>
              <div className="text-[var(--texto-3)]">Saldo pendiente</div>
              <div className="font-semibold num-tabular">
                {formatMoneyFromMinor(item.balance_due_minor)}
              </div>
            </div>
          </div>

          {item.notes && <Alert variant="info">{item.notes}</Alert>}

          <div>
            <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[var(--texto-3)] mb-1.5">
              Servicios incluidos
            </h3>
            <div className="space-y-1">
              {(detailQuery.data?.services ?? []).map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between text-[13px] py-1 border-b border-[var(--borde)] last:border-b-0"
                >
                  <span>
                    {s.service_name_snapshot} ({s.estimated_minutes_snapshot}{" "}
                    min)
                  </span>
                  <span className="num-tabular font-medium">
                    {formatMoneyFromMinor(s.line_total_minor ?? 0)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {canAssign && (
            <div className="pt-2 border-t border-[var(--borde)] space-y-2">
              <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[var(--texto-3)]">
                Equipo asignado
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {(detailQuery.data?.assignments ?? []).map((asg) => (
                  <Badge key={asg.id} variant="info" className="gap-2">
                    <span>{empNameMap.get(asg.employee_id) ?? "Operario"}</span>
                    <button
                      type="button"
                      disabled={busy || !isOnline}
                      onClick={() => {
                        void handleUnassign(asg.id);
                      }}
                      className="text-current opacity-70 hover:opacity-100 cursor-pointer"
                      aria-label="Quitar operario"
                    >
                      ×
                    </button>
                  </Badge>
                ))}
                {(detailQuery.data?.assignments ?? []).length === 0 && (
                  <span className="text-[13px] text-[var(--texto-3)]">
                    Sin personal asignado aún.
                  </span>
                )}
              </div>
              {employees.length > 0 && (
                <div className="flex items-center gap-2">
                  <select
                    value={selectedEmployeeId}
                    onChange={(e) => {
                      setSelectedEmployeeId(e.target.value);
                    }}
                    className="flex-1 h-9 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[13px]"
                  >
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.full_name}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={!isOnline || busy}
                    onClick={() => {
                      void handleAssign();
                    }}
                  >
                    Asignar
                  </Button>
                </div>
              )}
            </div>
          )}

          {canPay &&
            item.balance_due_minor > 0 &&
            paymentMethods.length > 0 && (
              <div className="pt-2 border-t border-[var(--borde)] space-y-2">
                <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[var(--texto-3)]">
                  Registrar cobro rápido
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={payMethodId}
                    onChange={(e) => {
                      setPayMethodId(e.target.value);
                    }}
                    className="h-9 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[13px]"
                  >
                    {paymentMethods.map((pm) => (
                      <option key={pm.id} value={pm.id}>
                        {pm.name}
                      </option>
                    ))}
                  </select>
                  <Input
                    className="w-32 h-9 num-tabular"
                    placeholder="Importe ARS"
                    value={payAmountPesos}
                    onChange={(e) => {
                      setPayAmountPesos(e.target.value);
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={!isOnline || busy}
                    onClick={() => {
                      void handleQuickPay();
                    }}
                  >
                    Cobrar
                  </Button>
                </div>
              </div>
            )}

          {availableTransitions.length > 0 && (
            <div className="pt-2 border-t border-[var(--borde)] space-y-2">
              <FormField
                label="Motivo (requerido para cancelar o retroceder estado)"
                htmlFor="ag-reason"
              >
                <Input
                  id="ag-reason"
                  placeholder="Ej. Cliente reprograma por lluvia"
                  value={reasonInput}
                  onChange={(e) => {
                    setReasonInput(e.target.value);
                  }}
                />
              </FormField>
              <div className="flex flex-wrap gap-2">
                {availableTransitions.map((t) => (
                  <Button
                    key={t.to}
                    type="button"
                    size="sm"
                    variant={t.variant ?? "secondary"}
                    disabled={!isOnline || busy}
                    onClick={() => {
                      void handleTransition(t.to, t.requiresReason);
                    }}
                  >
                    {t.label}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AgendaPage() {
  const { activeWorkspace } = useWorkspace();
  const canRead = usePermission("agenda.read");
  const canCreate = usePermission("appointments.create");
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const wsId = activeWorkspace?.workspace_id ?? "";

  const [viewMode, setViewMode] = useState<AgendaViewMode>("day");
  const [refDateStr, setRefDateStr] = useState(() =>
    format(new Date(), "yyyy-MM-dd"),
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<AppointmentItem | null>(
    null,
  );

  const refDate = new Date(`${refDateStr}T12:00:00`);
  const rangeStart =
    viewMode === "day"
      ? new Date(`${refDateStr}T00:00:00`)
      : viewMode === "week"
        ? startOfWeek(refDate, { weekStartsOn: 1 })
        : startOfMonth(refDate);
  const rangeEnd =
    viewMode === "day"
      ? addDays(rangeStart, 1)
      : viewMode === "week"
        ? addDays(endOfWeek(refDate, { weekStartsOn: 1 }), 1)
        : addDays(endOfMonth(refDate), 1);

  const agendaQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "agenda", { viewMode, refDateStr }),
    enabled: Boolean(supabase && wsId && canRead),
    queryFn: async () => {
      if (!supabase) return null;
      const [
        { data: appts, error: aErr },
        { data: boxes, error: bErr },
        { data: custs, error: cErr },
        { data: vehs, error: vErr },
        { data: svcs, error: sErr },
        { data: bals, error: balErr },
        { data: emps },
        { data: pms },
      ] = await Promise.all([
        supabase
          .from("appointments")
          .select(
            "id, customer_id, vehicle_id, box_id, status, is_walk_in, scheduled_start, scheduled_end, total_minor, version, notes",
          )
          .eq("workspace_id", wsId)
          .gte("scheduled_start", rangeStart.toISOString())
          .lt("scheduled_start", rangeEnd.toISOString())
          .order("scheduled_start", { ascending: true }),
        supabase
          .from("boxes")
          .select("id, name, sort_order, is_active")
          .eq("workspace_id", wsId)
          .eq("is_active", true)
          .order("sort_order", { ascending: true }),
        supabase
          .from("customers")
          .select("id, full_name")
          .eq("workspace_id", wsId)
          .is("archived_at", null)
          .is("anonymized_at", null)
          .order("full_name", { ascending: true }),
        supabase
          .from("vehicles")
          .select(
            "id, customer_id, plate_normalized, plate_format, brand, model",
          )
          .eq("workspace_id", wsId)
          .is("archived_at", null),
        supabase
          .from("services")
          .select("id, name, price_minor, estimated_minutes")
          .eq("workspace_id", wsId)
          .eq("is_active", true)
          .order("name", { ascending: true }),
        supabase
          .from("appointment_balances")
          .select("appointment_id, balance_due_minor, net_paid_minor")
          .eq("workspace_id", wsId),
        supabase
          .from("employees")
          .select("id, full_name")
          .eq("workspace_id", wsId)
          .eq("is_active", true)
          .order("full_name", { ascending: true }),
        supabase
          .from("payment_methods")
          .select("id, name")
          .eq("workspace_id", wsId)
          .eq("is_active", true)
          .order("sort_order", { ascending: true }),
      ]);

      if (aErr) throw aErr;
      if (bErr) throw bErr;
      if (cErr) throw cErr;
      if (vErr) throw vErr;
      if (sErr) throw sErr;
      if (balErr) throw balErr;

      const custMap = new Map(custs.map((c) => [c.id, c.full_name]));
      const vehMap = new Map(vehs.map((v) => [v.id, v]));
      const boxMap = new Map(boxes.map((b) => [b.id, b.name]));
      const balMap = new Map(bals.map((b) => [b.appointment_id, b]));

      const items: AppointmentItem[] = appts.map((a) => {
        const v = vehMap.get(a.vehicle_id);
        const bal = balMap.get(a.id);
        return {
          ...a,
          status: a.status as OperationalStatus,
          customer_name: custMap.get(a.customer_id) ?? "Cliente",
          vehicle_label: v ? `${v.brand} ${v.model}` : "Vehículo",
          vehicle_plate: v
            ? formatPlateForDisplay(
                v.plate_normalized,
                v.plate_format as PlateFormat,
              )
            : "—",
          box_name: a.box_id ? (boxMap.get(a.box_id) ?? "Box") : "Sin box",
          balance_due_minor: bal?.balance_due_minor ?? a.total_minor,
          net_paid_minor: bal?.net_paid_minor ?? 0,
        };
      });

      return {
        items,
        boxes,
        customers: custs,
        vehicles: vehs,
        services: svcs,
        employees: emps ?? [],
        paymentMethods: pms ?? [],
      };
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: workspaceQueryKey(wsId, "agenda"),
    });
  };

  if (!canRead) {
    return (
      <Card>
        <EmptyState
          title="Acceso restringido"
          description="Tu rol no tiene permiso para ver la agenda general."
        />
      </Card>
    );
  }

  if (agendaQuery.isLoading) {
    return <LoadingSkeleton rows={6} />;
  }

  if (agendaQuery.isError) {
    return (
      <ErrorState
        description="No pudimos cargar la agenda del lavadero."
        onRetry={() => {
          void agendaQuery.refetch();
        }}
      />
    );
  }

  const data = agendaQuery.data;
  const items = data?.items ?? [];
  const boxes = data?.boxes ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">Agenda</h1>
          <p className="text-[14px] text-[var(--texto-3)]">
            {format(refDate, "EEEE d 'de' MMMM yyyy", { locale: es })}
          </p>
        </div>
        {canCreate && (
          <Button
            type="button"
            disabled={!isOnline}
            onClick={() => {
              setCreateOpen(true);
            }}
          >
            Nuevo turno / recepción
          </Button>
        )}
      </div>

      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: "day", label: "Día" },
              { id: "week", label: "Semana" },
              { id: "month", label: "Mes" },
            ] as const
          ).map((tab) => (
            <Button
              key={tab.id}
              type="button"
              size="sm"
              variant={viewMode === tab.id ? "primary" : "secondary"}
              onClick={() => {
                setViewMode(tab.id);
              }}
            >
              {tab.label}
            </Button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Input
            type="date"
            value={refDateStr}
            onChange={(e) => {
              if (e.target.value) setRefDateStr(e.target.value);
            }}
            className="w-auto"
          />
          <Button
            type="button"
            size="sm"
            variant="tertiary"
            onClick={() => {
              setRefDateStr(format(new Date(), "yyyy-MM-dd"));
            }}
          >
            Hoy
          </Button>
        </div>
      </Card>

      {items.length === 0 ? (
        <Card>
          <EmptyState
            title="Sin turnos en este período"
            description="Creá una reserva o registrá un vehículo sin turno para comenzar la jornada."
            actionLabel={canCreate ? "Nuevo turno" : undefined}
            onAction={
              canCreate
                ? () => {
                    setCreateOpen(true);
                  }
                : undefined
            }
          />
        </Card>
      ) : viewMode === "day" && boxes.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {boxes.map((box) => {
            const boxItems = items.filter((i) => i.box_id === box.id);
            return (
              <Card key={box.id} className="p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-[var(--borde)] pb-2">
                  <h2 className="text-[15px] font-semibold">{box.name}</h2>
                  <Badge variant="neutral">{boxItems.length} turnos</Badge>
                </div>
                {boxItems.length === 0 ? (
                  <p className="text-[13px] text-[var(--texto-3)] py-4 text-center">
                    Box libre durante el día.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {boxItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSelectedItem(item);
                        }}
                        className="w-full text-left rounded-[10px] border border-[var(--borde)] p-3 hover:bg-black/[0.02] transition-colors cursor-pointer space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-semibold num-tabular">
                            {format(new Date(item.scheduled_start), "HH:mm")} –{" "}
                            {format(new Date(item.scheduled_end), "HH:mm")}
                          </span>
                          <StatusChip status={item.status} />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[14px]">
                            {item.customer_name} · {item.vehicle_label}
                          </span>
                          <Badge variant="neutral" className="patente">
                            {item.vehicle_plate}
                          </Badge>
                        </div>
                        <div className="flex items-center justify-between text-[12px] text-[var(--texto-3)]">
                          <span>
                            {item.is_walk_in ? "Walk-in" : "Turno reservado"}
                          </span>
                          <span className="num-tabular font-medium text-[var(--texto)]">
                            {formatMoneyFromMinor(item.total_minor)}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-[var(--borde)] text-[12px] uppercase tracking-wider text-[var(--texto-3)]">
                <th className="py-3 px-4 font-semibold">Fecha y hora</th>
                <th className="py-3 px-4 font-semibold">Cliente y vehículo</th>
                <th className="py-3 px-4 font-semibold">Box</th>
                <th className="py-3 px-4 font-semibold">Estado</th>
                <th className="py-3 px-4 font-semibold text-right">Importe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--borde)] text-[14px]">
              {items.map((item) => (
                <tr
                  key={item.id}
                  onClick={() => {
                    setSelectedItem(item);
                  }}
                  className="hover:bg-black/[0.02] cursor-pointer"
                >
                  <td className="py-3 px-4 num-tabular">
                    {format(new Date(item.scheduled_start), "dd/MM HH:mm")}
                  </td>
                  <td className="py-3 px-4">
                    <span className="font-medium">{item.customer_name}</span>{" "}
                    <span className="text-[var(--texto-3)]">
                      · {item.vehicle_plate} ({item.vehicle_label})
                    </span>
                  </td>
                  <td className="py-3 px-4 text-[var(--texto-2)]">
                    {item.box_name}
                  </td>
                  <td className="py-3 px-4">
                    <StatusChip status={item.status} />
                  </td>
                  <td className="py-3 px-4 text-right num-tabular font-medium">
                    {formatMoneyFromMinor(item.total_minor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {createOpen && data && (
        <CreateAppointmentModal
          open={createOpen}
          onOpenChange={setCreateOpen}
          wsId={wsId}
          defaultDateStr={refDateStr}
          customers={data.customers}
          vehicles={data.vehicles}
          boxes={data.boxes}
          services={data.services}
          onCreated={refresh}
        />
      )}

      {selectedItem && data && (
        <AppointmentDetailModal
          item={selectedItem}
          wsId={wsId}
          onClose={() => {
            setSelectedItem(null);
          }}
          onChanged={refresh}
          employees={data.employees}
          paymentMethods={data.paymentMethods}
        />
      )}
    </div>
  );
}
