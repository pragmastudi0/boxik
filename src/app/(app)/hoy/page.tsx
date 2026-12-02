"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { BoxikIcon } from "@/components/brand/BoxikIcons";
import { Button, Card, EmptyState, StatusChip } from "@/components/ui/Primitives";
import { useBoxik } from "@/lib/store";
import {
  addDaysISO,
  formatARS,
  formatDateLongES,
  getCustomerMetrics,
} from "@/lib/utils";

export default function HoyPage() {
  const {
    user,
    state,
    todayISO: today,
    openNewAppointment,
    openWhatsappModal,
    openChargeModal,
    changeAppointmentStatus,
  } = useBoxik();

  const [hoveredDay, setHoveredDay] = useState<string | null>(null);

  const todayApps = useMemo(
    () =>
      state.appointments
        .filter((a) => a.scheduledDate === today && a.status !== "cancelado")
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [state.appointments, today]
  );

  const inBoxApps = useMemo(
    () => todayApps.filter((a) => a.status === "en_proceso" || a.status === "recibido"),
    [todayApps]
  );

  const occupiedBoxNames = useMemo(() => {
    const names = inBoxApps
      .map((a) => state.boxes.find((b) => b.id === a.boxId)?.name)
      .filter(Boolean);
    return names.length > 0 ? `${names.join(", ")} ocupados` : "Todos los boxes libres";
  }, [inBoxApps, state.boxes]);

  const todayIncome = useMemo(() => {
    return state.movements
      .filter(
        (m) =>
          m.movementType === "ingreso" &&
          m.createdAt.startsWith(today)
      )
      .reduce((acc, m) => acc + m.amount, 0);
  }, [state.movements, today]);

  const paidTodayCount = useMemo(
    () => todayApps.filter((a) => a.paid).length,
    [todayApps]
  );

  const toRecoverCustomers = useMemo(() => {
    return state.customers
      .map((c) => ({
        customer: c,
        metrics: getCustomerMetrics(
          c,
          state.appointments,
          state.vehicles,
          state.workspace,
          today
        ),
      }))
      .filter(
        (item) =>
          item.metrics.segment === "por_recuperar" ||
          item.metrics.segment === "inactivo"
      )
      .sort((a, b) => b.metrics.daysSinceLastVisit - a.metrics.daysSinceLastVisit);
  }, [state.customers, state.appointments, state.vehicles, state.workspace, today]);

  const activeQueue = useMemo(() => {
    const priority = {
      en_proceso: 0,
      recibido: 1,
      confirmado: 2,
      pendiente: 3,
      listo: 4,
      entregado: 5,
      cancelado: 6,
    };
    return [...todayApps]
      .filter((a) => a.status !== "entregado")
      .sort((a, b) => {
        const diff = priority[a.status] - priority[b.status];
        return diff !== 0 ? diff : a.startTime.localeCompare(b.startTime);
      })
      .slice(0, 7);
  }, [todayApps]);

  // Datos últimos 7 días (sin tortas ni 3D)
  const last7Days = useMemo(() => {
    const days = [];
    for (let offset = -6; offset <= 0; offset++) {
      const iso = addDaysISO(today, offset);
      const [y, m, d] = iso.split("-").map(Number);
      const dt = new Date(y, m - 1, d);
      const label =
        offset === 0
          ? "Hoy"
          : dt
              .toLocaleDateString("es-AR", { weekday: "short" })
              .replace(".", "")
              .replace(/^./, (c) => c.toUpperCase());

      const sumApps = state.appointments
        .filter((a) => a.scheduledDate === iso && a.status !== "cancelado")
        .reduce((acc, a) => acc + a.totalPrice, 0);

      const value = offset === 0 ? Math.max(todayIncome, sumApps) : sumApps;
      days.push({ iso, label, value, isToday: offset === 0 });
    }
    const maxVal = Math.max(...days.map((d) => d.value), 1);
    const peakIso = days.reduce((best, cur) => (cur.value > best.value ? cur : best), days[0]).iso;
    return { days, maxVal, peakIso };
  }, [state.appointments, today, todayIncome]);

  const firstName = user?.name.split(" ")[0] || "Mariana";

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">
            Buen día, {firstName}
          </h1>
          <p className="text-[13px] capitalize" style={{ color: "var(--texto-3)" }}>
            Hoy, {formatDateLongES(today)}
          </p>
        </div>
        <div className="hidden md:block">
          <Button onClick={() => openNewAppointment()}>
            <BoxikIcon name="mas" size={16} />
            Nuevo turno
          </Button>
        </div>
      </div>

      {/* 4 Indicadores clave */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <Card className="p-4 md:p-5">
          <div className="text-[12px] font-medium" style={{ color: "var(--texto-3)" }}>
            Turnos de hoy
          </div>
          <div className="font-display text-[28px] md:text-[30px] leading-[36px] num-tabular mt-1.5 mb-0.5">
            {todayApps.length}
          </div>
          <div className="text-[12px] md:text-[13px]" style={{ color: "var(--texto-2)" }}>
            {todayApps.filter((a) => a.status === "pendiente").length} sin confirmar
          </div>
        </Card>

        <Card className="p-4 md:p-5">
          <div className="text-[12px] font-medium" style={{ color: "var(--texto-3)" }}>
            En el box
          </div>
          <div className="font-display text-[28px] md:text-[30px] leading-[36px] num-tabular mt-1.5 mb-0.5">
            {inBoxApps.length}
          </div>
          <div className="text-[12px] md:text-[13px] truncate" style={{ color: "var(--texto-2)" }}>
            {occupiedBoxNames}
          </div>
        </Card>

        <Card className="p-4 md:p-5">
          <div className="text-[12px] font-medium" style={{ color: "var(--texto-3)" }}>
            Ingresos del día
          </div>
          <div className="font-display text-[24px] md:text-[30px] leading-[36px] num-tabular mt-1.5 mb-0.5">
            {formatARS(todayIncome)}
          </div>
          <div className="text-[12px] md:text-[13px]" style={{ color: "var(--texto-2)" }}>
            {paidTodayCount} servicios cobrados
          </div>
        </Card>

        <Card className="p-4 md:p-5">
          <div className="text-[12px] font-medium" style={{ color: "var(--texto-3)" }}>
            Clientes por recuperar
          </div>
          <div className="font-display text-[28px] md:text-[30px] leading-[36px] num-tabular mt-1.5 mb-0.5">
            {toRecoverCustomers.length}
          </div>
          <div className="text-[12px] md:text-[13px]" style={{ color: "var(--texto-2)" }}>
            Más de {state.workspace.loyaltyRecoverDays} días sin venir
          </div>
        </Card>
      </div>

      {/* Cuerpo 2/3 + 1/3 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {/* En curso y próximos */}
        <Card className="lg:col-span-2 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4">
            <h2 className="text-[15px] font-semibold">En curso y próximos</h2>
            <Link
              href="/agenda"
              className="text-[13px] font-medium hover:underline"
              style={{ color: "var(--acero)" }}
            >
              Ver agenda
            </Link>
          </div>

          {activeQueue.length === 0 ? (
            <EmptyState
              title="No hay turnos pendientes para hoy"
              description="Agendá un nuevo turno para organizar los boxes del día."
              actionLabel="Nuevo turno"
              onAction={() => openNewAppointment()}
            />
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr style={{ backgroundColor: "var(--superficie-sutil)" }}>
                      <th className="text-left text-[12px] font-medium px-4 h-10" style={{ color: "var(--texto-3)" }}>
                        Hora
                      </th>
                      <th className="text-left text-[12px] font-medium px-4 h-10" style={{ color: "var(--texto-3)" }}>
                        Patente
                      </th>
                      <th className="text-left text-[12px] font-medium px-4 h-10" style={{ color: "var(--texto-3)" }}>
                        Cliente
                      </th>
                      <th className="text-left text-[12px] font-medium px-4 h-10" style={{ color: "var(--texto-3)" }}>
                        Servicio
                      </th>
                      <th className="text-left text-[12px] font-medium px-4 h-10" style={{ color: "var(--texto-3)" }}>
                        Box
                      </th>
                      <th className="text-left text-[12px] font-medium px-4 h-10" style={{ color: "var(--texto-3)" }}>
                        Estado
                      </th>
                      <th className="text-right text-[12px] font-medium px-4 h-10" style={{ color: "var(--texto-3)" }}>
                        Acción
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeQueue.map((apt) => {
                      const customer = state.customers.find((c) => c.id === apt.customerId);
                      const vehicle = state.vehicles.find((v) => v.id === apt.vehicleId);
                      const box = state.boxes.find((b) => b.id === apt.boxId);
                      return (
                        <tr
                          key={apt.id}
                          className="border-t hover:bg-black/[0.02] transition-colors"
                          style={{ borderColor: "var(--borde)" }}
                        >
                          <td className="px-4 h-12 font-mono-data text-[13px]">
                            {apt.startTime}
                          </td>
                          <td className="px-4 h-12 patente text-[13px]">
                            {vehicle?.plate || "—"}
                          </td>
                          <td className="px-4 h-12 font-medium text-[14px]">
                            {customer?.name || "—"}
                          </td>
                          <td className="px-4 h-12 text-[13px]" style={{ color: "var(--texto-2)" }}>
                            {apt.serviceSummary}
                          </td>
                          <td className="px-4 h-12 text-[13px] num-tabular">
                            {box?.name.replace("Box ", "") || "—"}
                          </td>
                          <td className="px-4 h-12">
                            <StatusChip status={apt.status} />
                          </td>
                          <td className="px-4 h-12 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {apt.status === "pendiente" || apt.status === "confirmado" ? (
                                <button
                                  type="button"
                                  onClick={() => changeAppointmentStatus(apt.id, "en_proceso")}
                                  className="text-[12px] font-medium px-2.5 h-7 rounded-[6px] border cursor-pointer"
                                  style={{ borderColor: "var(--borde-campo)" }}
                                >
                                  Iniciar
                                </button>
                              ) : apt.status === "en_proceso" ? (
                                <button
                                  type="button"
                                  onClick={() => changeAppointmentStatus(apt.id, "listo")}
                                  className="text-[12px] font-medium px-2.5 h-7 rounded-[6px] border cursor-pointer"
                                  style={{ borderColor: "var(--borde-campo)" }}
                                >
                                  Listo
                                </button>
                              ) : !apt.paid ? (
                                <button
                                  type="button"
                                  onClick={() => openChargeModal(apt.id)}
                                  className="text-[12px] font-medium px-2.5 h-7 rounded-[6px] cursor-pointer"
                                  style={{
                                    backgroundColor: "var(--accion)",
                                    color: "var(--accion-texto)",
                                  }}
                                >
                                  Cobrar
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => openWhatsappModal({ appointmentId: apt.id })}
                                title="Avisar por WhatsApp"
                                className="w-7 h-7 rounded-[6px] inline-flex items-center justify-center cursor-pointer hover:bg-black/5"
                                style={{ color: "var(--acero)" }}
                              >
                                <BoxikIcon name="mensaje" size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile card list */}
              <div className="md:hidden divide-y" style={{ borderColor: "var(--borde)" }}>
                {activeQueue.map((apt) => {
                  const customer = state.customers.find((c) => c.id === apt.customerId);
                  const vehicle = state.vehicles.find((v) => v.id === apt.vehicleId);
                  const washer = state.team.find((t) => t.id === apt.washedById);
                  return (
                    <div key={apt.id} className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-data text-[13px]" style={{ color: "var(--texto-3)" }}>
                            {apt.startTime}
                          </span>
                          <span className="patente text-[14px]">{vehicle?.plate}</span>
                        </div>
                        <StatusChip status={apt.status} />
                      </div>
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="font-semibold text-[14px]">{customer?.name}</div>
                          <div className="text-[13px]" style={{ color: "var(--texto-2)" }}>
                            {apt.serviceSummary}
                          </div>
                        </div>
                        {washer && (
                          <span className="text-[12px] px-2 py-1 rounded-[6px]" style={{ backgroundColor: "var(--superficie-sutil)" }}>
                            {washer.name}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        {apt.status === "en_proceso" && (
                          <Button
                            size="sm"
                            className="flex-1"
                            onClick={() => changeAppointmentStatus(apt.id, "listo")}
                          >
                            Marcar como listo
                          </Button>
                        )}
                        {(apt.status === "confirmado" || apt.status === "pendiente") && (
                          <Button
                            size="sm"
                            className="flex-1"
                            onClick={() => changeAppointmentStatus(apt.id, "en_proceso")}
                          >
                            Ingresar al box
                          </Button>
                        )}
                        {apt.status === "listo" && !apt.paid && (
                          <Button
                            size="sm"
                            className="flex-1"
                            onClick={() => openChargeModal(apt.id)}
                          >
                            Cobrar {formatARS(apt.totalPrice)}
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openWhatsappModal({ appointmentId: apt.id })}
                        >
                          <BoxikIcon name="mensaje" size={15} />
                          WhatsApp
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </Card>

        {/* Columna derecha */}
        <div className="space-y-4">
          {/* Gráfico de barras últimos 7 días */}
          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">
              Los últimos 7 días en movimiento
            </h2>
            <p className="text-[13px] mt-0.5" style={{ color: "var(--texto-3)" }}>
              Ingresos diarios por servicios
            </p>

            <div className="relative mt-5">
              <div
                className="flex items-end gap-2.5 h-[148px] border-b pb-0"
                style={{ borderColor: "var(--borde)" }}
              >
                {last7Days.days.map((d) => {
                  const pct = Math.max(12, Math.round((d.value / last7Days.maxVal) * 96));
                  const isPeak = d.iso === last7Days.peakIso;
                  const barColor = isPeak
                    ? "#FF5A1F"
                    : d.isToday
                    ? "var(--aluminio)"
                    : "var(--texto)";
                  return (
                    <div
                      key={d.iso}
                      onMouseEnter={() => setHoveredDay(d.iso)}
                      onMouseLeave={() => setHoveredDay(null)}
                      className="flex-1 h-full flex flex-col justify-end relative group cursor-pointer"
                    >
                      {hoveredDay === d.iso && (
                        <div
                          className="absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-1 rounded-[6px] text-[11px] font-mono-data whitespace-nowrap z-10"
                          style={{ backgroundColor: "#101418", color: "#F5F6F6" }}
                        >
                          {formatARS(d.value)}
                        </div>
                      )}
                      <div
                        className="w-full rounded-t-[4px] transition-all duration-180"
                        style={{ height: `${pct}%`, backgroundColor: barColor }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="flex gap-2.5 mt-2">
                {last7Days.days.map((d) => (
                  <div
                    key={d.iso}
                    className="flex-1 text-center text-[11px]"
                    style={{ color: "var(--texto-3)" }}
                  >
                    {d.label}
                  </div>
                ))}
              </div>
            </div>
          </Card>

          {/* Para recuperar */}
          <Card className="p-5">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-[15px] font-semibold">Para recuperar</h2>
              <Link
                href="/fidelizacion"
                className="text-[12px] font-medium"
                style={{ color: "var(--acero)" }}
              >
                Ver {toRecoverCustomers.length}
              </Link>
            </div>

            {toRecoverCustomers.length === 0 ? (
              <p className="text-[13px] py-3" style={{ color: "var(--texto-3)" }}>
                Todos tus clientes visitaron el lavadero recientemente.
              </p>
            ) : (
              <div className="divide-y" style={{ borderColor: "var(--borde)" }}>
                {toRecoverCustomers.slice(0, 4).map(({ customer, metrics }) => (
                  <div
                    key={customer.id}
                    className="flex items-center gap-2 py-2.5 first:pt-1 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] font-medium truncate">
                        {customer.name}
                      </div>
                      <div className="patente text-[11px]" style={{ color: "var(--texto-3)" }}>
                        {metrics.primaryVehicle?.plate || "Sin vehículo"}
                      </div>
                    </div>
                    <span className="text-[12px] num-tabular" style={{ color: "var(--texto-3)" }}>
                      {metrics.daysSinceLastVisit} días
                    </span>
                    <button
                      type="button"
                      onClick={() => openWhatsappModal({ customerId: customer.id })}
                      aria-label={`Contactar a ${customer.name} por WhatsApp`}
                      className="w-8 h-8 rounded-[6px] flex items-center justify-center cursor-pointer hover:bg-black/5"
                      style={{ color: "var(--acero)" }}
                    >
                      <BoxikIcon name="mensaje" size={17} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
