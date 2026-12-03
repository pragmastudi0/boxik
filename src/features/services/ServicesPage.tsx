import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import {
  usePermission,
  useWorkspace,
} from "@/features/workspaces/useWorkspace";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import {
  formatMoneyFromMinor,
  minorToPesos,
  parseUserMoneyInput,
} from "@/shared/lib/money";
import { workspaceQueryKey } from "@/shared/lib/query-client";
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

const serviceSchema = z.object({
  categoryId: z.string(),
  name: z.string().trim().min(2, "Ingresá el nombre del servicio."),
  description: z.string().trim(),
  pricePesos: z.string().trim().min(1, "Ingresá el precio en pesos."),
  estimatedMinutes: z
    .number()
    .int()
    .min(5, "Mínimo 5 minutos.")
    .max(1440, "Máximo 1440 minutos."),
  complexityPoints: z.number().min(0.25, "Mínimo 0.25 puntos.").max(20),
  isActive: z.boolean(),
});

type ServiceFormValues = z.infer<typeof serviceSchema>;

interface ServiceRow {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price_minor: number;
  estimated_minutes: number;
  complexity_points: number;
  is_active: boolean;
}

function ServiceModal({
  open,
  onOpenChange,
  wsId,
  editing,
  categories,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  wsId: string;
  editing: ServiceRow | null;
  categories: Array<{ id: string; name: string }>;
  onSaved: () => Promise<void>;
}) {
  const isOnline = useOnlineStatus();
  const supabase = getSupabaseClient();

  const form = useForm<ServiceFormValues>({
    resolver: zodResolver(serviceSchema),
    defaultValues: {
      categoryId: editing?.category_id ?? "",
      name: editing?.name ?? "",
      description: editing?.description ?? "",
      pricePesos: editing ? String(minorToPesos(editing.price_minor)) : "",
      estimatedMinutes: editing?.estimated_minutes ?? 45,
      complexityPoints: editing?.complexity_points ?? 1,
      isActive: editing?.is_active ?? true,
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    if (!supabase || !wsId) return;
    const priceMinor = parseUserMoneyInput(values.pricePesos);
    if (priceMinor === null || priceMinor < 0) {
      form.setError("pricePesos", {
        message: "Importe inválido (ej. 22000 o 22000,50).",
      });
      return;
    }

    if (editing) {
      const { error } = await supabase
        .from("services")
        .update({
          category_id: values.categoryId || null,
          name: values.name.trim(),
          description: values.description.trim() || null,
          price_minor: priceMinor,
          estimated_minutes: values.estimatedMinutes,
          complexity_points: values.complexityPoints,
          is_active: values.isActive,
        })
        .eq("id", editing.id)
        .eq("workspace_id", wsId);
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Servicio actualizado (precio registrado en historial).");
    } else {
      const { error } = await supabase.from("services").insert({
        workspace_id: wsId,
        category_id: values.categoryId || null,
        name: values.name.trim(),
        description: values.description.trim() || null,
        price_minor: priceMinor,
        estimated_minutes: values.estimatedMinutes,
        complexity_points: values.complexityPoints,
        is_active: values.isActive,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Servicio creado.");
    }

    await onSaved();
    onOpenChange(false);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[520px]">
        <DialogHeader>
          <DialogTitle>
            {editing ? "Editar servicio" : "Nuevo servicio"}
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
            label="Nombre del servicio"
            htmlFor="svc-name"
            error={form.formState.errors.name?.message}
            required
          >
            <Input
              id="svc-name"
              placeholder="Lavado completo + cera"
              {...form.register("name")}
            />
          </FormField>

          <FormField label="Categoría" htmlFor="svc-cat">
            <select
              id="svc-cat"
              className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
              {...form.register("categoryId")}
            >
              <option value="">Sin categoría</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </FormField>

          <div
            className="grid grid-cols-1 md:grid-cols-3 gap-3"
            data-tour="service-price"
          >
            <FormField
              label="Precio (ARS)"
              htmlFor="svc-price"
              error={form.formState.errors.pricePesos?.message}
              required
            >
              <Input
                id="svc-price"
                className="num-tabular"
                placeholder="22000"
                {...form.register("pricePesos")}
              />
            </FormField>
            <FormField
              label="Duración (min)"
              htmlFor="svc-mins"
              error={form.formState.errors.estimatedMinutes?.message}
              required
            >
              <Input
                id="svc-mins"
                type="number"
                className="num-tabular"
                {...form.register("estimatedMinutes", { valueAsNumber: true })}
              />
            </FormField>
            <FormField
              label="Complejidad (pts)"
              htmlFor="svc-pts"
              error={form.formState.errors.complexityPoints?.message}
              required
            >
              <Input
                id="svc-pts"
                data-tour="service-complexity"
                type="number"
                step="0.25"
                className="num-tabular"
                {...form.register("complexityPoints", { valueAsNumber: true })}
              />
            </FormField>
          </div>

          <FormField label="Descripción" htmlFor="svc-desc">
            <Input
              id="svc-desc"
              placeholder="Qué incluye el servicio"
              {...form.register("description")}
            />
          </FormField>

          <label className="flex items-center gap-2 text-[14px] cursor-pointer">
            <input type="checkbox" {...form.register("isActive")} />
            <span>Servicio activo para agendar</span>
          </label>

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
              {editing ? "Guardar cambios" : "Crear servicio"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ServicesPage() {
  const { activeWorkspace } = useWorkspace();
  const canRead = usePermission("services.read");
  const canManage = usePermission("services.manage");
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const wsId = activeWorkspace?.workspace_id ?? "";

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceRow | null>(null);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [catOpen, setCatOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [historySvc, setHistorySvc] = useState<ServiceRow | null>(null);

  const servicesQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "services"),
    enabled: Boolean(supabase && wsId && canRead),
    queryFn: async () => {
      if (!supabase) return { services: [], categories: [] };
      const [{ data: svcs, error: sErr }, { data: cats, error: cErr }] =
        await Promise.all([
          supabase
            .from("services")
            .select(
              "id, category_id, name, description, price_minor, estimated_minutes, complexity_points, is_active",
            )
            .eq("workspace_id", wsId)
            .order("is_active", { ascending: false })
            .order("name", { ascending: true }),
          supabase
            .from("service_categories")
            .select("id, name, sort_order, is_active")
            .eq("workspace_id", wsId)
            .order("sort_order", { ascending: true })
            .order("name", { ascending: true }),
        ]);
      if (sErr) throw sErr;
      if (cErr) throw cErr;
      return { services: svcs, categories: cats };
    },
  });

  const historyQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "service-price-history", historySvc?.id),
    enabled: Boolean(supabase && wsId && historySvc),
    queryFn: async () => {
      if (!supabase || !historySvc) return [];
      const { data, error } = await supabase
        .from("service_price_history")
        .select("id, price_minor, changed_at")
        .eq("workspace_id", wsId)
        .eq("service_id", historySvc.id)
        .order("changed_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: workspaceQueryKey(wsId, "services"),
    });
  };

  const handleAddCategory = async () => {
    if (!supabase || !wsId || !newCategoryName.trim()) return;
    const { error } = await supabase.from("service_categories").insert({
      workspace_id: wsId,
      name: newCategoryName.trim(),
    });
    if (error) {
      toast.error(mapDatabaseErrorMessage(error));
      return;
    }
    toast.success("Categoría creada.");
    setNewCategoryName("");
    await refresh();
  };

  const handleUpdateCategory = async (
    id: string,
    patch: { name?: string; is_active?: boolean },
  ) => {
    if (!supabase) return;
    const { error } = await supabase
      .from("service_categories")
      .update(patch)
      .eq("workspace_id", wsId)
      .eq("id", id);
    if (error) {
      toast.error(mapDatabaseErrorMessage(error));
      return;
    }
    toast.success("Categoría actualizada.");
    setEditingCat(null);
    await refresh();
  };

  if (!canRead) {
    return (
      <Card>
        <EmptyState
          title="Acceso restringido"
          description="Tu rol no tiene permiso para consultar servicios."
        />
      </Card>
    );
  }

  if (servicesQuery.isLoading) {
    return <LoadingSkeleton rows={5} />;
  }

  if (servicesQuery.isError) {
    return (
      <ErrorState
        description="No pudimos cargar el catálogo de servicios."
        onRetry={() => {
          void servicesQuery.refetch();
        }}
      />
    );
  }

  const services = servicesQuery.data?.services ?? [];
  const categories = servicesQuery.data?.categories ?? [];
  const catNameMap = new Map(categories.map((c) => [c.id, c.name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">Servicios</h1>
          <p className="text-[14px] text-[var(--texto-3)]">
            Tarifas, duración estimada, puntos de complejidad e historial de
            precios.
          </p>
        </div>
        {canManage && (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              data-tour="services-categories"
              disabled={!isOnline}
              onClick={() => {
                setCatOpen(true);
              }}
            >
              Categorías
            </Button>
            <Button
              type="button"
              data-tour="services-new"
              disabled={!isOnline}
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
            >
              Nuevo servicio
            </Button>
          </div>
        )}
      </div>

      {services.length === 0 ? (
        <Card data-tour="services-list">
          <EmptyState
            title="Catálogo vacío"
            description="Cargá los servicios de lavado y estética para usarlos en la agenda."
            actionLabel={canManage ? "Nuevo servicio" : undefined}
            onAction={
              canManage
                ? () => {
                    setEditing(null);
                    setModalOpen(true);
                  }
                : undefined
            }
          />
        </Card>
      ) : (
        <Card className="overflow-x-auto" data-tour="services-list">
          <table className="w-full text-left border-collapse min-w-[660px]">
            <thead>
              <tr className="border-b border-[var(--borde)] text-[12px] uppercase tracking-wider text-[var(--texto-3)]">
                <th className="py-3 px-4 font-semibold">Servicio</th>
                <th className="py-3 px-4 font-semibold">Categoría</th>
                <th className="py-3 px-4 font-semibold text-right">Precio</th>
                <th className="py-3 px-4 font-semibold text-right">Duración</th>
                <th className="py-3 px-4 font-semibold text-right">
                  Complejidad
                </th>
                <th className="py-3 px-4 font-semibold">Estado</th>
                <th className="py-3 px-4 font-semibold text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--borde)] text-[14px]">
              {services.map((s) => (
                <tr key={s.id} className="hover:bg-black/[0.02]">
                  <td className="py-3 px-4">
                    <div className="font-medium">{s.name}</div>
                    {s.description && (
                      <div className="text-[12px] text-[var(--texto-3)]">
                        {s.description}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-[var(--texto-2)]">
                    {s.category_id
                      ? (catNameMap.get(s.category_id) ?? "—")
                      : "—"}
                  </td>
                  <td className="py-3 px-4 text-right num-tabular font-medium">
                    {formatMoneyFromMinor(s.price_minor)}
                  </td>
                  <td className="py-3 px-4 text-right num-tabular">
                    {s.estimated_minutes} min
                  </td>
                  <td className="py-3 px-4 text-right num-tabular">
                    {s.complexity_points} pts
                  </td>
                  <td className="py-3 px-4">
                    <Badge variant={s.is_active ? "success" : "neutral"}>
                      {s.is_active ? "Activo" : "Inactivo"}
                    </Badge>
                  </td>
                  <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      onClick={() => {
                        setHistorySvc(s);
                      }}
                    >
                      Historial
                    </Button>
                    {canManage && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={!isOnline}
                        onClick={() => {
                          setEditing(s);
                          setModalOpen(true);
                        }}
                      >
                        Editar
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {modalOpen && (
        <ServiceModal
          key={editing?.id ?? "new"}
          open={modalOpen}
          onOpenChange={setModalOpen}
          wsId={wsId}
          editing={editing}
          categories={categories.filter(
            (c) => c.is_active || c.id === editing?.category_id,
          )}
          onSaved={refresh}
        />
      )}

      <Dialog open={catOpen} onOpenChange={setCatOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Categorías de servicios</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-4 space-y-3 max-h-[60vh] overflow-y-auto">
            {categories.map((c) => (
              <div key={c.id} className="flex items-center gap-2 text-[14px]">
                {editingCat?.id === c.id ? (
                  <Input
                    aria-label={`Nuevo nombre de ${c.name}`}
                    className="flex-1"
                    value={editingCat.name}
                    onChange={(e) => {
                      setEditingCat({ id: c.id, name: e.target.value });
                    }}
                  />
                ) : (
                  <span className="flex-1">
                    {c.name}
                    {!c.is_active && (
                      <span className="text-[var(--texto-3)]"> (inactiva)</span>
                    )}
                  </span>
                )}
                {editingCat?.id === c.id ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={!isOnline || editingCat.name.trim().length < 2}
                    onClick={() => {
                      void handleUpdateCategory(c.id, {
                        name: editingCat.name.trim(),
                      });
                    }}
                  >
                    Guardar
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    onClick={() => {
                      setEditingCat({ id: c.id, name: c.name });
                    }}
                  >
                    Renombrar
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  disabled={!isOnline}
                  onClick={() => {
                    void handleUpdateCategory(c.id, {
                      is_active: !c.is_active,
                    });
                  }}
                >
                  {c.is_active ? "Desactivar" : "Activar"}
                </Button>
              </div>
            ))}
            <FormField label="Nombre" htmlFor="cat-name" required>
              <Input
                id="cat-name"
                placeholder="Ej. Tratamientos cerámicos"
                value={newCategoryName}
                onChange={(e) => {
                  setNewCategoryName(e.target.value);
                }}
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setCatOpen(false);
              }}
            >
              Cerrar
            </Button>
            <Button
              type="button"
              disabled={!isOnline || newCategoryName.trim().length < 2}
              onClick={() => {
                void handleAddCategory();
              }}
            >
              Crear categoría
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(historySvc)}
        onOpenChange={(open) => {
          if (!open) setHistorySvc(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Historial de precios · {historySvc?.name}</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-4 space-y-2 max-h-[60vh] overflow-y-auto">
            {historyQuery.isLoading ? (
              <LoadingSkeleton rows={3} />
            ) : (historyQuery.data ?? []).length === 0 ? (
              <p className="text-[13px] text-[var(--texto-3)]">
                Sin cambios de precio registrados.
              </p>
            ) : (
              (historyQuery.data ?? []).map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between rounded-[8px] border border-[var(--borde)] px-3 py-2 text-[13px]"
                >
                  <span className="text-[var(--texto-2)]">
                    {formatInZone(
                      h.changed_at,
                      "dd/MM/yyyy HH:mm",
                      activeWorkspace?.timezone ?? DEFAULT_TIME_ZONE,
                    )}
                  </span>
                  <span className="num-tabular font-semibold">
                    {formatMoneyFromMinor(h.price_minor)}
                  </span>
                </div>
              ))
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setHistorySvc(null);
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
