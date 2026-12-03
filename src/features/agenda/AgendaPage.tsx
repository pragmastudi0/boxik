import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { AppointmentItem } from "@/features/agenda/agenda-model";
import { AppointmentDetailModal } from "@/features/agenda/AppointmentDetailModal";
import { CreateAppointmentModal } from "@/features/agenda/CreateAppointmentModal";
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
import { chunk, fetchAllPages } from "@/shared/lib/fetch-all";
import { formatMoneyFromMinor } from "@/shared/lib/money";
import { formatPlateForDisplay, type PlateFormat } from "@/shared/lib/plate";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import {
  DEFAULT_TIME_ZONE,
  formatInZone,
  periodRange,
  shiftPeriod,
  todayInZone,
  type PeriodMode,
} from "@/shared/lib/workspace-time";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";

export function AgendaPage() {
  const { activeWorkspace } = useWorkspace();
  const canRead = usePermission("agenda.read");
  const canCreate = usePermission("appointments.create");
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const wsId = activeWorkspace?.workspace_id ?? "";
  const timeZone = activeWorkspace?.timezone ?? DEFAULT_TIME_ZONE;

  const [viewMode, setViewMode] = useState<PeriodMode>("day");
  const [pickedDate, setRefDateStr] = useState<string | null>(null);
  const refDateStr = pickedDate ?? todayInZone(timeZone);
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { startIso, endIso } = periodRange(refDateStr, viewMode, timeZone);

  const agendaQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "agenda", {
      viewMode,
      refDateStr,
      timeZone,
    }),
    enabled: Boolean(supabase && wsId && canRead),
    queryFn: async () => {
      if (!supabase) return null;
      const [
        appts,
        { data: boxes, error: bErr },
        { data: emps, error: eErr },
        { data: pms, error: pErr },
      ] = await Promise.all([
        // Incluye clientes y vehículos archivados: el turno histórico se sigue viendo
        fetchAllPages((from, to) =>
          supabase
            .from("appointments")
            .select(
              "id, customer_id, vehicle_id, box_id, status, is_walk_in, is_off_hours, off_hours_reason, scheduled_start, scheduled_end, total_minor, version, notes, customers(full_name, phone_e164), vehicles(brand, model, plate_normalized, plate_format)",
            )
            .eq("workspace_id", wsId)
            .gte("scheduled_start", startIso)
            .lt("scheduled_start", endIso)
            .order("scheduled_start", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
        ),
        supabase
          .from("boxes")
          .select("id, name, sort_order, is_active")
          .eq("workspace_id", wsId)
          .order("sort_order", { ascending: true }),
        supabase
          .from("employees")
          .select("id, full_name, is_active")
          .eq("workspace_id", wsId)
          .order("full_name", { ascending: true }),
        supabase
          .from("payment_methods")
          .select("id, name")
          .eq("workspace_id", wsId)
          .eq("is_active", true)
          .order("sort_order", { ascending: true }),
      ]);
      if (bErr) throw bErr;
      if (eErr) throw eErr;
      if (pErr) throw pErr;

      // Saldos solo de los turnos visibles (evita el tope de filas de la API)
      const balancePages = await Promise.all(
        chunk(appts.map((a) => a.id)).map(async (ids) => {
          const { data, error } = await supabase
            .from("appointment_balances")
            .select("appointment_id, balance_due_minor, net_paid_minor")
            .eq("workspace_id", wsId)
            .in("appointment_id", ids);
          if (error) throw error;
          return data;
        }),
      );
      const balMap = new Map(
        balancePages.flat().map((b) => [b.appointment_id, b]),
      );
      const boxMap = new Map(boxes.map((b) => [b.id, b.name]));

      const items: AppointmentItem[] = appts.map(
        ({ customers, vehicles, ...a }) => {
          // Un rol personalizado puede ver la agenda sin ver clientes ni vehículos
          const cust = customers as typeof customers | null;
          const v = vehicles as typeof vehicles | null;
          const bal = balMap.get(a.id);
          return {
            ...a,
            status: a.status as OperationalStatus,
            customer_name: cust?.full_name ?? "Cliente",
            customer_phone: cust?.phone_e164 ?? null,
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
        },
      );

      return {
        items,
        boxes: boxes.filter((b) => b.is_active),
        employees: emps,
        paymentMethods: pms,
      };
    },
  });

  // Catálogos del formulario de alta y edición
  const catalogQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "agenda", "catalog"),
    enabled: Boolean(supabase && wsId && canRead),
    queryFn: async () => {
      if (!supabase) return null;
      const [customers, vehicles, { data: services, error: sErr }] =
        await Promise.all([
          fetchAllPages((from, to) =>
            supabase
              .from("customers")
              .select("id, full_name")
              .eq("workspace_id", wsId)
              .is("archived_at", null)
              .is("anonymized_at", null)
              .order("full_name", { ascending: true })
              .order("id", { ascending: true })
              .range(from, to),
          ),
          fetchAllPages((from, to) =>
            supabase
              .from("vehicles")
              .select(
                "id, customer_id, plate_normalized, plate_format, brand, model",
              )
              .eq("workspace_id", wsId)
              .is("archived_at", null)
              .order("id", { ascending: true })
              .range(from, to),
          ),
          supabase
            .from("services")
            .select("id, name, price_minor, estimated_minutes")
            .eq("workspace_id", wsId)
            .eq("is_active", true)
            .order("name", { ascending: true }),
        ]);
      if (sErr) throw sErr;
      return { customers, vehicles, services };
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: workspaceQueryKey(wsId),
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

  if (agendaQuery.isLoading || catalogQuery.isLoading) {
    return <LoadingSkeleton rows={6} />;
  }

  if (agendaQuery.isError || catalogQuery.isError) {
    return (
      <ErrorState
        description="No pudimos cargar la agenda del lavadero."
        onRetry={() => {
          void agendaQuery.refetch();
          void catalogQuery.refetch();
        }}
      />
    );
  }

  const data = agendaQuery.data;
  const items = data?.items ?? [];
  const boxes = data?.boxes ?? [];
  const catalog = catalogQuery.data;
  const selectedItem = items.find((i) => i.id === selectedId) ?? null;
  const activeBoxIds = new Set(boxes.map((b) => b.id));
  const unboxedItems = items.filter(
    (i) => !i.box_id || !activeBoxIds.has(i.box_id),
  );
  const dayColumns = [
    ...boxes.map((box) => ({
      id: box.id,
      name: box.name,
      items: items.filter((i) => i.box_id === box.id),
    })),
    ...(unboxedItems.length > 0
      ? [
          {
            id: "unboxed",
            name: "Sin box activo asignado",
            items: unboxedItems,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">Agenda</h1>
          <p className="text-[14px] text-[var(--texto-3)]">
            {viewMode === "day"
              ? formatInZone(startIso, "EEEE d 'de' MMMM yyyy", timeZone)
              : viewMode === "week"
                ? `Semana del ${formatInZone(startIso, "d 'de' MMMM yyyy", timeZone)}`
                : formatInZone(startIso, "MMMM yyyy", timeZone)}
          </p>
        </div>
        {canCreate && (
          <Button
            type="button"
            data-tour="agenda-new"
            disabled={!isOnline}
            onClick={() => {
              setCreateOpen(true);
            }}
          >
            Nuevo turno / recepción
          </Button>
        )}
      </div>

      <Card
        className="p-4 flex flex-wrap items-center justify-between gap-3"
        data-tour="agenda-views"
      >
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
          <Button
            type="button"
            size="sm"
            variant="secondary"
            aria-label="Período anterior"
            onClick={() => {
              setRefDateStr(shiftPeriod(refDateStr, viewMode, -1));
            }}
          >
            ‹
          </Button>
          <Input
            type="date"
            aria-label="Fecha de la agenda"
            value={refDateStr}
            onChange={(e) => {
              if (e.target.value) setRefDateStr(e.target.value);
            }}
            className="w-auto"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            aria-label="Período siguiente"
            onClick={() => {
              setRefDateStr(shiftPeriod(refDateStr, viewMode, 1));
            }}
          >
            ›
          </Button>
          <Button
            type="button"
            size="sm"
            variant="tertiary"
            onClick={() => {
              setRefDateStr(todayInZone(timeZone));
            }}
          >
            Hoy
          </Button>
        </div>
      </Card>

      <div data-tour="agenda-board">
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
            {dayColumns.map((box) => {
              const boxItems = box.items;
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
                            setSelectedId(item.id);
                          }}
                          className="w-full text-left rounded-[10px] border border-[var(--borde)] p-3 hover:bg-black/[0.02] transition-colors cursor-pointer space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-semibold num-tabular">
                              {formatInZone(
                                item.scheduled_start,
                                "HH:mm",
                                timeZone,
                              )}{" "}
                              –{" "}
                              {formatInZone(
                                item.scheduled_end,
                                "HH:mm",
                                timeZone,
                              )}
                            </span>
                            <span className="flex flex-wrap justify-end gap-1.5">
                              {item.is_off_hours && (
                                <Badge variant="warning">
                                  Fuera de horario
                                </Badge>
                              )}
                              <StatusChip status={item.status} />
                            </span>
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
                              {item.is_walk_in
                                ? "Sin turno previo"
                                : "Turno reservado"}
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
                  <th className="py-3 px-4 font-semibold">
                    Cliente y vehículo
                  </th>
                  <th className="py-3 px-4 font-semibold">Box</th>
                  <th className="py-3 px-4 font-semibold">Estado</th>
                  <th className="py-3 px-4 font-semibold text-right">
                    Importe
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--borde)] text-[14px]">
                {items.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => {
                      setSelectedId(item.id);
                    }}
                    className="hover:bg-black/[0.02] cursor-pointer"
                  >
                    <td className="py-3 px-4 num-tabular">
                      {formatInZone(
                        item.scheduled_start,
                        "dd/MM HH:mm",
                        timeZone,
                      )}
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
                      <span className="flex flex-wrap gap-1.5">
                        {item.is_off_hours && (
                          <Badge variant="warning">Fuera de horario</Badge>
                        )}
                        <StatusChip status={item.status} />
                      </span>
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
      </div>

      {createOpen && data && catalog && (
        <CreateAppointmentModal
          open={createOpen}
          onOpenChange={setCreateOpen}
          wsId={wsId}
          timeZone={timeZone}
          defaultDateStr={refDateStr}
          customers={catalog.customers}
          vehicles={catalog.vehicles}
          boxes={data.boxes}
          services={catalog.services}
          onCreated={refresh}
        />
      )}

      {selectedItem && data && (
        <AppointmentDetailModal
          key={selectedItem.id}
          item={selectedItem}
          wsId={wsId}
          workspaceName={activeWorkspace?.name ?? "Boxik"}
          timeZone={timeZone}
          onClose={() => {
            setSelectedId(null);
          }}
          onChanged={refresh}
          boxes={data.boxes}
          services={catalog?.services ?? []}
          employees={data.employees}
          paymentMethods={data.paymentMethods}
        />
      )}
    </div>
  );
}
