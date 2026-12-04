import { zodResolver } from "@hookform/resolvers/zod";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { useAuth } from "@/features/auth/useAuth";
import { customerFullNameSchema } from "@/features/customers/customer-rules";
import {
  usePermission,
  useWorkspace,
} from "@/features/workspaces/useWorkspace";
import { ConfirmDialog } from "@/shared/components/ConfirmDialog";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import {
  StatusChip,
  type OperationalStatus,
} from "@/shared/components/StatusChip";
import { useDebouncedValue } from "@/shared/hooks/useDebouncedValue";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { chunk } from "@/shared/lib/fetch-all";
import { formatMoneyFromMinor } from "@/shared/lib/money";
import { normalizePhoneToE164 } from "@/shared/lib/phone";
import { formatPlateForDisplay, type PlateFormat } from "@/shared/lib/plate";
import { toIlikeTerm } from "@/shared/lib/search";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { DEFAULT_TIME_ZONE, formatInZone } from "@/shared/lib/workspace-time";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { FormField } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

const LIST_PAGE = 50;

const customerSchema = z.object({
  fullName: customerFullNameSchema,
  phone: z.string().trim(),
  email: z
    .string()
    .trim()
    .refine((v) => v === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), {
      error: "Correo electrónico inválido.",
    }),
  notes: z.string().trim(),
});

type CustomerFormValues = z.infer<typeof customerSchema>;

interface CustomerRow {
  id: string;
  full_name: string;
  phone_raw: string | null;
  phone_e164: string | null;
  email: string | null;
  notes: string | null;
  archived_at: string | null;
  anonymized_at: string | null;
  created_at: string;
}

interface CustomerStatsRow {
  customer_id: string | null;
  total_visits: number | null;
  completed_visits: number | null;
  last_visit_at: string | null;
  total_billed_minor: number | null;
  total_paid_minor: number | null;
}

function CustomerModal({
  open,
  onOpenChange,
  wsId,
  editing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  wsId: string;
  editing: CustomerRow | null;
  onSaved: () => Promise<void>;
}) {
  const { user } = useAuth();
  const isOnline = useOnlineStatus();
  const supabase = getSupabaseClient();

  const form = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      fullName: editing?.full_name ?? "",
      phone: editing?.phone_raw ?? editing?.phone_e164 ?? "",
      email: editing?.email ?? "",
      notes: editing?.notes ?? "",
    },
  });

  const watchedPhone = useWatch({ control: form.control, name: "phone" });
  const parsedPhone =
    watchedPhone.trim().length > 0
      ? normalizePhoneToE164(watchedPhone, "AR")
      : null;
  const phoneToCheck = useDebouncedValue(
    parsedPhone?.valid ? (parsedPhone.e164 ?? "") : "",
  );
  const duplicateQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "customer-phone", phoneToCheck),
    enabled: Boolean(supabase && wsId && phoneToCheck),
    queryFn: async () => {
      if (!supabase) return [];
      const { data, error } = await supabase
        .from("customers")
        .select("id, full_name")
        .eq("workspace_id", wsId)
        .eq("phone_e164", phoneToCheck)
        .is("archived_at", null)
        .limit(2);
      if (error) throw error;
      return data;
    },
  });
  const duplicatePhone = duplicateQuery.data?.find((c) => c.id !== editing?.id);

  const onSubmit = form.handleSubmit(async (values) => {
    if (!supabase || !wsId) return;

    let phoneE164: string | null = null;
    if (values.phone.trim().length > 0) {
      const normalized = normalizePhoneToE164(values.phone, "AR");
      if (!normalized.valid || !normalized.e164) {
        form.setError("phone", {
          message: normalized.error ?? "Teléfono inválido.",
        });
        return;
      }
      phoneE164 = normalized.e164;
    }

    if (editing) {
      const { error } = await supabase
        .from("customers")
        .update({
          full_name: values.fullName.trim(),
          phone_raw: values.phone.trim() || null,
          phone_e164: phoneE164,
          email: values.email.trim() || null,
          notes: values.notes.trim() || null,
        })
        .eq("id", editing.id)
        .eq("workspace_id", wsId);
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Cliente actualizado.");
    } else {
      const { error } = await supabase.from("customers").insert({
        workspace_id: wsId,
        full_name: values.fullName.trim(),
        phone_raw: values.phone.trim() || null,
        phone_e164: phoneE164,
        email: values.email.trim() || null,
        notes: values.notes.trim() || null,
        created_by: user?.id ?? null,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Cliente registrado.");
    }

    await onSaved();
    onOpenChange(false);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {editing ? "Editar cliente" : "Nuevo cliente"}
          </DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            void onSubmit(e);
          }}
          className="px-6 py-4 space-y-4"
          noValidate
        >
          <FormField
            label="Nombre y apellido"
            htmlFor="cust-name"
            error={form.formState.errors.fullName?.message}
            required
          >
            <Input
              id="cust-name"
              placeholder="Ej. Juan Pérez"
              {...form.register("fullName")}
            />
          </FormField>

          <FormField
            label="Teléfono (WhatsApp)"
            htmlFor="cust-phone"
            hint="Ej. 11 4455 6677 · Se normaliza a E.164"
            error={form.formState.errors.phone?.message}
          >
            <Input
              id="cust-phone"
              placeholder="11 4455 6677"
              {...form.register("phone")}
            />
          </FormField>

          {duplicatePhone && (
            <Alert variant="warning">
              Ya existe un cliente con ese teléfono:{" "}
              <strong>{duplicatePhone.full_name}</strong>. Verificá si no se
              trata de la misma persona.
            </Alert>
          )}

          <FormField
            label="Correo electrónico"
            htmlFor="cust-email"
            error={form.formState.errors.email?.message}
          >
            <Input
              id="cust-email"
              type="email"
              placeholder="cliente@correo.com"
              {...form.register("email")}
            />
          </FormField>

          <FormField
            label="Notas internas"
            htmlFor="cust-notes"
            error={form.formState.errors.notes?.message}
          >
            <Input
              id="cust-notes"
              placeholder="Preferencias de lavado o indicaciones"
              {...form.register("notes")}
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
              disabled={!isOnline}
              loading={form.formState.isSubmitting}
            >
              {editing ? "Guardar cambios" : "Crear cliente"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CustomersPage() {
  const { activeWorkspace } = useWorkspace();
  const canRead = usePermission("customers.read");
  const canWrite = usePermission("customers.write");
  const canArchive = usePermission("customers.archive");
  const canAnonymize = usePermission("customers.anonymize");
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const wsId = activeWorkspace?.workspace_id ?? "";

  const timeZone = activeWorkspace?.timezone ?? DEFAULT_TIME_ZONE;

  const [search, setSearch] = useState("");
  const term = useDebouncedValue(search);
  const [listLimit, setListLimit] = useState(LIST_PAGE);
  const [showArchived, setShowArchived] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerRow | null>(null);
  const [detailCustomer, setDetailCustomer] = useState<CustomerRow | null>(
    null,
  );
  const [confirmAction, setConfirmAction] = useState<
    | { type: "archive"; row: CustomerRow }
    | { type: "anonymize"; row: CustomerRow }
    | null
  >(null);
  const [actionLoading, setActionLoading] = useState(false);

  const customersQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "customers", {
      showArchived,
      term,
      listLimit,
    }),
    placeholderData: keepPreviousData,
    enabled: Boolean(supabase && wsId && canRead),
    queryFn: async () => {
      if (!supabase)
        return { customers: [], stats: new Map<string, CustomerStatsRow>() };
      let q = supabase
        .from("customers")
        .select(
          "id, full_name, phone_raw, phone_e164, email, notes, archived_at, anonymized_at, created_at",
        )
        .eq("workspace_id", wsId)
        .order("full_name", { ascending: true })
        .order("id", { ascending: true })
        .limit(listLimit);
      if (!showArchived) {
        q = q.is("archived_at", null);
      }
      const like = toIlikeTerm(term);
      if (like) {
        q = q.or(
          ["full_name", "phone_e164", "phone_raw", "email"]
            .map((column) => `${column}.ilike.${like}`)
            .join(","),
        );
      }
      const { data: rows, error: rErr } = await q;
      if (rErr) throw rErr;
      const statsPages = await Promise.all(
        chunk(rows.map((r) => r.id)).map((ids) =>
          supabase
            .from("customer_stats")
            .select(
              "customer_id, total_visits, completed_visits, last_visit_at, total_billed_minor, total_paid_minor",
            )
            .eq("workspace_id", wsId)
            .in("customer_id", ids),
        ),
      );
      const statsRows: CustomerStatsRow[] = [];
      for (const page of statsPages) {
        if (page.error) throw page.error;
        statsRows.push(...page.data);
      }
      const statsMap = new Map<string, CustomerStatsRow>();
      for (const s of statsRows) {
        if (s.customer_id) statsMap.set(s.customer_id, s);
      }
      return { customers: rows, stats: statsMap };
    },
  });

  const detailQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "customer-detail", detailCustomer?.id),
    enabled: Boolean(supabase && wsId && detailCustomer),
    queryFn: async () => {
      if (!supabase || !detailCustomer) return null;
      const [{ data: vehicles, error: vErr }, { data: appts, error: aErr }] =
        await Promise.all([
          supabase
            .from("vehicles")
            .select(
              "id, plate_normalized, plate_format, vehicle_type, brand, model, color, archived_at",
            )
            .eq("workspace_id", wsId)
            .eq("customer_id", detailCustomer.id)
            .order("created_at", { ascending: false }),
          supabase
            .from("appointments")
            .select("id, status, scheduled_start, total_minor")
            .eq("workspace_id", wsId)
            .eq("customer_id", detailCustomer.id)
            .order("scheduled_start", { ascending: false })
            .limit(20),
        ]);
      if (vErr) throw vErr;
      if (aErr) throw aErr;
      return { vehicles, appts };
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: workspaceQueryKey(wsId, "customers"),
    });
  };

  const executeConfirm = async () => {
    if (!supabase || !confirmAction) return;
    setActionLoading(true);
    try {
      if (confirmAction.type === "archive") {
        const { error } = await supabase.rpc("archive_customer", {
          p_customer_id: confirmAction.row.id,
        });
        if (error) {
          toast.error(mapDatabaseErrorMessage(error));
          return;
        }
        toast.success("Cliente archivado.");
      } else {
        const { error } = await supabase.rpc("anonymize_customer", {
          p_customer_id: confirmAction.row.id,
        });
        if (error) {
          toast.error(mapDatabaseErrorMessage(error));
          return;
        }
        toast.success("Datos personales del cliente anonimizados.");
      }
      setConfirmAction(null);
      setDetailCustomer(null);
      await refresh();
    } finally {
      setActionLoading(false);
    }
  };

  if (!canRead) {
    return (
      <Card>
        <EmptyState
          title="Acceso restringido"
          description="Tu rol actual no tiene permiso para consultar clientes."
        />
      </Card>
    );
  }

  if (customersQuery.isLoading) {
    return <LoadingSkeleton rows={6} />;
  }

  if (customersQuery.isError) {
    return (
      <ErrorState
        description="No pudimos cargar los clientes del lavadero."
        onRetry={() => {
          void customersQuery.refetch();
        }}
      />
    );
  }

  const filtered = customersQuery.data?.customers ?? [];
  const statsMap =
    customersQuery.data?.stats ?? new Map<string, CustomerStatsRow>();
  const detailLastVisit = detailCustomer
    ? statsMap.get(detailCustomer.id)?.last_visit_at
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">Clientes</h1>
          <p className="text-[14px] text-[var(--texto-3)]">
            Base de clientes, historial de visitas y resguardo de datos
            personales.
          </p>
        </div>
        {canWrite && (
          <Button
            type="button"
            data-tour="customers-new"
            disabled={!isOnline}
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            Nuevo cliente
          </Button>
        )}
      </div>

      <Card
        className="p-4 flex flex-wrap items-center gap-3"
        data-tour="customers-search"
      >
        <div className="flex-1 min-w-[220px]">
          <Input
            placeholder="Buscar por nombre, teléfono o correo..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setListLimit(LIST_PAGE);
            }}
          />
        </div>
        <label className="flex items-center gap-2 text-[13px] text-[var(--texto-2)] cursor-pointer">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => {
              setShowArchived(e.target.checked);
            }}
          />
          <span>Mostrar archivados</span>
        </label>
      </Card>

      {filtered.length === 0 ? (
        <Card data-tour="customers-list">
          <EmptyState
            title="Sin clientes para mostrar"
            description="Registrá el primer cliente del lavadero o ajustá el filtro de búsqueda."
            actionLabel={canWrite ? "Nuevo cliente" : undefined}
            onAction={
              canWrite
                ? () => {
                    setEditing(null);
                    setModalOpen(true);
                  }
                : undefined
            }
          />
        </Card>
      ) : (
        <Card className="overflow-x-auto" data-tour="customers-list">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-[var(--borde)] text-[12px] uppercase tracking-wider text-[var(--texto-3)]">
                <th className="py-3 px-4 font-semibold">Cliente</th>
                <th className="py-3 px-4 font-semibold">Contacto</th>
                <th className="py-3 px-4 font-semibold text-right">Visitas</th>
                <th className="py-3 px-4 font-semibold text-right">
                  Total abonado
                </th>
                <th className="py-3 px-4 font-semibold">Estado</th>
                <th className="py-3 px-4 font-semibold text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--borde)] text-[14px]">
              {filtered.map((c) => {
                const st = statsMap.get(c.id);
                return (
                  <tr key={c.id} className="hover:bg-black/[0.02]">
                    <td className="py-3 px-4 font-medium">
                      <button
                        type="button"
                        onClick={() => {
                          setDetailCustomer(c);
                        }}
                        className="text-left hover:underline cursor-pointer"
                      >
                        {c.full_name}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-[var(--texto-2)]">
                      <div>{c.phone_e164 ?? "Sin teléfono"}</div>
                      {c.email && (
                        <div className="text-[12px] text-[var(--texto-3)]">
                          {c.email}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right num-tabular">
                      {st?.total_visits ?? 0}
                    </td>
                    <td className="py-3 px-4 text-right num-tabular font-medium">
                      {formatMoneyFromMinor(st?.total_paid_minor ?? 0)}
                    </td>
                    <td className="py-3 px-4">
                      {c.anonymized_at ? (
                        <Badge variant="neutral">Anonimizado</Badge>
                      ) : c.archived_at ? (
                        <Badge variant="warning">Archivado</Badge>
                      ) : (
                        <Badge variant="success">Activo</Badge>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setDetailCustomer(c);
                        }}
                      >
                        Ficha
                      </Button>
                      {canWrite && !c.anonymized_at && (
                        <Button
                          type="button"
                          size="sm"
                          variant="tertiary"
                          disabled={!isOnline}
                          onClick={() => {
                            setEditing(c);
                            setModalOpen(true);
                          }}
                        >
                          Editar
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filtered.length >= listLimit && (
            <div className="p-3 text-center">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={customersQuery.isFetching}
                onClick={() => {
                  setListLimit((n) => n + LIST_PAGE);
                }}
              >
                Ver más
              </Button>
            </div>
          )}
        </Card>
      )}

      {modalOpen && (
        <CustomerModal
          key={editing?.id ?? "new"}
          open={modalOpen}
          onOpenChange={setModalOpen}
          wsId={wsId}
          editing={editing}
          onSaved={refresh}
        />
      )}

      <Dialog
        open={Boolean(detailCustomer)}
        onOpenChange={(open) => {
          if (!open) setDetailCustomer(null);
        }}
      >
        <DialogContent className="max-w-[620px]">
          <DialogHeader>
            <DialogTitle>{detailCustomer?.full_name}</DialogTitle>
            <DialogDescription>
              {detailCustomer?.phone_e164 ?? "Sin teléfono"}{" "}
              {detailCustomer?.email ? `· ${detailCustomer.email}` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="px-6 py-4 space-y-4 max-h-[70vh] overflow-y-auto">
            {detailCustomer?.notes && (
              <Alert variant="info">{detailCustomer.notes}</Alert>
            )}

            {detailCustomer && (
              <p className="text-[13px] text-[var(--texto-2)]">
                Alta:{" "}
                {formatInZone(
                  detailCustomer.created_at,
                  "dd/MM/yyyy",
                  timeZone,
                )}{" "}
                · Última visita:{" "}
                {detailLastVisit
                  ? formatInZone(detailLastVisit, "dd/MM/yyyy", timeZone)
                  : "sin visitas"}
              </p>
            )}

            {detailQuery.isError && (
              <ErrorState
                description="No pudimos cargar los vehículos y turnos del cliente."
                onRetry={() => {
                  void detailQuery.refetch();
                }}
              />
            )}

            <div>
              <h3 className="text-[13px] font-semibold uppercase tracking-wide text-[var(--texto-3)] mb-2">
                Vehículos asociados
              </h3>
              {detailQuery.isLoading ? (
                <LoadingSkeleton rows={2} />
              ) : (detailQuery.data?.vehicles ?? []).length === 0 ? (
                <p className="text-[13px] text-[var(--texto-3)]">
                  Sin vehículos asociados aún.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {(detailQuery.data?.vehicles ?? []).map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center justify-between rounded-[8px] border border-[var(--borde)] px-3 py-2 text-[13px]"
                    >
                      <div>
                        <span className="patente font-semibold mr-2">
                          {formatPlateForDisplay(
                            v.plate_normalized,
                            v.plate_format as PlateFormat,
                          )}
                        </span>
                        <span>
                          {v.brand} {v.model}
                          {v.color ? ` · ${v.color}` : ""}
                        </span>
                      </div>
                      {v.archived_at && (
                        <Badge variant="warning">Archivado</Badge>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-[13px] font-semibold uppercase tracking-wide text-[var(--texto-3)] mb-2">
                Últimos turnos
              </h3>
              {(detailQuery.data?.appts ?? []).length === 0 ? (
                <p className="text-[13px] text-[var(--texto-3)]">
                  Sin historial de turnos registrado.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {(detailQuery.data?.appts ?? []).map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between rounded-[8px] border border-[var(--borde)] px-3 py-2 text-[13px]"
                    >
                      <span>
                        {formatInZone(
                          a.scheduled_start,
                          "dd/MM/yy HH:mm",
                          timeZone,
                        )}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="num-tabular font-medium">
                          {formatMoneyFromMinor(a.total_minor)}
                        </span>
                        <StatusChip status={a.status as OperationalStatus} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <DialogFooter className="flex-wrap justify-between">
            <div className="flex items-center gap-2">
              {detailCustomer &&
                canArchive &&
                !detailCustomer.archived_at &&
                !detailCustomer.anonymized_at && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={!isOnline}
                    onClick={() => {
                      setConfirmAction({
                        type: "archive",
                        row: detailCustomer,
                      });
                    }}
                  >
                    Archivar
                  </Button>
                )}
              {detailCustomer &&
                canAnonymize &&
                !detailCustomer.anonymized_at && (
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={!isOnline}
                    onClick={() => {
                      setConfirmAction({
                        type: "anonymize",
                        row: detailCustomer,
                      });
                    }}
                  >
                    Anonimizar (Ley 25.326)
                  </Button>
                )}
            </div>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setDetailCustomer(null);
              }}
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onOpenChange={(open) => {
          if (!open) setConfirmAction(null);
        }}
        title={
          confirmAction?.type === "anonymize"
            ? "Anonimizar datos personales"
            : "Archivar cliente"
        }
        description={
          confirmAction?.type === "anonymize"
            ? `Esta acción es IRREVERSIBLE. Se borran los datos de contacto y las notas de ${confirmAction.row.full_name}, las patentes y notas de sus vehículos actuales, los textos de sus turnos, cobros y seguimientos, y las copias en auditoría. Se conservan importes, fechas e historial de servicios. No alcanza a copias de seguridad ni a archivos ya exportados.`
            : `¿Confirmás archivar a ${confirmAction?.row.full_name ?? ""}?`
        }
        confirmLabel={
          confirmAction?.type === "anonymize" ? "Anonimizar" : "Archivar"
        }
        destructive={confirmAction?.type === "anonymize"}
        confirmPhrase={
          confirmAction?.type === "anonymize" ? "ANONIMIZAR" : undefined
        }
        loading={actionLoading}
        onConfirm={() => {
          void executeConfirm();
        }}
      />
    </div>
  );
}
