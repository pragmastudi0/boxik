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
import { fetchAllPages } from "@/shared/lib/fetch-all";
import { formatMoneyFromMinor } from "@/shared/lib/money";
import {
  formatPlateForDisplay,
  validateAndNormalizePlate,
  type PlateFormat,
} from "@/shared/lib/plate";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { toIlikeTerm } from "@/shared/lib/search";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { DEFAULT_TIME_ZONE, formatInZone } from "@/shared/lib/workspace-time";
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

const LIST_PAGE = 50;

const PLATE_FORMAT_OPTIONS: Array<{ value: PlateFormat; label: string }> = [
  { value: "mercosur_car", label: "Mercosur auto (AB 123 CD)" },
  { value: "mercosur_moto", label: "Mercosur moto (A 123 BCD)" },
  { value: "old_1995", label: "Patente 1995 (ABC 123)" },
  { value: "other_foreign", label: "Extranjera / especial" },
  { value: "unplated", label: "Sin patente" },
];

const VEHICLE_TYPES = [
  { value: "car", label: "Auto" },
  { value: "suv", label: "SUV" },
  { value: "pickup", label: "Pickup" },
  { value: "van", label: "Utilitario / Van" },
  { value: "motorcycle", label: "Moto" },
  { value: "truck", label: "Camión" },
  { value: "other", label: "Otro" },
] as const;

const vehicleSchema = z.object({
  customerId: z.string().min(1, "Seleccioná un cliente propietario."),
  plateFormat: z.enum([
    "mercosur_car",
    "mercosur_moto",
    "old_1995",
    "other_foreign",
    "unplated",
  ]),
  plateRaw: z.string().trim(),
  vehicleType: z.enum([
    "car",
    "suv",
    "pickup",
    "van",
    "motorcycle",
    "truck",
    "other",
  ]),
  brand: z.string().trim().min(1, "Ingresá la marca."),
  model: z.string().trim().min(1, "Ingresá el modelo."),
  color: z.string().trim(),
  year: z.string().trim(),
  notes: z.string().trim(),
});

type VehicleFormValues = z.infer<typeof vehicleSchema>;

interface VehicleRow {
  id: string;
  customer_id: string;
  plate_raw: string | null;
  plate_normalized: string | null;
  plate_format: string;
  vehicle_type: string;
  brand: string;
  model: string;
  color: string | null;
  year: number | null;
  notes: string | null;
  archived_at: string | null;
  customer_name: string;
}

function VehicleModal({
  open,
  onOpenChange,
  wsId,
  editing,
  customers,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  wsId: string;
  editing: VehicleRow | null;
  customers: Array<{ id: string; full_name: string }>;
  onSaved: () => Promise<void>;
}) {
  const isOnline = useOnlineStatus();
  const supabase = getSupabaseClient();

  const form = useForm<VehicleFormValues>({
    resolver: zodResolver(vehicleSchema),
    defaultValues: {
      customerId: editing?.customer_id ?? customers[0]?.id ?? "",
      plateFormat:
        (editing?.plate_format as PlateFormat | undefined) ?? "mercosur_car",
      plateRaw: editing?.plate_raw ?? editing?.plate_normalized ?? "",
      vehicleType:
        (editing?.vehicle_type as
          VehicleFormValues["vehicleType"] | undefined) ?? "car",
      brand: editing?.brand ?? "",
      model: editing?.model ?? "",
      color: editing?.color ?? "",
      year: editing?.year ? String(editing.year) : "",
      notes: editing?.notes ?? "",
    },
  });

  const selectedFormat = useWatch({
    control: form.control,
    name: "plateFormat",
  });

  const onSubmit = form.handleSubmit(async (values) => {
    if (!supabase || !wsId) return;

    const plateRes = validateAndNormalizePlate(
      values.plateRaw,
      values.plateFormat,
    );
    if (!plateRes.valid) {
      form.setError("plateRaw", {
        message: plateRes.error ?? "Patente inválida.",
      });
      return;
    }

    let yearNum: number | null = null;
    if (values.year.trim() !== "") {
      const parsedYear = Number(values.year);
      if (
        !Number.isInteger(parsedYear) ||
        parsedYear < 1900 ||
        parsedYear > 2100
      ) {
        form.setError("year", { message: "Año entre 1900 y 2100." });
        return;
      }
      yearNum = parsedYear;
    }

    if (editing) {
      const { error } = await supabase
        .from("vehicles")
        .update({
          plate_raw:
            plateRes.format === "unplated" ? null : values.plateRaw.trim(),
          plate_format: plateRes.format,
          vehicle_type: values.vehicleType,
          brand: values.brand.trim(),
          model: values.model.trim(),
          color: values.color.trim() || null,
          year: yearNum,
          notes: values.notes.trim() || null,
        })
        .eq("id", editing.id)
        .eq("workspace_id", wsId);
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Vehículo actualizado.");
    } else {
      const { error } = await supabase.from("vehicles").insert({
        workspace_id: wsId,
        customer_id: values.customerId,
        plate_raw:
          plateRes.format === "unplated" ? null : values.plateRaw.trim(),
        plate_format: plateRes.format,
        vehicle_type: values.vehicleType,
        brand: values.brand.trim(),
        model: values.model.trim(),
        color: values.color.trim() || null,
        year: yearNum,
        notes: values.notes.trim() || null,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Vehículo registrado.");
    }

    await onSaved();
    onOpenChange(false);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[540px]">
        <DialogHeader>
          <DialogTitle>
            {editing ? "Editar vehículo" : "Nuevo vehículo"}
          </DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            void onSubmit(e);
          }}
          className="px-6 py-4 space-y-4"
          noValidate
        >
          {!editing && (
            <FormField
              label="Propietario"
              htmlFor="veh-cust"
              error={form.formState.errors.customerId?.message}
              required
            >
              <select
                id="veh-cust"
                className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
                {...form.register("customerId")}
              >
                <option value="">Seleccioná un cliente...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}
                  </option>
                ))}
              </select>
            </FormField>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <FormField
              label="Formato de patente"
              htmlFor="veh-fmt"
              error={form.formState.errors.plateFormat?.message}
              required
            >
              <select
                id="veh-fmt"
                className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
                {...form.register("plateFormat")}
              >
                {PLATE_FORMAT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField
              label="Patente"
              htmlFor="veh-plate"
              error={form.formState.errors.plateRaw?.message}
            >
              <Input
                id="veh-plate"
                className="patente"
                placeholder="AB 123 CD"
                disabled={selectedFormat === "unplated"}
                {...form.register("plateRaw")}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <FormField
              label="Tipo"
              htmlFor="veh-type"
              error={form.formState.errors.vehicleType?.message}
            >
              <select
                id="veh-type"
                className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
                {...form.register("vehicleType")}
              >
                {VEHICLE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField
              label="Marca"
              htmlFor="veh-brand"
              error={form.formState.errors.brand?.message}
              required
            >
              <Input
                id="veh-brand"
                placeholder="Toyota"
                {...form.register("brand")}
              />
            </FormField>

            <FormField
              label="Modelo"
              htmlFor="veh-model"
              error={form.formState.errors.model?.message}
              required
            >
              <Input
                id="veh-model"
                placeholder="Corolla"
                {...form.register("model")}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <FormField
              label="Color"
              htmlFor="veh-color"
              error={form.formState.errors.color?.message}
            >
              <Input
                id="veh-color"
                placeholder="Blanco"
                {...form.register("color")}
              />
            </FormField>
            <FormField
              label="Año"
              htmlFor="veh-year"
              error={form.formState.errors.year?.message}
            >
              <Input
                id="veh-year"
                placeholder="2023"
                {...form.register("year")}
              />
            </FormField>
          </div>

          <FormField label="Notas" htmlFor="veh-notes">
            <Input
              id="veh-notes"
              placeholder="Detalles de carrocería o cuidados"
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
              {editing ? "Guardar" : "Crear vehículo"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Servicios realizados al vehículo, con cualquiera de sus titulares (FR-VEH-05). */
function VehicleHistoryDialog({
  wsId,
  vehicle,
  timeZone,
  onClose,
}: {
  wsId: string;
  vehicle: VehicleRow;
  timeZone: string;
  onClose: () => void;
}) {
  const supabase = getSupabaseClient();
  const historyQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "vehicle-history", vehicle.id),
    enabled: Boolean(supabase && wsId),
    queryFn: async () => {
      if (!supabase) return [];
      const { data, error } = await supabase
        .from("appointments")
        .select(
          "id, status, scheduled_start, total_minor, appointment_services(id, service_name_snapshot)",
        )
        .eq("workspace_id", wsId)
        .eq("vehicle_id", vehicle.id)
        .order("scheduled_start", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data;
    },
  });

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-[560px]">
        <DialogHeader>
          <DialogTitle>
            Historial · {vehicle.brand} {vehicle.model}
          </DialogTitle>
        </DialogHeader>
        <div className="px-6 py-4 space-y-2 max-h-[70vh] overflow-y-auto">
          {vehicle.notes && (
            <p className="text-[13px] text-[var(--texto-2)]">
              Cuidados: {vehicle.notes}
            </p>
          )}
          {historyQuery.isLoading ? (
            <LoadingSkeleton rows={3} />
          ) : historyQuery.isError ? (
            <ErrorState
              description="No pudimos cargar el historial del vehículo."
              onRetry={() => {
                void historyQuery.refetch();
              }}
            />
          ) : (historyQuery.data ?? []).length === 0 ? (
            <p className="text-[13px] text-[var(--texto-3)]">
              Este vehículo todavía no tiene turnos.
            </p>
          ) : (
            (historyQuery.data ?? []).map((a) => (
              <div
                key={a.id}
                className="rounded-[8px] border border-[var(--borde)] px-3 py-2 text-[13px] space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span>
                    {formatInZone(
                      a.scheduled_start,
                      "dd/MM/yyyy HH:mm",
                      timeZone,
                    )}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="num-tabular">
                      {formatMoneyFromMinor(a.total_minor)}
                    </span>
                    <StatusChip status={a.status as OperationalStatus} />
                  </span>
                </div>
                <div className="text-[var(--texto-3)]">
                  {a.appointment_services
                    .map((sv) => sv.service_name_snapshot)
                    .join(", ")}
                </div>
              </div>
            ))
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

export function VehiclesPage() {
  const { activeWorkspace } = useWorkspace();
  const canRead = usePermission("vehicles.read");
  const canWrite = usePermission("vehicles.write");
  const canArchive = usePermission("vehicles.archive");
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const wsId = activeWorkspace?.workspace_id ?? "";

  const timeZone = activeWorkspace?.timezone ?? DEFAULT_TIME_ZONE;
  const canReadAgenda = usePermission("agenda.read");

  const [search, setSearch] = useState("");
  const term = useDebouncedValue(search);
  const [listLimit, setListLimit] = useState(LIST_PAGE);
  const [historyTarget, setHistoryTarget] = useState<VehicleRow | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<VehicleRow | null>(null);
  const [transferTarget, setTransferTarget] = useState<VehicleRow | null>(null);
  const [newOwnerId, setNewOwnerId] = useState("");
  const [transferReason, setTransferReason] = useState("");
  const [archiveTarget, setArchiveTarget] = useState<VehicleRow | null>(null);
  const [busy, setBusy] = useState(false);

  const vehiclesQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "vehicles", { term, listLimit }),
    placeholderData: keepPreviousData,
    enabled: Boolean(supabase && wsId && canRead),
    queryFn: async () => {
      if (!supabase) return { vehicles: [], customers: [] };
      const customers = await fetchAllPages((from, to) =>
        supabase
          .from("customers")
          .select("id, full_name")
          .eq("workspace_id", wsId)
          .is("archived_at", null)
          .is("anonymized_at", null)
          .order("full_name", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
      );

      let q = supabase
        .from("vehicles")
        .select(
          "id, customer_id, plate_raw, plate_normalized, plate_format, vehicle_type, brand, model, color, year, notes, archived_at",
        )
        .eq("workspace_id", wsId)
        .is("archived_at", null)
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .limit(listLimit);
      const like = toIlikeTerm(term);
      if (like) {
        const filters = [`brand.ilike.${like}`, `model.ilike.${like}`];
        // La patente se guarda sin espacios: "AB 123 CD" busca "AB123CD"
        const plate = term.replace(/[^a-z0-9]/gi, "");
        if (plate) filters.push(`plate_normalized.ilike."%${plate}%"`);
        const owners = customers
          .filter((c) =>
            c.full_name.toLowerCase().includes(term.trim().toLowerCase()),
          )
          .slice(0, 100)
          .map((c) => c.id);
        if (owners.length > 0) {
          filters.push(`customer_id.in.(${owners.join(",")})`);
        }
        q = q.or(filters.join(","));
      }
      const { data: vehs, error: vErr } = await q;
      if (vErr) throw vErr;

      const custMap = new Map(customers.map((c) => [c.id, c.full_name]));
      const vehicles: VehicleRow[] = vehs.map((v) => ({
        ...v,
        customer_name: custMap.get(v.customer_id) ?? "Cliente archivado",
      }));
      return { vehicles, customers };
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: workspaceQueryKey(wsId, "vehicles"),
    });
  };

  const handleTransfer = async () => {
    if (!supabase || !transferTarget || !newOwnerId) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("transfer_vehicle_owner", {
        p_vehicle_id: transferTarget.id,
        p_new_customer_id: newOwnerId,
        p_reason: transferReason.trim() || undefined,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Propietario del vehículo actualizado.");
      setTransferTarget(null);
      setNewOwnerId("");
      setTransferReason("");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleArchive = async () => {
    if (!supabase || !archiveTarget) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("archive_vehicle", {
        p_vehicle_id: archiveTarget.id,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Vehículo archivado.");
      setArchiveTarget(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  if (!canRead) {
    return (
      <Card>
        <EmptyState
          title="Acceso restringido"
          description="Tu rol actual no tiene permiso para consultar vehículos."
        />
      </Card>
    );
  }

  if (vehiclesQuery.isLoading) {
    return <LoadingSkeleton rows={6} />;
  }

  if (vehiclesQuery.isError) {
    return (
      <ErrorState
        description="No pudimos cargar el padrón de vehículos."
        onRetry={() => {
          void vehiclesQuery.refetch();
        }}
      />
    );
  }

  const filtered = vehiclesQuery.data?.vehicles ?? [];
  const customers = vehiclesQuery.data?.customers ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">Vehículos</h1>
          <p className="text-[14px] text-[var(--texto-3)]">
            Patentes normalizadas, propietarios y notas de cuidado por unidad.
          </p>
        </div>
        {canWrite && (
          <Button
            type="button"
            data-tour="vehicles-new"
            disabled={!isOnline || customers.length === 0}
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            Nuevo vehículo
          </Button>
        )}
      </div>

      <Card className="p-4" data-tour="vehicles-search">
        <Input
          placeholder="Buscar por patente, marca, modelo o propietario..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setListLimit(LIST_PAGE);
          }}
        />
      </Card>

      {filtered.length === 0 ? (
        <Card data-tour="vehicles-list">
          <EmptyState
            title="Sin vehículos registrados"
            description="Asociá un vehículo a un cliente para poder agendar turnos o recepciones."
            actionLabel={
              canWrite && customers.length > 0 ? "Nuevo vehículo" : undefined
            }
            onAction={
              canWrite && customers.length > 0
                ? () => {
                    setEditing(null);
                    setModalOpen(true);
                  }
                : undefined
            }
          />
        </Card>
      ) : (
        <Card className="overflow-x-auto" data-tour="vehicles-list">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-[var(--borde)] text-[12px] uppercase tracking-wider text-[var(--texto-3)]">
                <th className="py-3 px-4 font-semibold">Patente</th>
                <th className="py-3 px-4 font-semibold">Vehículo</th>
                <th className="py-3 px-4 font-semibold">Propietario</th>
                <th className="py-3 px-4 font-semibold">Color / Año</th>
                <th className="py-3 px-4 font-semibold text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--borde)] text-[14px]">
              {filtered.map((v) => (
                <tr key={v.id} className="hover:bg-black/[0.02]">
                  <td className="py-3 px-4">
                    <Badge variant="neutral" className="patente">
                      {formatPlateForDisplay(
                        v.plate_normalized,
                        v.plate_format as PlateFormat,
                      )}
                    </Badge>
                  </td>
                  <td className="py-3 px-4 font-medium">
                    {v.brand} {v.model}
                  </td>
                  <td className="py-3 px-4 text-[var(--texto-2)]">
                    {v.customer_name}
                  </td>
                  <td className="py-3 px-4 text-[var(--texto-3)]">
                    {[v.color, v.year ? String(v.year) : null]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </td>
                  <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                    {canReadAgenda && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setHistoryTarget(v);
                        }}
                      >
                        Historial
                      </Button>
                    )}
                    {canWrite && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={!isOnline}
                          onClick={() => {
                            setEditing(v);
                            setModalOpen(true);
                          }}
                        >
                          Editar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="tertiary"
                          disabled={!isOnline || customers.length < 2}
                          onClick={() => {
                            setTransferTarget(v);
                            setNewOwnerId(
                              customers.find((c) => c.id !== v.customer_id)
                                ?.id ?? "",
                            );
                          }}
                        >
                          Transferir titular
                        </Button>
                      </>
                    )}
                    {canArchive && (
                      <Button
                        type="button"
                        size="sm"
                        variant="tertiary"
                        disabled={!isOnline}
                        onClick={() => {
                          setArchiveTarget(v);
                        }}
                      >
                        Archivar
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length >= listLimit && (
            <div className="p-3 text-center">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={vehiclesQuery.isFetching}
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

      {historyTarget && (
        <VehicleHistoryDialog
          wsId={wsId}
          vehicle={historyTarget}
          timeZone={timeZone}
          onClose={() => {
            setHistoryTarget(null);
          }}
        />
      )}

      {modalOpen && (
        <VehicleModal
          key={editing?.id ?? "new"}
          open={modalOpen}
          onOpenChange={setModalOpen}
          wsId={wsId}
          editing={editing}
          customers={customers}
          onSaved={refresh}
        />
      )}

      <Dialog
        open={Boolean(transferTarget)}
        onOpenChange={(open) => {
          if (!open) setTransferTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Transferir titularidad de vehículo</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-4 space-y-4">
            <FormField label="Nuevo propietario" htmlFor="tr-owner" required>
              <select
                id="tr-owner"
                value={newOwnerId}
                onChange={(e) => {
                  setNewOwnerId(e.target.value);
                }}
                className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
              >
                {customers
                  .filter((c) => c.id !== transferTarget?.customer_id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name}
                    </option>
                  ))}
              </select>
            </FormField>
            <FormField label="Motivo (auditado)" htmlFor="tr-reason">
              <Input
                id="tr-reason"
                placeholder="Ej. Venta de la unidad"
                value={transferReason}
                onChange={(e) => {
                  setTransferReason(e.target.value);
                }}
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setTransferTarget(null);
              }}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!isOnline || !newOwnerId}
              loading={busy}
              onClick={() => {
                void handleTransfer();
              }}
            >
              Confirmar transferencia
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(open) => {
          if (!open) setArchiveTarget(null);
        }}
        title="Archivar vehículo"
        description={`¿Confirmás archivar ${archiveTarget?.brand ?? ""} ${archiveTarget?.model ?? ""}? La patente quedará libre si otro cliente la registra.`}
        confirmLabel="Archivar"
        loading={busy}
        onConfirm={() => {
          void handleArchive();
        }}
      />
    </div>
  );
}
