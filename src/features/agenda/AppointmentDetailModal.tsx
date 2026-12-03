import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  ASSIGNMENT_ROLE_LABELS,
  DEFAULT_TEMPLATE_BY_STATUS,
  NEXT_TRANSITIONS,
  type AgendaService,
  type AppointmentItem,
} from "@/features/agenda/agenda-model";
import { AvailabilityPicker } from "@/features/agenda/AvailabilityPicker";
import {
  usePermission,
  useWorkspace,
} from "@/features/workspaces/useWorkspace";
import { ConfirmDialog } from "@/shared/components/ConfirmDialog";
import { ErrorState } from "@/shared/components/ErrorState";
import { StatusChip } from "@/shared/components/StatusChip";
import {
  STATUS_LABELS,
  type OperationalStatus,
} from "@/shared/components/status-meta";
import { WhatsAppDialog } from "@/shared/components/WhatsAppDialog";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { formatMoneyFromMinor, parseUserMoneyInput } from "@/shared/lib/money";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { formatInZone, zonedToIso } from "@/shared/lib/workspace-time";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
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

const SELECT_CLASS =
  "h-9 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[13px]";
const SECTION_TITLE_CLASS =
  "text-[12px] font-semibold uppercase tracking-wide text-[var(--texto-3)]";

type EditPanel = "none" | "reschedule" | "details";

export function AppointmentDetailModal({
  item,
  wsId,
  workspaceName,
  timeZone,
  onClose,
  onChanged,
  boxes,
  services,
  employees,
  paymentMethods,
}: {
  item: AppointmentItem;
  wsId: string;
  workspaceName: string;
  timeZone: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
  boxes: Array<{ id: string; name: string }>;
  services: AgendaService[];
  employees: Array<{ id: string; full_name: string; is_active: boolean }>;
  paymentMethods: Array<{ id: string; name: string }>;
}) {
  const { hasPermission } = useWorkspace();
  const canAssign = usePermission("assignments.manage");
  const canPay = usePermission("payments.create");
  const canUpdate = usePermission("appointments.update");
  const canAuthorizeOffHours = usePermission("appointments.schedule_exception");
  const canWhatsApp = usePermission("whatsapp.use");
  const isOnline = useOnlineStatus();
  const supabase = getSupabaseClient();

  const activeEmployees = employees.filter((e) => e.is_active);
  const isEditable = ["reserved", "received", "in_progress"].includes(
    item.status,
  );
  const durationMinutes = Math.round(
    (new Date(item.scheduled_end).getTime() -
      new Date(item.scheduled_start).getTime()) /
      60_000,
  );

  const [panel, setPanel] = useState<EditPanel>("none");
  const [reasonInput, setReasonInput] = useState("");
  const [pendingTransition, setPendingTransition] = useState<{
    to: OperationalStatus;
    label: string;
  } | null>(null);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(
    activeEmployees[0]?.id ?? "",
  );
  const [assignRole, setAssignRole] = useState("worker");
  const [payAmountPesos, setPayAmountPesos] = useState(
    item.balance_due_minor > 0
      ? String(item.balance_due_minor / 100).replace(".", ",")
      : "",
  );
  const [payMethodId, setPayMethodId] = useState(paymentMethods[0]?.id ?? "");
  // Estable durante todo el formulario: un doble clic no genera dos cobros
  const [payAttemptId] = useState(() => crypto.randomUUID());
  const [newDate, setNewDate] = useState(
    formatInZone(item.scheduled_start, "yyyy-MM-dd", timeZone),
  );
  const [newTime, setNewTime] = useState(
    formatInZone(item.scheduled_start, "HH:mm", timeZone),
  );
  const [newBoxId, setNewBoxId] = useState(item.box_id ?? "");
  const [offHoursReason, setOffHoursReason] = useState("");
  const [notesInput, setNotesInput] = useState(item.notes ?? "");
  const [addServiceIds, setAddServiceIds] = useState<string[]>([]);
  const [removeItemIds, setRemoveItemIds] = useState<string[]>([]);
  const [whatsAppOpen, setWhatsAppOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const detailQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "appointment-detail", item.id),
    enabled: Boolean(supabase && wsId),
    queryFn: async () => {
      if (!supabase) return null;
      const [svcs, assigns, evts, tpls] = await Promise.all([
        supabase
          .from("appointment_services")
          .select(
            "id, service_name_snapshot, line_total_minor, estimated_minutes_snapshot",
          )
          .eq("workspace_id", wsId)
          .eq("appointment_id", item.id)
          .order("created_at", { ascending: true }),
        supabase
          .from("appointment_assignments")
          .select(
            "id, employee_id, assignment_role, assigned_at, unassigned_at",
          )
          .eq("workspace_id", wsId)
          .eq("appointment_id", item.id)
          .order("assigned_at", { ascending: true }),
        supabase
          .from("appointment_status_events")
          .select(
            "id, event_type, from_status, to_status, reason, payload, occurred_at",
          )
          .eq("workspace_id", wsId)
          .eq("appointment_id", item.id)
          .order("occurred_at", { ascending: true }),
        supabase
          .from("message_templates")
          .select("id, template_key, title, body")
          .eq("workspace_id", wsId)
          .eq("is_active", true)
          .order("title", { ascending: true }),
      ]);
      if (svcs.error) throw svcs.error;
      if (assigns.error) throw assigns.error;
      if (evts.error) throw evts.error;
      if (tpls.error) throw tpls.error;
      return {
        services: svcs.data,
        assignments: assigns.data,
        events: evts.data,
        templates: tpls.data,
      };
    },
  });

  /** Ejecuta una acción, muestra el resultado y refresca. Devuelve si salió bien. */
  const run = async (
    action: () => PromiseLike<{ error: unknown }>,
    successMessage: string,
  ): Promise<boolean> => {
    setBusy(true);
    try {
      const { error } = await action();
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return false;
      }
      toast.success(successMessage);
      await onChanged();
      return true;
    } finally {
      setBusy(false);
    }
  };

  const applyTransition = async (toStatus: OperationalStatus) => {
    if (!supabase) return;
    const ok = await run(
      () =>
        supabase.rpc("transition_appointment", {
          p_appointment_id: item.id,
          p_to_status: toStatus,
          p_reason: reasonInput.trim() || undefined,
        }),
      "Estado actualizado.",
    );
    setPendingTransition(null);
    if (ok) onClose();
  };

  const requestTransition = (
    to: OperationalStatus,
    label: string,
    requiresReason?: boolean,
  ) => {
    if (requiresReason && reasonInput.trim().length < 2) {
      toast.error("Ingresá un motivo en el campo de texto antes de confirmar.");
      return;
    }
    if (to === "cancelled" || to === "no_show") {
      setPendingTransition({ to, label });
      return;
    }
    void applyTransition(to);
  };

  const handleAssign = async () => {
    if (!supabase || !selectedEmployeeId) return;
    await run(
      () =>
        supabase.rpc("assign_employee", {
          p_appointment_id: item.id,
          p_employee_id: selectedEmployeeId,
          p_role: assignRole,
        }),
      "Personal asignado.",
    );
  };

  const handleUnassign = async (assignmentId: string) => {
    if (!supabase) return;
    await run(
      () =>
        supabase.rpc("unassign_employee", { p_assignment_id: assignmentId }),
      "Asignación removida.",
    );
  };

  const handleQuickPay = async () => {
    if (!supabase || !payMethodId) return;
    const minor = parseUserMoneyInput(payAmountPesos);
    if (minor === null || minor <= 0) {
      toast.error("Ingresá un importe válido.");
      return;
    }
    const ok = await run(
      () =>
        supabase.rpc("register_payment", {
          p_workspace_id: wsId,
          p_payment_method_id: payMethodId,
          p_amount_minor: minor,
          p_idempotency_key: `appt-${payAttemptId}-${payMethodId}-${String(minor)}`,
          p_appointment_id: item.id,
          p_customer_id: item.customer_id,
        }),
      "Cobro registrado.",
    );
    if (ok) onClose();
  };

  const handleReschedule = async () => {
    if (!supabase || !newDate || !newTime) return;
    const ok = await run(
      () =>
        supabase.rpc("reschedule_appointment", {
          p_appointment_id: item.id,
          p_expected_version: item.version,
          p_scheduled_start: zonedToIso(newDate, newTime, timeZone),
          p_box_id: newBoxId || undefined,
          p_off_hours_reason: offHoursReason.trim() || undefined,
        }),
      "Turno reprogramado.",
    );
    if (ok) onClose();
  };

  const handleSaveDetails = async () => {
    if (!supabase) return;
    const ok = await run(
      () =>
        supabase.rpc("update_appointment_details", {
          p_appointment_id: item.id,
          p_expected_version: item.version,
          p_notes: notesInput.trim(),
          p_add_service_ids: addServiceIds,
          p_remove_item_ids: removeItemIds,
          p_off_hours_reason: offHoursReason.trim() || undefined,
        }),
      "Turno actualizado.",
    );
    if (ok) {
      setAddServiceIds([]);
      setRemoveItemIds([]);
      setPanel("none");
    }
  };

  const empNameMap = new Map(employees.map((e) => [e.id, e.full_name]));
  const boxNameMap = new Map(boxes.map((b) => [b.id, b.name]));
  const availableTransitions = NEXT_TRANSITIONS[item.status].filter((t) =>
    hasPermission(t.perm),
  );
  const detail = detailQuery.data;
  const currentAssignments = (detail?.assignments ?? []).filter(
    (a) => !a.unassigned_at,
  );
  const pastAssignments = (detail?.assignments ?? []).filter(
    (a) => a.unassigned_at,
  );
  const templates = detail?.templates ?? [];

  const describeEvent = (ev: {
    event_type: string;
    from_status: string | null;
    to_status: string;
    reason: string | null;
    payload: unknown;
  }): string => {
    const payload = (ev.payload ?? {}) as Record<string, unknown>;
    if (ev.event_type === "rescheduled") {
      const toStart =
        typeof payload.to_start === "string"
          ? formatInZone(payload.to_start, "dd/MM HH:mm", timeZone)
          : "";
      const toBox =
        typeof payload.to_box_id === "string"
          ? (boxNameMap.get(payload.to_box_id) ?? "otro box")
          : "sin box";
      return `Reprogramado para ${toStart} · ${toBox}`;
    }
    if (ev.event_type === "off_hours_authorized") {
      return `Fuera de horario autorizado · ${ev.reason ?? ""}`;
    }
    if (ev.event_type === "details_updated") {
      return "Servicios u observaciones modificados";
    }
    const label = STATUS_LABELS[ev.to_status as OperationalStatus];
    return ev.reason ? `${label} · ${ev.reason}` : label;
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-[640px]">
        <DialogHeader>
          <div className="flex items-center gap-2.5 flex-wrap">
            <Badge variant="neutral" className="patente">
              {item.vehicle_plate}
            </Badge>
            <DialogTitle>{item.customer_name}</DialogTitle>
            <StatusChip status={item.status} />
            {item.is_off_hours && (
              <Badge variant="warning">Fuera de horario</Badge>
            )}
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
                {formatInZone(item.scheduled_start, "dd/MM HH:mm", timeZone)} –{" "}
                {formatInZone(item.scheduled_end, "HH:mm", timeZone)} ·{" "}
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

          {item.is_off_hours && item.off_hours_reason && (
            <Alert variant="warning">
              Turno fuera del horario de atención. Motivo:{" "}
              {item.off_hours_reason}
            </Alert>
          )}

          {item.notes && panel !== "details" && (
            <Alert variant="info">{item.notes}</Alert>
          )}

          <div className="flex flex-wrap gap-2">
            {canUpdate && isEditable && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setPanel(panel === "reschedule" ? "none" : "reschedule");
                  }}
                >
                  Reprogramar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setPanel(panel === "details" ? "none" : "details");
                  }}
                >
                  Editar servicios y notas
                </Button>
              </>
            )}
            {canWhatsApp && item.customer_phone && templates.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setWhatsAppOpen(true);
                }}
              >
                Avisar por WhatsApp
              </Button>
            )}
          </div>

          {panel === "reschedule" && (
            <div className="rounded-[10px] border border-[var(--borde)] p-3 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <FormField label="Nueva fecha" htmlFor="ag-re-date">
                  <Input
                    id="ag-re-date"
                    type="date"
                    value={newDate}
                    onChange={(e) => {
                      setNewDate(e.target.value);
                    }}
                  />
                </FormField>
                <FormField label="Nueva hora" htmlFor="ag-re-time">
                  <Input
                    id="ag-re-time"
                    type="time"
                    value={newTime}
                    onChange={(e) => {
                      setNewTime(e.target.value);
                    }}
                  />
                </FormField>
                <FormField label="Box" htmlFor="ag-re-box">
                  <select
                    id="ag-re-box"
                    value={newBoxId}
                    onChange={(e) => {
                      setNewBoxId(e.target.value);
                    }}
                    className={`${SELECT_CLASS} w-full h-10`}
                  >
                    <option value="">Sin box asignado</option>
                    {boxes.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </FormField>
              </div>
              <AvailabilityPicker
                wsId={wsId}
                timeZone={timeZone}
                boxId={newBoxId}
                dateStr={newDate}
                timeStr={newTime}
                durationMinutes={durationMinutes}
                onPick={setNewTime}
                canAuthorizeOffHours={canAuthorizeOffHours}
                offHoursReason={offHoursReason}
                onOffHoursReasonChange={setOffHoursReason}
              />
              <Button
                type="button"
                size="sm"
                disabled={!isOnline || busy || !newDate || !newTime}
                onClick={() => {
                  void handleReschedule();
                }}
              >
                Confirmar reprogramación
              </Button>
            </div>
          )}

          {detailQuery.isError ? (
            <ErrorState
              description="No pudimos cargar el detalle del turno."
              onRetry={() => {
                void detailQuery.refetch();
              }}
            />
          ) : (
            <div>
              <h3 className={`${SECTION_TITLE_CLASS} mb-1.5`}>
                Servicios incluidos
              </h3>
              <div className="space-y-1">
                {(detail?.services ?? []).map((s) => {
                  const removed = removeItemIds.includes(s.id);
                  return (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 text-[13px] py-1 border-b border-[var(--borde)] last:border-b-0"
                    >
                      <span className={removed ? "line-through" : undefined}>
                        {s.service_name_snapshot} (
                        {s.estimated_minutes_snapshot} min)
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="num-tabular font-medium">
                          {formatMoneyFromMinor(s.line_total_minor ?? 0)}
                        </span>
                        {panel === "details" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="tertiary"
                            onClick={() => {
                              setRemoveItemIds((prev) =>
                                removed
                                  ? prev.filter((id) => id !== s.id)
                                  : [...prev, s.id],
                              );
                            }}
                          >
                            {removed ? "Conservar" : "Quitar"}
                          </Button>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {panel === "details" && (
            <div className="rounded-[10px] border border-[var(--borde)] p-3 space-y-3">
              <div className="text-[13px] font-medium">Agregar servicios</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
                {services.map((s) => (
                  <label
                    key={s.id}
                    className="flex items-start gap-2 text-[13px] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={addServiceIds.includes(s.id)}
                      onChange={() => {
                        setAddServiceIds((prev) =>
                          prev.includes(s.id)
                            ? prev.filter((id) => id !== s.id)
                            : [...prev, s.id],
                        );
                      }}
                    />
                    <span>
                      {s.name} · {formatMoneyFromMinor(s.price_minor)}
                    </span>
                  </label>
                ))}
              </div>
              <FormField label="Notas" htmlFor="ag-edit-notes">
                <Input
                  id="ag-edit-notes"
                  value={notesInput}
                  onChange={(e) => {
                    setNotesInput(e.target.value);
                  }}
                />
              </FormField>
              {canAuthorizeOffHours && addServiceIds.length > 0 && (
                <FormField
                  label="Motivo, si el turno termina fuera del horario"
                  htmlFor="ag-edit-off-hours"
                >
                  <Input
                    id="ag-edit-off-hours"
                    value={offHoursReason}
                    onChange={(e) => {
                      setOffHoursReason(e.target.value);
                    }}
                  />
                </FormField>
              )}
              <p className="text-[12px] text-[var(--texto-3)]">
                Los servicios que ya estaban conservan su precio original.
              </p>
              <Button
                type="button"
                size="sm"
                disabled={!isOnline || busy}
                onClick={() => {
                  void handleSaveDetails();
                }}
              >
                Guardar cambios
              </Button>
            </div>
          )}

          {(canAssign || currentAssignments.length > 0) && (
            <div className="pt-2 border-t border-[var(--borde)] space-y-2">
              <h3 className={SECTION_TITLE_CLASS}>Equipo asignado</h3>
              <div className="flex flex-wrap gap-1.5">
                {currentAssignments.map((asg) => (
                  <Badge key={asg.id} variant="info" className="gap-2">
                    <span>
                      {ASSIGNMENT_ROLE_LABELS[asg.assignment_role]}:{" "}
                      {empNameMap.get(asg.employee_id) ?? "Operario"} ·{" "}
                      {formatInZone(asg.assigned_at, "HH:mm", timeZone)}
                    </span>
                    {canAssign && (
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
                    )}
                  </Badge>
                ))}
                {currentAssignments.length === 0 && (
                  <span className="text-[13px] text-[var(--texto-3)]">
                    Sin personal asignado aún.
                  </span>
                )}
              </div>
              {pastAssignments.length > 0 && (
                <p className="text-[12px] text-[var(--texto-3)]">
                  Anteriores:{" "}
                  {pastAssignments
                    .map(
                      (a) =>
                        `${empNameMap.get(a.employee_id) ?? "Operario"} (${ASSIGNMENT_ROLE_LABELS[a.assignment_role] ?? a.assignment_role}, ${formatInZone(a.assigned_at, "HH:mm", timeZone)}–${formatInZone(a.unassigned_at ?? a.assigned_at, "HH:mm", timeZone)})`,
                    )
                    .join(" · ")}
                </p>
              )}
              {canAssign && activeEmployees.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Tarea del empleado"
                    value={assignRole}
                    onChange={(e) => {
                      setAssignRole(e.target.value);
                    }}
                    className={SELECT_CLASS}
                  >
                    {Object.entries(ASSIGNMENT_ROLE_LABELS).map(
                      ([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ),
                    )}
                  </select>
                  <select
                    aria-label="Empleado"
                    value={selectedEmployeeId}
                    onChange={(e) => {
                      setSelectedEmployeeId(e.target.value);
                    }}
                    className={`${SELECT_CLASS} flex-1`}
                  >
                    {activeEmployees.map((emp) => (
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
            !["cancelled", "no_show"].includes(item.status) &&
            paymentMethods.length > 0 && (
              <div className="pt-2 border-t border-[var(--borde)] space-y-2">
                <h3 className={SECTION_TITLE_CLASS}>Registrar cobro rápido</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Medio de pago"
                    value={payMethodId}
                    onChange={(e) => {
                      setPayMethodId(e.target.value);
                    }}
                    className={SELECT_CLASS}
                  >
                    {paymentMethods.map((pm) => (
                      <option key={pm.id} value={pm.id}>
                        {pm.name}
                      </option>
                    ))}
                  </select>
                  <Input
                    className="w-32 h-9 num-tabular"
                    aria-label="Importe a cobrar"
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
                      requestTransition(t.to, t.label, t.requiresReason);
                    }}
                  >
                    {t.label}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {(detail?.events ?? []).length > 0 && (
            <div className="pt-2 border-t border-[var(--borde)]">
              <h3 className={`${SECTION_TITLE_CLASS} mb-1.5`}>Historial</h3>
              <ul className="space-y-1 text-[13px]">
                {(detail?.events ?? []).map((ev) => (
                  <li key={ev.id} className="flex gap-2">
                    <span className="num-tabular text-[var(--texto-3)] whitespace-nowrap">
                      {formatInZone(ev.occurred_at, "dd/MM HH:mm", timeZone)}
                    </span>
                    <span>{describeEvent(ev)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cerrar
          </Button>
        </DialogFooter>

        <ConfirmDialog
          open={pendingTransition !== null}
          onOpenChange={(open) => {
            if (!open) setPendingTransition(null);
          }}
          title={pendingTransition?.label ?? ""}
          description={`Vas a cambiar el turno de ${item.customer_name} (${item.vehicle_plate}). Queda registrado en el historial.`}
          confirmLabel="Sí, confirmar"
          destructive
          loading={busy}
          onConfirm={() => {
            if (pendingTransition) void applyTransition(pendingTransition.to);
          }}
        />

        {whatsAppOpen && item.customer_phone && (
          <WhatsAppDialog
            recipientName={item.customer_name}
            phoneE164={item.customer_phone}
            templates={templates}
            defaultTemplateKey={DEFAULT_TEMPLATE_BY_STATUS[item.status]}
            variables={{
              customer_name: item.customer_name.split(" ")[0],
              vehicle_plate: item.vehicle_plate,
              vehicle_model: item.vehicle_label,
              service_name: (detail?.services ?? [])
                .map((s) => s.service_name_snapshot)
                .join(", "),
              appointment_date: formatInZone(
                item.scheduled_start,
                "d/MM",
                timeZone,
              ),
              appointment_time: formatInZone(
                item.scheduled_start,
                "HH:mm",
                timeZone,
              ),
              workspace_name: workspaceName,
            }}
            onClose={() => {
              setWhatsAppOpen(false);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
