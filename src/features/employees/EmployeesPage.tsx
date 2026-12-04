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
import { normalizePhoneToE164 } from "@/shared/lib/phone";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import {
  DEFAULT_TIME_ZONE,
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

const employeeSchema = z.object({
  fullName: z.string().trim().min(2, "Ingresá el nombre completo."),
  phone: z.string().trim(),
  position: z.string().trim(),
  memberId: z.string(),
  isActive: z.boolean(),
});

type EmployeeFormValues = z.infer<typeof employeeSchema>;

interface EmployeeRow {
  id: string;
  member_id: string | null;
  full_name: string;
  phone_e164: string | null;
  position: string | null;
  is_active: boolean;
}

function EmployeeModal({
  open,
  onOpenChange,
  wsId,
  editing,
  members,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  wsId: string;
  editing: EmployeeRow | null;
  members: Array<{ id: string; full_name: string; role_name: string }>;
  onSaved: () => Promise<void>;
}) {
  const isOnline = useOnlineStatus();
  const supabase = getSupabaseClient();

  const form = useForm<EmployeeFormValues>({
    resolver: zodResolver(employeeSchema),
    defaultValues: {
      fullName: editing?.full_name ?? "",
      phone: editing?.phone_e164 ?? "",
      position: editing?.position ?? "",
      memberId: editing?.member_id ?? "",
      isActive: editing?.is_active ?? true,
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    if (!supabase || !wsId) return;

    let phoneE164: string | null = null;
    if (values.phone.trim() !== "") {
      const p = normalizePhoneToE164(values.phone, "AR");
      if (!p.valid || !p.e164) {
        form.setError("phone", { message: p.error ?? "Teléfono inválido." });
        return;
      }
      phoneE164 = p.e164;
    }

    if (editing) {
      const { error } = await supabase
        .from("employees")
        .update({
          full_name: values.fullName.trim(),
          phone_e164: phoneE164,
          position: values.position.trim() || null,
          member_id: values.memberId || null,
          is_active: values.isActive,
        })
        .eq("id", editing.id)
        .eq("workspace_id", wsId);
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Empleado actualizado.");
    } else {
      const { error } = await supabase.from("employees").insert({
        workspace_id: wsId,
        full_name: values.fullName.trim(),
        phone_e164: phoneE164,
        position: values.position.trim() || null,
        member_id: values.memberId || null,
        is_active: values.isActive,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Empleado agregado.");
    }

    await onSaved();
    onOpenChange(false);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {editing ? "Editar empleado" : "Nuevo empleado"}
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
            htmlFor="emp-name"
            error={form.formState.errors.fullName?.message}
            required
          >
            <Input
              id="emp-name"
              placeholder="Tomás Operador"
              {...form.register("fullName")}
            />
          </FormField>

          <FormField
            label="Puesto / especialidad"
            htmlFor="emp-pos"
            error={form.formState.errors.position?.message}
          >
            <Input
              id="emp-pos"
              placeholder="Lavador senior / Detailing"
              {...form.register("position")}
            />
          </FormField>

          <FormField
            label="Teléfono"
            htmlFor="emp-phone"
            error={form.formState.errors.phone?.message}
          >
            <Input
              id="emp-phone"
              placeholder="11 4455 6677"
              {...form.register("phone")}
            />
          </FormField>

          {members.length > 0 && (
            <FormField
              label="Vincular con cuenta del espacio (opcional)"
              htmlFor="emp-member"
              hint="Permite que el Operador vea sus trabajos asignados sin exponer PII."
            >
              <select
                id="emp-member"
                className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
                {...form.register("memberId")}
              >
                <option value="">Sin cuenta vinculada</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name} ({m.role_name})
                  </option>
                ))}
              </select>
            </FormField>
          )}

          <label className="flex items-center gap-2 text-[14px] cursor-pointer">
            <input type="checkbox" {...form.register("isActive")} />
            <span>Empleado activo</span>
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
              {editing ? "Guardar" : "Crear"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EmployeesPage() {
  const { activeWorkspace } = useWorkspace();
  const canRead = usePermission("employees.read");
  const canManage = usePermission("employees.manage");
  const canReadProductivity = usePermission("productivity.read");
  const canReadMembers = usePermission("members.read");
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const wsId = activeWorkspace?.workspace_id ?? "";
  const timeZone = activeWorkspace?.timezone ?? DEFAULT_TIME_ZONE;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeRow | null>(null);
  // null = mes en curso en la zona del lavadero
  const [pickedFrom, setFromDate] = useState<string | null>(null);
  const [pickedTo, setToDate] = useState<string | null>(null);
  const today = todayInZone(timeZone);
  const fromDate = pickedFrom ?? `${today.slice(0, 8)}01`;
  const toDate = pickedTo ?? today;

  const empQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "employees", { fromDate, toDate }),
    enabled: Boolean(supabase && wsId && canRead),
    queryFn: async () => {
      if (!supabase) return null;
      const [{ data: emps, error: eErr }, prodRes, memRes] = await Promise.all([
        supabase
          .from("employees")
          .select("id, member_id, full_name, phone_e164, position, is_active")
          .eq("workspace_id", wsId)
          .order("is_active", { ascending: false })
          .order("full_name", { ascending: true }),
        canReadProductivity
          ? supabase.rpc("productivity_by_employee", {
              p_workspace_id: wsId,
              p_from: zonedToIso(fromDate, "00:00", timeZone),
              p_to: periodRange(toDate, "day", timeZone).endIso,
            })
          : Promise.resolve({ data: [], error: null }),
        canReadMembers
          ? supabase.rpc("list_workspace_members", { p_workspace_id: wsId })
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (eErr) throw eErr;
      if (prodRes.error) throw prodRes.error;
      return {
        employees: emps,
        productivity: prodRes.data,
        members: (memRes.data ?? [])
          .filter((m) => m.status === "active")
          .map((m) => ({
            id: m.member_id,
            full_name: m.full_name,
            role_name: m.role_name,
          })),
      };
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: workspaceQueryKey(wsId, "employees"),
    });
  };

  if (!canRead) {
    return (
      <Card>
        <EmptyState
          title="Acceso restringido"
          description="Tu rol no tiene permiso para ver al personal operativo."
        />
      </Card>
    );
  }

  if (empQuery.isLoading) {
    return <LoadingSkeleton rows={5} />;
  }

  if (empQuery.isError) {
    return (
      <ErrorState
        description="No pudimos cargar el personal operativo."
        onRetry={() => {
          void empQuery.refetch();
        }}
      />
    );
  }

  const employees = empQuery.data?.employees ?? [];
  const productivity = empQuery.data?.productivity ?? [];
  const members = empQuery.data?.members ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">
            Personal operativo
          </h1>
          <p className="text-[14px] text-[var(--texto-3)]">
            Operadores, vinculación con usuarios y productividad ponderada por
            complejidad.
          </p>
        </div>
        {canManage && (
          <Button
            type="button"
            data-tour="employees-new"
            disabled={!isOnline}
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            Nuevo empleado
          </Button>
        )}
      </div>

      {employees.length === 0 ? (
        <Card>
          <EmptyState
            title="Sin personal cargado"
            description="Agregá al equipo de lavado para asignar trabajos y medir desempeño."
            actionLabel={canManage ? "Nuevo empleado" : undefined}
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
        <Card className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[600px]">
            <thead>
              <tr className="border-b border-[var(--borde)] text-[12px] uppercase tracking-wider text-[var(--texto-3)]">
                <th className="py-3 px-4 font-semibold">Nombre</th>
                <th className="py-3 px-4 font-semibold">Puesto</th>
                <th className="py-3 px-4 font-semibold">Teléfono</th>
                <th className="py-3 px-4 font-semibold">Cuenta vinculada</th>
                <th className="py-3 px-4 font-semibold">Estado</th>
                {canManage && (
                  <th className="py-3 px-4 font-semibold text-right">
                    Acciones
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--borde)] text-[14px]">
              {employees.map((e) => (
                <tr key={e.id} className="hover:bg-black/[0.02]">
                  <td className="py-3 px-4 font-medium">{e.full_name}</td>
                  <td className="py-3 px-4 text-[var(--texto-2)]">
                    {e.position ?? "—"}
                  </td>
                  <td className="py-3 px-4 text-[var(--texto-2)]">
                    {e.phone_e164 ?? "—"}
                  </td>
                  <td className="py-3 px-4">
                    <Badge variant={e.member_id ? "info" : "neutral"}>
                      {e.member_id ? "Vinculada" : "Sin usuario"}
                    </Badge>
                  </td>
                  <td className="py-3 px-4">
                    <Badge variant={e.is_active ? "success" : "neutral"}>
                      {e.is_active ? "Activo" : "Inactivo"}
                    </Badge>
                  </td>
                  {canManage && (
                    <td className="py-3 px-4 text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={!isOnline}
                        onClick={() => {
                          setEditing(e);
                          setModalOpen(true);
                        }}
                      >
                        Editar
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {canReadProductivity && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-semibold">
                Productividad ponderada por complejidad
              </h2>
              <p className="text-[13px] text-[var(--texto-3)]">
                Los puntos de complejidad de trabajos compartidos se dividen
                equitativamente entre operarios asignados.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  if (e.target.value) setFromDate(e.target.value);
                }}
                className="w-auto"
              />
              <Input
                type="date"
                value={toDate}
                onChange={(e) => {
                  if (e.target.value) setToDate(e.target.value);
                }}
                className="w-auto"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[540px]">
              <thead>
                <tr className="border-b border-[var(--borde)] text-[12px] uppercase tracking-wider text-[var(--texto-3)]">
                  <th className="py-2.5 px-3 font-semibold">Operario</th>
                  <th className="py-2.5 px-3 font-semibold text-right">
                    Vehículos
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right">
                    Servicios
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right">
                    Minutos est.
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right">
                    Puntos ponderados
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--borde)] text-[14px]">
                {productivity.map((p) => (
                  <tr key={p.employee_id}>
                    <td className="py-2.5 px-3 font-medium">
                      {p.employee_name}
                    </td>
                    <td className="py-2.5 px-3 text-right num-tabular">
                      {p.vehicles_count}
                    </td>
                    <td className="py-2.5 px-3 text-right num-tabular">
                      {p.services_count}
                    </td>
                    <td className="py-2.5 px-3 text-right num-tabular">
                      {p.estimated_minutes_total} min
                    </td>
                    <td className="py-2.5 px-3 text-right num-tabular font-semibold">
                      {p.weighted_complexity_points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {modalOpen && (
        <EmployeeModal
          key={editing?.id ?? "new"}
          open={modalOpen}
          onOpenChange={setModalOpen}
          wsId={wsId}
          editing={editing}
          members={members}
          onSaved={refresh}
        />
      )}
    </div>
  );
}
