"use client";

import React, { useMemo, useState } from "react";
import { BoxikIcon } from "@/components/brand/BoxikIcons";
import { Button, Card, EmptyState, StatusChip } from "@/components/ui/Primitives";
import { useBoxik } from "@/lib/store";
import { formatARS } from "@/lib/utils";
import type { AppointmentStatus } from "@/types/boxik";

export default function TrabajosPage() {
  const {
    state,
    todayISO: today,
    changeAppointmentStatus,
    updateAppointment,
    openChargeModal,
    openWhatsappModal,
    openNewAppointment,
  } = useBoxik();

  const [filter, setFilter] = useState<"activos" | "listos" | "todos">("activos");

  const washers = useMemo(
    () => state.team.filter((m) => m.active && (m.role === "washer" || m.role === "manager")),
    [state.team]
  );

  const todayJobs = useMemo(() => {
    return state.appointments
      .filter((a) => a.scheduledDate === today && a.status !== "cancelado")
      .filter((a) => {
        if (filter === "activos") {
          return ["pendiente", "confirmado", "recibido", "en_proceso"].includes(a.status);
        }
        if (filter === "listos") {
          return a.status === "listo" || a.status === "entregado";
        }
        return true;
      })
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [state.appointments, today, filter]);

  const teamStatsToday = useMemo(() => {
    return washers.map((member) => {
      const assigned = state.appointments.filter(
        (a) =>
          a.scheduledDate === today &&
          a.status !== "cancelado" &&
          a.washedById === member.id
      );
      const activeJob = assigned.find((a) => a.status === "en_proceso");
      const activeVehicle = activeJob
        ? state.vehicles.find((v) => v.id === activeJob.vehicleId)
        : undefined;
      return {
        member,
        count: assigned.length,
        activeVehiclePlate: activeVehicle?.plate,
      };
    });
  }, [washers, state.appointments, state.vehicles, today]);

  const maxHandled = Math.max(...teamStatsToday.map((t) => t.count), 1);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">Trabajos</h1>
          <p className="text-[13px]" style={{ color: "var(--texto-3)" }}>
            Seguimiento en vivo de cada vehículo: quién recibió, quién lava y quién entrega.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="inline-flex rounded-[8px] border p-0.5"
            style={{ borderColor: "var(--borde)", backgroundColor: "var(--superficie)" }}
          >
            {[
              { id: "activos", label: "En pista" },
              { id: "listos", label: "Listos" },
              { id: "todos", label: "Todos" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id as typeof filter)}
                className="h-8 px-3 rounded-[6px] text-[13px] font-medium cursor-pointer"
                style={{
                  backgroundColor: filter === tab.id ? "var(--accion)" : "transparent",
                  color: filter === tab.id ? "var(--accion-texto)" : "var(--texto-2)",
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="hidden md:block">
            <Button onClick={() => openNewAppointment()}>
              <BoxikIcon name="mas" size={16} />
              Nuevo turno
            </Button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {/* Lista de trabajos */}
        <div className="lg:col-span-2 space-y-3">
          {todayJobs.length === 0 ? (
            <Card className="p-6">
              <EmptyState
                title="No hay trabajos en esta vista"
                description="Cuando ingresen vehículos o cambies el filtro vas a ver el detalle operativo acá."
                actionLabel="Nuevo turno"
                onAction={() => openNewAppointment()}
              />
            </Card>
          ) : (
            todayJobs.map((job) => {
              const customer = state.customers.find((c) => c.id === job.customerId);
              const vehicle = state.vehicles.find((v) => v.id === job.vehicleId);
              const box = state.boxes.find((b) => b.id === job.boxId);
              const receivedBy = state.team.find((t) => t.id === job.receivedById);
              const washedBy = state.team.find((t) => t.id === job.washedById);
              const deliveredBy = state.team.find((t) => t.id === job.deliveredById);

              const nextAction: { label: string; next: AppointmentStatus } | null =
                job.status === "pendiente" || job.status === "confirmado"
                  ? { label: "Recibir vehículo", next: "recibido" }
                  : job.status === "recibido"
                  ? { label: "Ingresar al box", next: "en_proceso" }
                  : job.status === "en_proceso"
                  ? { label: "Marcar como listo", next: "listo" }
                  : job.status === "listo"
                  ? { label: "Entregar", next: "entregado" }
                  : null;

              return (
                <Card key={job.id} className="p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <span className="patente text-[18px] font-semibold">
                          {vehicle?.plate || "SIN PATENTE"}
                        </span>
                        <span className="text-[12px] font-mono-data px-2 py-0.5 rounded bg-black/[0.04]">
                          {box?.name || "Sin box"} · {job.startTime}
                        </span>
                      </div>
                      <div className="text-[13px] mt-0.5" style={{ color: "var(--texto-3)" }}>
                        {vehicle?.brandModel} ({vehicle?.color}) · {customer?.name}
                      </div>
                    </div>
                    <StatusChip status={job.status} />
                  </div>

                  {/* Servicio y progreso */}
                  <div className="flex items-center justify-between text-[14px]">
                    <span className="font-medium">{job.serviceSummary}</span>
                    <span className="font-semibold num-tabular">{formatARS(job.totalPrice)}</span>
                  </div>

                  {/* Barra de recorrido */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]" style={{ color: "var(--texto-3)" }}>
                      <span>Recibido</span>
                      <span>En proceso</span>
                      <span>Listo</span>
                      <span>Entregado</span>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "var(--borde)" }}>
                      <div
                        className="h-full rounded-full transition-all duration-260"
                        style={{
                          backgroundColor:
                            job.status === "listo" || job.status === "entregado"
                              ? "#15803D"
                              : "#FF5A1F",
                          width:
                            job.status === "entregado"
                              ? "100%"
                              : job.status === "listo"
                              ? "78%"
                              : job.status === "en_proceso"
                              ? "52%"
                              : job.status === "recibido"
                              ? "26%"
                              : "10%",
                        }}
                      />
                    </div>
                  </div>

                  {/* Responsables */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[12px]">
                    <div className="p-2.5 rounded-[8px] border" style={{ borderColor: "var(--borde)" }}>
                      <div style={{ color: "var(--texto-3)" }}>Recibió</div>
                      <select
                        value={job.receivedById || ""}
                        onChange={(e) =>
                          updateAppointment(job.id, { receivedById: e.target.value || undefined })
                        }
                        className="mt-0.5 w-full bg-transparent font-medium cursor-pointer focus:outline-none"
                      >
                        <option value="">Sin asignar</option>
                        {state.team.filter((t) => t.active).map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="p-2.5 rounded-[8px] border" style={{ borderColor: "var(--borde)" }}>
                      <div style={{ color: "var(--texto-3)" }}>Lavando</div>
                      <select
                        value={job.washedById || ""}
                        onChange={(e) =>
                          updateAppointment(job.id, { washedById: e.target.value || undefined })
                        }
                        className="mt-0.5 w-full bg-transparent font-medium cursor-pointer focus:outline-none"
                      >
                        <option value="">Sin asignar</option>
                        {washers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="p-2.5 rounded-[8px] border" style={{ borderColor: "var(--borde)" }}>
                      <div style={{ color: "var(--texto-3)" }}>Entrega</div>
                      <select
                        value={job.deliveredById || ""}
                        onChange={(e) =>
                          updateAppointment(job.id, { deliveredById: e.target.value || undefined })
                        }
                        className="mt-0.5 w-full bg-transparent font-medium cursor-pointer focus:outline-none"
                      >
                        <option value="">{deliveredBy ? deliveredBy.name : "Pendiente"}</option>
                        {state.team.filter((t) => t.active).map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {(job.observations || vehicle?.observations) && (
                    <div
                      className="px-3 py-2 rounded-[8px] text-[12px]"
                      style={{ backgroundColor: "var(--pendiente-fondo)", color: "var(--pendiente)" }}
                    >
                      <strong>Nota del vehículo:</strong> {job.observations || vehicle?.observations}
                    </div>
                  )}

                  {/* Acciones */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {nextAction && (
                      <Button
                        size="sm"
                        onClick={() => changeAppointmentStatus(job.id, nextAction.next)}
                      >
                        <BoxikIcon name="listo" size={15} />
                        {nextAction.label}
                      </Button>
                    )}
                    {!job.paid && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => openChargeModal(job.id)}
                      >
                        <BoxikIcon name="caja" size={15} />
                        Cobrar
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => openWhatsappModal({ appointmentId: job.id })}
                    >
                      <BoxikIcon name="mensaje" size={15} />
                      Avisar por WhatsApp
                    </Button>
                    {receivedBy && washedBy && (
                      <span className="ml-auto text-[11px]" style={{ color: "var(--texto-3)" }}>
                        {job.paid ? "Cobrado" : "Cobro pendiente"}
                      </span>
                    )}
                  </div>
                </Card>
              );
            })
          )}
        </div>

        {/* Equipo de hoy */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] uppercase font-semibold tracking-wider" style={{ color: "var(--texto-3)" }}>
                Asignación de trabajos
              </div>
              <h2 className="text-[15px] font-semibold">Equipo de hoy</h2>
            </div>
            <span className="text-[12px]" style={{ color: "var(--texto-3)" }}>
              Autos
            </span>
          </div>

          <div className="space-y-3.5">
            {teamStatsToday.map(({ member, count, activeVehiclePlate }) => (
              <div key={member.id} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[11px] font-semibold shrink-0"
                      style={{ backgroundColor: "var(--superficie-sutil)", border: "1px solid var(--borde)" }}
                    >
                      {member.initials}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold truncate">{member.name}</div>
                      <div className="text-[11px] truncate" style={{ color: "var(--texto-3)" }}>
                        {activeVehiclePlate ? (
                          <>
                            Lavando <span className="patente">{activeVehiclePlate}</span>
                          </>
                        ) : (
                          "Disponible"
                        )}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono-data text-[13px] font-semibold num-tabular">
                    {count}
                  </span>
                </div>
                <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "var(--borde)" }}>
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(8, Math.round((count / maxHandled) * 100))}%`,
                      backgroundColor: activeVehiclePlate ? "#FF5A1F" : "var(--acero)",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
