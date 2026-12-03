import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { AvailabilitySettingsSection } from "@/features/settings/AvailabilitySettingsSection";
import {
  workspaceSettingsSchema,
  type WorkspaceSettingsValues,
} from "@/features/settings/schemas";
import { WorkspaceLogoSection } from "@/features/settings/WorkspaceLogoSection";
import {
  usePermission,
  useWorkspace,
} from "@/features/workspaces/useWorkspace";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { validateWorkspaceBrandColor } from "@/shared/lib/color";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { normalizePhoneToE164 } from "@/shared/lib/phone";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { TEMPLATE_VARIABLES } from "@/shared/lib/whatsapp";
import { DEFAULT_TIME_ZONE } from "@/shared/lib/workspace-time";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { FormField } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

function WhatsAppTemplatesSection({ wsId }: { wsId: string }) {
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const tplQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "whatsapp-templates"),
    enabled: Boolean(supabase && wsId),
    queryFn: async () => {
      if (!supabase) return [];
      const { data, error } = await supabase
        .from("message_templates")
        .select("id, template_key, title, body, is_active")
        .eq("workspace_id", wsId)
        .order("title", { ascending: true });
      if (error) throw error;
      return data;
    },
  });

  const handleSaveTemplate = async (id: string, fallbackBody: string) => {
    const body = (drafts[id] ?? fallbackBody).trim();
    if (!supabase || body.length < 5) return;
    const { error } = await supabase
      .from("message_templates")
      .update({ body })
      .eq("id", id)
      .eq("workspace_id", wsId);
    if (error) {
      toast.error(mapDatabaseErrorMessage(error));
      return;
    }
    toast.success("Plantilla guardada.");
    await queryClient.invalidateQueries({
      queryKey: workspaceQueryKey(wsId, "whatsapp-templates"),
    });
  };

  if (tplQuery.isLoading) return <LoadingSkeleton rows={3} />;

  return (
    <Card className="p-5 space-y-4" data-tour="settings-templates">
      <div>
        <h2 className="text-[16px] font-semibold">Plantillas de WhatsApp</h2>
        <p className="text-[13px] text-[var(--texto-3)]">
          Variables disponibles:{" "}
          <code>{TEMPLATE_VARIABLES.map((v) => `{${v}}`).join(", ")}</code>
        </p>
      </div>
      <div className="space-y-3">
        {(tplQuery.data ?? []).map((t) => (
          <div
            key={t.id}
            className="rounded-[8px] border border-[var(--borde)] p-3 space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="font-medium text-[14px]">{t.title}</span>
              <span className="font-mono-data text-[12px] text-[var(--texto-3)]">
                {t.template_key}
              </span>
            </div>
            <textarea
              rows={2}
              value={drafts[t.id] ?? t.body}
              onChange={(e) => {
                setDrafts((prev) => ({ ...prev, [t.id]: e.target.value }));
              }}
              className="w-full rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] p-2.5 text-[13px]"
            />
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!isOnline}
                onClick={() => {
                  void handleSaveTemplate(t.id, t.body);
                }}
              >
                Guardar plantilla
              </Button>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function WorkspaceSettingsPage() {
  const { activeWorkspace, refreshWorkspaces } = useWorkspace();
  const canManage = usePermission("workspace.settings.manage");
  const canManageAvailability = usePermission("availability.manage");
  const canManageTemplates = usePermission("whatsapp.templates.manage");
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const wsId = activeWorkspace?.workspace_id ?? "";

  const settingsQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "settings"),
    enabled: Boolean(supabase && wsId && canManage),
    queryFn: async () => {
      if (!supabase) return null;
      const [{ data: ws, error: wsErr }, { data: st, error: stErr }] =
        await Promise.all([
          supabase
            .from("workspaces")
            .select(
              "id, name, timezone, brand_color, contact_phone_e164, contact_email, address",
            )
            .eq("id", wsId)
            .single(),
          supabase
            .from("workspace_settings")
            .select(
              "workspace_id, slot_minutes, allow_walk_ins, crm_recent_max_days, crm_recover_max_days, crm_inactive_max_days",
            )
            .eq("workspace_id", wsId)
            .single(),
        ]);
      if (wsErr) throw wsErr;
      if (stErr) throw stErr;
      return { ws, st };
    },
  });

  const form = useForm<WorkspaceSettingsValues>({
    resolver: zodResolver(workspaceSettingsSchema),
    values: settingsQuery.data
      ? {
          name: settingsQuery.data.ws.name,
          timezone: settingsQuery.data.ws.timezone,
          brandColor: settingsQuery.data.ws.brand_color,
          contactPhone: settingsQuery.data.ws.contact_phone_e164 ?? "",
          contactEmail: settingsQuery.data.ws.contact_email ?? "",
          address: settingsQuery.data.ws.address ?? "",
          slotMinutes: settingsQuery.data.st.slot_minutes,
          allowWalkIns: settingsQuery.data.st.allow_walk_ins,
          crmRecentMaxDays: settingsQuery.data.st.crm_recent_max_days,
          crmRecoverMaxDays: settingsQuery.data.st.crm_recover_max_days,
          crmInactiveMaxDays: settingsQuery.data.st.crm_inactive_max_days,
        }
      : undefined,
  });

  const onSubmit = form.handleSubmit(async (values) => {
    if (!supabase || !wsId) return;

    // Solo se exige al cambiarlo: los espacios con el color inicial pueden guardar
    const brandColor = values.brandColor.toUpperCase();
    if (brandColor !== settingsQuery.data?.ws.brand_color.toUpperCase()) {
      const check = validateWorkspaceBrandColor(brandColor);
      if (!check.valid) {
        form.setError("brandColor", { message: check.reason });
        return;
      }
    }

    let phoneE164: string | null = null;
    if (values.contactPhone && values.contactPhone.trim().length > 0) {
      const parsed = normalizePhoneToE164(values.contactPhone);
      if (!parsed.valid || !parsed.e164) {
        toast.error(parsed.error ?? "Teléfono de contacto inválido.");
        return;
      }
      phoneE164 = parsed.e164;
    }

    const { error: wsErr } = await supabase
      .from("workspaces")
      .update({
        name: values.name.trim(),
        timezone: values.timezone.trim(),
        brand_color: brandColor,
        contact_phone_e164: phoneE164,
        contact_email: values.contactEmail?.trim() || null,
        address: values.address?.trim() || null,
      })
      .eq("id", wsId);

    if (wsErr) {
      toast.error(mapDatabaseErrorMessage(wsErr));
      return;
    }

    const { error: stErr } = await supabase
      .from("workspace_settings")
      .update({
        slot_minutes: values.slotMinutes,
        allow_walk_ins: values.allowWalkIns,
        crm_recent_max_days: values.crmRecentMaxDays,
        crm_recover_max_days: values.crmRecoverMaxDays,
        crm_inactive_max_days: values.crmInactiveMaxDays,
      })
      .eq("workspace_id", wsId);

    if (stErr) {
      toast.error(mapDatabaseErrorMessage(stErr));
      return;
    }

    await queryClient.invalidateQueries({
      queryKey: workspaceQueryKey(wsId, "settings"),
    });
    await refreshWorkspaces();
    toast.success("Configuración del espacio guardada.");
  });

  if (!canManage) {
    return (
      <Card>
        <EmptyState
          title="Acceso restringido"
          description="Tu rol actual no tiene el permiso workspace.settings.manage."
        />
      </Card>
    );
  }

  if (settingsQuery.isLoading) {
    return <LoadingSkeleton rows={6} />;
  }

  if (settingsQuery.isError) {
    return (
      <ErrorState
        description="No pudimos cargar la configuración del espacio."
        onRetry={() => {
          void settingsQuery.refetch();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[24px] leading-[32px]">
          Configuración del espacio
        </h1>
        <p className="text-[14px] text-[var(--texto-3)]">
          Identidad y parámetros operativos base de{" "}
          <strong>{activeWorkspace?.name}</strong>.
        </p>
      </div>

      <Card className="p-5 md:p-6" data-tour="settings-business">
        <form
          onSubmit={(e) => {
            void onSubmit(e);
          }}
          className="space-y-4 max-w-[680px]"
          noValidate
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField
              label="Nombre comercial del lavadero"
              htmlFor="ws-name"
              error={form.formState.errors.name?.message}
              required
            >
              <Input id="ws-name" {...form.register("name")} />
            </FormField>

            <FormField
              label="Color de marca (#RRGGBB)"
              htmlFor="ws-color"
              error={form.formState.errors.brandColor?.message}
              required
            >
              <Input
                id="ws-color"
                className="font-mono-data"
                {...form.register("brandColor")}
              />
            </FormField>

            <FormField
              label="Zona horaria"
              htmlFor="ws-tz"
              error={form.formState.errors.timezone?.message}
              required
            >
              <Input id="ws-tz" {...form.register("timezone")} />
            </FormField>

            <FormField
              label="Teléfono de contacto"
              htmlFor="ws-phone"
              error={form.formState.errors.contactPhone?.message}
            >
              <Input
                id="ws-phone"
                placeholder="+54 9 11 ..."
                {...form.register("contactPhone")}
              />
            </FormField>

            <FormField
              label="Correo de contacto"
              htmlFor="ws-email"
              error={form.formState.errors.contactEmail?.message}
            >
              <Input id="ws-email" {...form.register("contactEmail")} />
            </FormField>

            <FormField
              label="Dirección"
              htmlFor="ws-addr"
              error={form.formState.errors.address?.message}
            >
              <Input id="ws-addr" {...form.register("address")} />
            </FormField>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-3 border-t border-[var(--borde)]">
            <FormField
              label="Bloque agenda (min)"
              htmlFor="ws-slot"
              error={form.formState.errors.slotMinutes?.message}
            >
              <select
                id="ws-slot"
                className="w-full h-10 rounded-[8px] border border-[var(--borde)] bg-[var(--superficie)] px-3 text-[14px]"
                {...form.register("slotMinutes", { valueAsNumber: true })}
              >
                <option value={10}>10 min</option>
                <option value={15}>15 min</option>
                <option value={20}>20 min</option>
                <option value={30}>30 min</option>
                <option value={60}>60 min</option>
              </select>
            </FormField>

            <FormField
              label="CRM reciente (días)"
              htmlFor="ws-crm1"
              error={form.formState.errors.crmRecentMaxDays?.message}
            >
              <Input
                id="ws-crm1"
                type="number"
                {...form.register("crmRecentMaxDays", { valueAsNumber: true })}
              />
            </FormField>

            <FormField
              label="CRM recuperar (días)"
              htmlFor="ws-crm2"
              error={form.formState.errors.crmRecoverMaxDays?.message}
            >
              <Input
                id="ws-crm2"
                type="number"
                {...form.register("crmRecoverMaxDays", { valueAsNumber: true })}
              />
            </FormField>

            <FormField
              label="CRM inactivo (días)"
              htmlFor="ws-crm3"
              error={form.formState.errors.crmInactiveMaxDays?.message}
            >
              <Input
                id="ws-crm3"
                type="number"
                {...form.register("crmInactiveMaxDays", {
                  valueAsNumber: true,
                })}
              />
            </FormField>
          </div>

          <label className="flex items-center gap-2 text-[14px] cursor-pointer">
            <input type="checkbox" {...form.register("allowWalkIns")} />
            <span>Permitir recepción de vehículos sin turno previo</span>
          </label>

          <Button
            type="submit"
            disabled={!isOnline || form.formState.isSubmitting}
          >
            {form.formState.isSubmitting
              ? "Guardando…"
              : "Guardar configuración"}
          </Button>
        </form>
      </Card>

      {wsId && <WorkspaceLogoSection wsId={wsId} />}

      {canManageAvailability && wsId && (
        <div data-tour="settings-availability">
          <AvailabilitySettingsSection
            wsId={wsId}
            timeZone={activeWorkspace?.timezone ?? DEFAULT_TIME_ZONE}
          />
        </div>
      )}

      {canManageTemplates && wsId && <WhatsAppTemplatesSection wsId={wsId} />}
    </div>
  );
}
