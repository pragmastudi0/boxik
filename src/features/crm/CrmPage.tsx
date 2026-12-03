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
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { formatMoneyFromMinor } from "@/shared/lib/money";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { buildSafeWhatsAppTemplateUrl } from "@/shared/lib/whatsapp";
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

type CrmSegment = "all" | "vip" | "frequent" | "new" | "at_risk" | "inactive";

const SEGMENT_META: Record<
  Exclude<CrmSegment, "all">,
  {
    label: string;
    variant: "accent" | "success" | "info" | "warning" | "danger";
  }
> = {
  vip: { label: "VIP", variant: "accent" },
  frequent: { label: "Frecuente", variant: "success" },
  new: { label: "Nuevo", variant: "info" },
  at_risk: { label: "En riesgo", variant: "warning" },
  inactive: { label: "Inactivo", variant: "danger" },
};

const FOLLOWUP_STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  contacted: "Contactado",
  responded: "Respondió",
  converted: "Convertido",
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

  const [segmentFilter, setSegmentFilter] = useState<CrmSegment>("all");
  const [waCustomer, setWaCustomer] = useState<CrmRow | null>(null);
  const [selectedTemplateKey, setSelectedTemplateKey] =
    useState("recover_customer");
  const [waCustomMessage, setWaCustomMessage] = useState("");
  const [followupTarget, setFollowupTarget] = useState<CrmRow | null>(null);
  const [activityNote, setActivityNote] = useState("");
  const [busy, setBusy] = useState(false);

  const crmQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "crm"),
    enabled: Boolean(supabase && wsId && canRead),
    queryFn: async () => {
      if (!supabase) return { customers: [], templates: [] };
      const [{ data: custs, error: cErr }, { data: tpls, error: tErr }] =
        await Promise.all([
          supabase.rpc("crm_segmented_customers", { p_workspace_id: wsId }),
          supabase
            .from("message_templates")
            .select("id, template_key, title, body, is_active")
            .eq("workspace_id", wsId)
            .eq("is_active", true)
            .order("title", { ascending: true }),
        ]);
      if (cErr) throw cErr;
      if (tErr) throw tErr;
      return { customers: custs, templates: tpls };
    },
  });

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
        p_reason: `Segmento ${row.segment}`,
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
        setFollowupTarget(null);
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
        p_activity_type: "note",
        p_body: activityNote.trim(),
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      setActivityNote("");
      await activitiesQuery.refetch();
      toast.success("Nota agregada.");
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

  const activeTemplate =
    templates.find((t) => t.template_key === selectedTemplateKey) ??
    templates[0];

  const previewUrlResult =
    waCustomer && waCustomer.phone_e164
      ? buildSafeWhatsAppTemplateUrl(
          waCustomer.phone_e164,
          waCustomMessage || activeTemplate?.body || "",
          {
            customer_name: waCustomer.full_name.split(" ")[0],
            vehicle_plate: waCustomer.primary_vehicle_plate ?? "",
            vehicle_model: waCustomer.primary_vehicle_model ?? "vehículo",
            workspace_name: activeWorkspace?.name ?? "Boxik",
          },
        )
      : null;

  const handleLogWhatsAppClick = async () => {
    if (
      !supabase ||
      !waCustomer?.open_followup_id ||
      !previewUrlResult?.message
    ) {
      return;
    }
    await supabase.rpc("log_followup_activity", {
      p_followup_id: waCustomer.open_followup_id,
      p_activity_type: "whatsapp_link_generated",
      p_body: `Enlace WhatsApp abierto: ${previewUrlResult.message.slice(0, 120)}`,
    });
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

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "all", label: `Todos (${String(customers.length)})` },
            { id: "vip", label: "VIP" },
            { id: "frequent", label: "Frecuentes" },
            { id: "new", label: "Nuevos" },
            { id: "at_risk", label: "En riesgo" },
            { id: "inactive", label: "Inactivos" },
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
        <Card>
          <EmptyState
            title="Sin clientes en este segmento"
            description="Cambiá el filtro o ajustá los días de segmentación en Configuración."
          />
        </Card>
      ) : (
        <Card className="overflow-x-auto">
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
                const seg =
                  SEGMENT_META[c.segment as keyof typeof SEGMENT_META];
                return (
                  <tr key={c.customer_id} className="hover:bg-black/[0.02]">
                    <td className="py-3 px-4">
                      <div className="font-medium">{c.full_name}</div>
                      <div className="text-[12px] text-[var(--texto-3)]">
                        {c.primary_vehicle_model
                          ? `${c.primary_vehicle_plate} · ${c.primary_vehicle_model}`
                          : c.phone_e164 || "Sin teléfono"}
                      </div>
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
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      {canWhatsApp && c.phone_e164 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setWaCustomer(c);
                            setWaCustomMessage("");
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
                              setFollowupTarget(c);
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

      {/* Modal WhatsApp wa.me */}
      <Dialog
        open={Boolean(waCustomer)}
        onOpenChange={(open) => {
          if (!open) setWaCustomer(null);
        }}
      >
        <DialogContent className="max-w-[540px]">
          <DialogHeader>
            <DialogTitle>Enviar WhatsApp · {waCustomer?.full_name}</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-4 space-y-4">
            <FormField label="Plantilla" htmlFor="wa-tpl">
              <select
                id="wa-tpl"
                value={selectedTemplateKey}
                onChange={(e) => {
                  setSelectedTemplateKey(e.target.value);
                  setWaCustomMessage("");
                }}
                className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.template_key}>
                    {t.title}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField
              label="Mensaje (editable antes de abrir WhatsApp)"
              htmlFor="wa-msg"
            >
              <textarea
                id="wa-msg"
                rows={4}
                value={
                  waCustomMessage ||
                  previewUrlResult?.message ||
                  activeTemplate?.body ||
                  ""
                }
                onChange={(e) => {
                  setWaCustomMessage(e.target.value);
                }}
                className="w-full rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] p-3 text-[14px]"
              />
            </FormField>

            {previewUrlResult && !previewUrlResult.valid && (
              <Alert variant="danger">
                {previewUrlResult.error ?? "Teléfono inválido para WhatsApp."}
              </Alert>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setWaCustomer(null);
              }}
            >
              Cerrar
            </Button>
            {previewUrlResult?.valid && previewUrlResult.url && (
              <Button asChild>
                <a
                  href={previewUrlResult.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    void handleLogWhatsAppClick();
                  }}
                >
                  Abrir en WhatsApp
                </a>
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal gestión de seguimiento */}
      <Dialog
        open={Boolean(followupTarget)}
        onOpenChange={(open) => {
          if (!open) setFollowupTarget(null);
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

                <div className="flex gap-2">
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
                        {new Date(act.created_at).toLocaleString("es-AR")} ·{" "}
                        {act.activity_type}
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
                setFollowupTarget(null);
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
