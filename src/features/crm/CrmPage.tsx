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
import { WhatsAppDialog } from "@/shared/components/WhatsAppDialog";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { fetchAllPages } from "@/shared/lib/fetch-all";
import { formatMoneyFromMinor } from "@/shared/lib/money";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import {
  DEFAULT_TIME_ZONE,
  formatInZone,
  periodRange,
  todayInZone,
  zonedToIso,
} from "@/shared/lib/workspace-time";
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

type CrmSegment =
  "all" | "vip" | "frequent" | "new" | "at_risk" | "inactive" | "dormant";

const SEGMENT_META: Record<
  string,
  {
    label: string;
    variant: "accent" | "success" | "info" | "warning" | "danger" | "neutral";
  }
> = {
  vip: { label: "VIP", variant: "accent" },
  frequent: { label: "Reciente", variant: "success" },
  new: { label: "Nuevo", variant: "info" },
  at_risk: { label: "Por recuperar", variant: "warning" },
  inactive: { label: "Inactivo", variant: "danger" },
  dormant: { label: "Sin actividad", variant: "neutral" },
};

const ACTIVITY_LABELS: Record<string, string> = {
  note: "Nota",
  call: "Llamada",
  whatsapp_link_generated: "WhatsApp",
  status_change: "Cambio de estado",
};

interface LoyaltyMetrics {
  new_customers: number;
  returning_customers: number;
  recovered_customers: number;
  avg_days_between_visits: number | null;
  return_rate_pct: number | null;
}

const FOLLOWUP_STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  contacted: "Contactado",
  responded: "Respondió",
  converted: "Recuperado",
  dismissed: "Descartado",
};

interface CrmRow {
  customer_id: string;
  full_name: string;
  phone_e164: string | null;
  segment: string;
  days_since_last_visit: number | null;
  total_visits: number;
  total_paid_minor: number;
  last_visit_at: string | null;
  primary_vehicle_plate: string | null;
  primary_vehicle_model: string | null;
  open_followup_id: string | null;
  open_followup_status: string | null;
  next_action_at: string | null;
  last_contact_at: string | null;
  frequent_services: string | null;
}

export function CrmPage() {
  const { activeWorkspace } = useWorkspace();
  const canRead = usePermission("crm.read");
  const canManage = usePermission("crm.manage");
  const canWhatsApp = usePermission("whatsapp.use");
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const wsId = activeWorkspace?.workspace_id ?? "";
  const timeZone = activeWorkspace?.timezone ?? DEFAULT_TIME_ZONE;
  const today = todayInZone(timeZone);

  const [segmentFilter, setSegmentFilter] = useState<CrmSegment>("all");
  const [waCustomer, setWaCustomer] = useState<CrmRow | null>(null);
  const [followupCustomerId, setFollowupCustomerId] = useState<string | null>(
    null,
  );
  const [activityType, setActivityType] = useState<"note" | "call">("note");
  const [nextActionDraft, setNextActionDraft] = useState<string | null>(null);
  const [activityNote, setActivityNote] = useState("");
  const [busy, setBusy] = useState(false);

  const crmQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "crm", { today }),
    enabled: Boolean(supabase && wsId && canRead),
    queryFn: async () => {
      if (!supabase) return null;
      const [customers, { data: tpls, error: tErr }, loyalty] =
        await Promise.all([
          fetchAllPages<CrmRow>((from, to) =>
            supabase
              .rpc("crm_segmented_customers", { p_workspace_id: wsId })
              .range(from, to),
          ),
          supabase
            .from("message_templates")
            .select("id, template_key, title, body, is_active")
            .eq("workspace_id", wsId)
            .eq("is_active", true)
            .order("title", { ascending: true }),
          supabase.rpc("crm_loyalty_metrics", {
            p_workspace_id: wsId,
            p_from: new Date(
              new Date(periodRange(today, "day", timeZone).endIso).getTime() -
                90 * 86_400_000,
            ).toISOString(),
            p_to: periodRange(today, "day", timeZone).endIso,
          }),
        ]);
      if (tErr) throw tErr;
      if (loyalty.error) throw loyalty.error;
      return {
        customers,
        templates: tpls,
        loyalty: loyalty.data as unknown as LoyaltyMetrics,
      };
    },
  });

  // Siempre la fila fresca: tras cambiar el estado se ve el valor guardado
  const followupTarget =
    crmQuery.data?.customers.find(
      (c) => c.customer_id === followupCustomerId,
    ) ?? null;

  const closeFollowup = () => {
    setFollowupCustomerId(null);
    setNextActionDraft(null);
    setActivityNote("");
  };

  const activitiesQuery = useQuery({
    queryKey: workspaceQueryKey(
      wsId,
      "followup-activities",
      followupTarget?.open_followup_id,
    ),
    enabled: Boolean(supabase && wsId && followupTarget?.open_followup_id),
    queryFn: async () => {
      if (!supabase || !followupTarget?.open_followup_id) return [];
      const { data, error } = await supabase
        .from("followup_activities")
        .select("id, activity_type, body, created_at")
        .eq("workspace_id", wsId)
        .eq("followup_id", followupTarget.open_followup_id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: workspaceQueryKey(wsId, "crm"),
    });
  };

  const handleOpenFollowup = async (row: CrmRow) => {
    if (!supabase) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("open_followup", {
        p_workspace_id: wsId,
        p_customer_id: row.customer_id,
        p_reason: `Segmento ${SEGMENT_META[row.segment]?.label ?? row.segment}`,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Seguimiento abierto.");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (
    followupId: string,
    status: "pending" | "contacted" | "responded" | "converted" | "dismissed",
  ) => {
    if (!supabase) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("update_followup_status", {
        p_followup_id: followupId,
        p_status: status,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Estado de seguimiento actualizado.");
      await refresh();
      if (status === "converted" || status === "dismissed") {
        closeFollowup();
      } else {
        await activitiesQuery.refetch();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAddActivity = async () => {
    if (
      !supabase ||
      !followupTarget?.open_followup_id ||
      !activityNote.trim()
    ) {
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("log_followup_activity", {
        p_followup_id: followupTarget.open_followup_id,
        p_activity_type: activityType,
        p_body: activityNote.trim(),
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      setActivityNote("");
      await Promise.all([activitiesQuery.refetch(), refresh()]);
      toast.success("Actividad registrada.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveNextAction = async (followupId: string, date: string) => {
    if (!supabase) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("set_followup_next_action", {
        p_followup_id: followupId,
        // null borra la fecha; los tipos generados no lo reflejan
        p_next_action_at: (date
          ? zonedToIso(date, "09:00", timeZone)
          : null) as string,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Próximo seguimiento guardado.");
      await refresh();
      setNextActionDraft(null);
    } finally {
      setBusy(false);
    }
  };

  if (!canRead) {
    return (
      <Card>
        <EmptyState
          title="Acceso restringido"
          description="Tu rol no tiene acceso al módulo de fidelización y CRM."
        />
      </Card>
    );
  }

  if (crmQuery.isLoading) {
    return <LoadingSkeleton rows={5} />;
  }

  if (crmQuery.isError) {
    return (
      <ErrorState
        description="No pudimos cargar la segmentación CRM."
        onRetry={() => {
          void crmQuery.refetch();
        }}
      />
    );
  }

  const customers = crmQuery.data?.customers ?? [];
  const templates = crmQuery.data?.templates ?? [];
  const filtered =
    segmentFilter === "all"
      ? customers
      : customers.filter((c) => c.segment === segmentFilter);

  const loyalty = crmQuery.data?.loyalty;
  const withFollowup = customers.filter((c) => c.open_followup_id);
  const dueCount = withFollowup.filter(
    (c) =>
      c.next_action_at &&
      formatInZone(c.next_action_at, "yyyy-MM-dd", timeZone) <= today,
  ).length;
  const countByStatus = (status: string) =>
    withFollowup.filter((c) => c.open_followup_status === status).length;

  const handleLogWhatsAppClick = async (templateTitle: string) => {
    if (!supabase || !waCustomer?.open_followup_id) return;
    // Solo la plantilla: el texto del mensaje no se guarda
    const { error } = await supabase.rpc("log_followup_activity", {
      p_followup_id: waCustomer.open_followup_id,
      p_activity_type: "whatsapp_link_generated",
      p_body: `Enlace de WhatsApp generado (${templateTitle})`,
    });
    if (error) {
      toast.error(mapDatabaseErrorMessage(error));
      return;
    }
    await refresh();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[24px] leading-[32px]">
          CRM y recuperación
        </h1>
        <p className="text-[14px] text-[var(--texto-3)]">
          Segmentación configurable por frecuencia de visita, seguimientos
          únicos y envío manual por WhatsApp.
        </p>
      </div>

      {loyalty && (
        <Card className="p-4" data-tour="crm-loyalty">
          <div className="text-[12px] text-[var(--texto-3)] mb-2">
            Fidelización · últimos 90 días
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {(
              [
                ["Clientes nuevos", loyalty.new_customers],
                ["Recurrentes", loyalty.returning_customers],
                ["Recuperados", loyalty.recovered_customers],
                ["Días entre visitas", loyalty.avg_days_between_visits ?? "—"],
                [
                  "Tasa de retorno",
                  loyalty.return_rate_pct === null
                    ? "—"
                    : `${String(loyalty.return_rate_pct)} %`,
                ],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <div className="text-[12px] text-[var(--texto-3)]">{label}</div>
                <div className="font-display text-[20px] num-tabular">
                  {value}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[13px] text-[var(--texto-2)]">
            Seguimientos abiertos: {withFollowup.length} (
            {countByStatus("pending")} pendientes, {countByStatus("contacted")}{" "}
            contactados, {countByStatus("responded")} respondieron) · Para hoy o
            vencidos: {dueCount}
          </p>
        </Card>
      )}

      <div className="flex flex-wrap gap-2" data-tour="crm-segments">
        {(
          [
            { id: "all", label: `Todos (${String(customers.length)})` },
            { id: "vip", label: "VIP" },
            { id: "frequent", label: "Recientes" },
            { id: "new", label: "Nuevos" },
            { id: "at_risk", label: "Por recuperar" },
            { id: "inactive", label: "Inactivos" },
            { id: "dormant", label: "Sin actividad" },
          ] as const
        ).map((s) => (
          <Button
            key={s.id}
            type="button"
            size="sm"
            variant={segmentFilter === s.id ? "primary" : "secondary"}
            onClick={() => {
              setSegmentFilter(s.id);
            }}
          >
            {s.label}
          </Button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <Card data-tour="crm-list">
          <EmptyState
            title="Sin clientes en este segmento"
            description="Cambiá el filtro o ajustá los días de segmentación en Configuración."
          />
        </Card>
      ) : (
        <Card className="overflow-x-auto" data-tour="crm-list">
          <table className="w-full text-left border-collapse min-w-[700px]">
            <thead>
              <tr className="border-b border-[var(--borde)] text-[12px] uppercase tracking-wider text-[var(--texto-3)]">
                <th className="py-3 px-4 font-semibold">Cliente</th>
                <th className="py-3 px-4 font-semibold">Segmento</th>
                <th className="py-3 px-4 font-semibold text-right">
                  Última visita
                </th>
                <th className="py-3 px-4 font-semibold text-right">
                  Visitas / Gasto
                </th>
                <th className="py-3 px-4 font-semibold">Seguimiento</th>
                <th className="py-3 px-4 font-semibold text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--borde)] text-[14px]">
              {filtered.map((c) => {
                const seg = SEGMENT_META[c.segment] ?? {
                  label: c.segment,
                  variant: "neutral" as const,
                };
                return (
                  <tr key={c.customer_id} className="hover:bg-black/[0.02]">
                    <td className="py-3 px-4">
                      <div className="font-medium">{c.full_name}</div>
                      <div className="text-[12px] text-[var(--texto-3)]">
                        {c.primary_vehicle_model
                          ? `${c.primary_vehicle_plate ?? ""} · ${c.primary_vehicle_model}`
                          : c.phone_e164 || "Sin teléfono"}
                      </div>
                      {c.frequent_services && (
                        <div className="text-[12px] text-[var(--texto-3)]">
                          Suele pedir: {c.frequent_services}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <Badge variant={seg.variant}>{seg.label}</Badge>
                    </td>
                    <td className="py-3 px-4 text-right num-tabular">
                      {!c.last_visit_at
                        ? "Sin visitas"
                        : `Hace ${String(c.days_since_last_visit)} días`}
                    </td>
                    <td className="py-3 px-4 text-right num-tabular">
                      {c.total_visits} ·{" "}
                      {formatMoneyFromMinor(c.total_paid_minor)}
                    </td>
                    <td className="py-3 px-4">
                      {c.open_followup_status ? (
                        <Badge variant="info">
                          {FOLLOWUP_STATUS_LABELS[c.open_followup_status] ??
                            c.open_followup_status}
                        </Badge>
                      ) : (
                        <span className="text-[12px] text-[var(--texto-3)]">
                          Sin seguimiento
                        </span>
                      )}
                      {c.next_action_at && (
                        <div className="mt-1 text-[12px] text-[var(--texto-2)]">
                          Próximo:{" "}
                          {formatInZone(
                            c.next_action_at,
                            "dd/MM/yyyy",
                            timeZone,
                          )}
                        </div>
                      )}
                      {c.last_contact_at && (
                        <div className="mt-1 text-[12px] text-[var(--texto-3)]">
                          Último contacto:{" "}
                          {formatInZone(
                            c.last_contact_at,
                            "dd/MM/yyyy",
                            timeZone,
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      {canWhatsApp && c.phone_e164 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setWaCustomer(c);
                          }}
                        >
                          WhatsApp
                        </Button>
                      )}
                      {canManage &&
                        (c.open_followup_id ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="tertiary"
                            onClick={() => {
                              setFollowupCustomerId(c.customer_id);
                            }}
                          >
                            Gestionar
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="tertiary"
                            disabled={!isOnline || busy}
                            onClick={() => {
                              void handleOpenFollowup(c);
                            }}
                          >
                            Abrir seguimiento
                          </Button>
                        ))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {waCustomer?.phone_e164 && (
        <WhatsAppDialog
          recipientName={waCustomer.full_name}
          phoneE164={waCustomer.phone_e164}
          templates={templates}
          defaultTemplateKey="recover_customer"
          variables={{
            customer_name: waCustomer.full_name.split(" ")[0],
            vehicle_plate: waCustomer.primary_vehicle_plate ?? undefined,
            vehicle_model: waCustomer.primary_vehicle_model ?? "vehículo",
            workspace_name: activeWorkspace?.name,
          }}
          onClose={() => {
            setWaCustomer(null);
          }}
          onOpenLink={(title) => {
            void handleLogWhatsAppClick(title);
          }}
        />
      )}

      {/* Modal gestión de seguimiento */}
      <Dialog
        open={Boolean(followupTarget)}
        onOpenChange={(open) => {
          if (!open) closeFollowup();
        }}
      >
        <DialogContent className="max-w-[560px]">
          <DialogHeader>
            <DialogTitle>Seguimiento · {followupTarget?.full_name}</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-4 space-y-4 max-h-[70vh] overflow-y-auto">
            {followupTarget?.open_followup_id && (
              <>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      "pending",
                      "contacted",
                      "responded",
                      "converted",
                      "dismissed",
                    ] as const
                  ).map((st) => (
                    <Button
                      key={st}
                      type="button"
                      size="sm"
                      variant={
                        followupTarget.open_followup_status === st
                          ? "primary"
                          : "secondary"
                      }
                      disabled={!isOnline || busy}
                      onClick={() => {
                        if (followupTarget.open_followup_id) {
                          void handleStatusChange(
                            followupTarget.open_followup_id,
                            st,
                          );
                        }
                      }}
                    >
                      {FOLLOWUP_STATUS_LABELS[st]}
                    </Button>
                  ))}
                </div>

                <div className="flex flex-wrap items-end gap-2">
                  <FormField label="Próximo seguimiento" htmlFor="fu-next">
                    <Input
                      id="fu-next"
                      type="date"
                      value={
                        nextActionDraft ??
                        (followupTarget.next_action_at
                          ? formatInZone(
                              followupTarget.next_action_at,
                              "yyyy-MM-dd",
                              timeZone,
                            )
                          : "")
                      }
                      onChange={(e) => {
                        setNextActionDraft(e.target.value);
                      }}
                    />
                  </FormField>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={!isOnline || busy || nextActionDraft === null}
                    onClick={() => {
                      if (
                        followupTarget.open_followup_id &&
                        nextActionDraft !== null
                      ) {
                        void handleSaveNextAction(
                          followupTarget.open_followup_id,
                          nextActionDraft,
                        );
                      }
                    }}
                  >
                    Guardar fecha
                  </Button>
                </div>

                <div className="flex gap-2">
                  <select
                    aria-label="Tipo de actividad"
                    value={activityType}
                    onChange={(e) => {
                      setActivityType(
                        e.target.value === "call" ? "call" : "note",
                      );
                    }}
                    className="h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-2 text-[14px]"
                  >
                    <option value="note">Nota</option>
                    <option value="call">Llamada</option>
                  </select>
                  <Input
                    placeholder="Agregar nota de contacto..."
                    value={activityNote}
                    onChange={(e) => {
                      setActivityNote(e.target.value);
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={!isOnline || busy || !activityNote.trim()}
                    onClick={() => {
                      void handleAddActivity();
                    }}
                  >
                    Guardar
                  </Button>
                </div>

                <div className="space-y-2 border-t border-[var(--borde)] pt-3">
                  <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[var(--texto-3)]">
                    Actividades registradas
                  </h3>
                  {(activitiesQuery.data ?? []).map((act) => (
                    <div
                      key={act.id}
                      className="rounded-[8px] border border-[var(--borde)] px-3 py-2 text-[13px]"
                    >
                      <div className="text-[11px] text-[var(--texto-3)]">
                        {formatInZone(
                          act.created_at,
                          "dd/MM/yyyy HH:mm",
                          timeZone,
                        )}{" "}
                        ·{" "}
                        {ACTIVITY_LABELS[act.activity_type] ??
                          act.activity_type}
                      </div>
                      <div className="mt-0.5">{act.body}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                closeFollowup();
              }}
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
