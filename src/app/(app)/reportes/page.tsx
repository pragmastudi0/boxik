"use client";

import React, { useMemo, useState } from "react";
import { Card } from "@/components/ui/Primitives";
import { useBoxik } from "@/lib/store";
import { addDaysISO, formatARS } from "@/lib/utils";

export default function ReportesPage() {
  const { state, todayISO: today } = useBoxik();
  const [period, setPeriod] = useState<"hoy" | "semana" | "mes">("semana");

  const filteredAppointments = useMemo(() => {
    const startISO =
      period === "hoy"
        ? today
        : period === "semana"
        ? addDaysISO(today, -6)
        : addDaysISO(today, -30);

    return state.appointments.filter(
      (a) =>
        a.status !== "cancelado" &&
        a.scheduledDate >= startISO &&
        a.scheduledDate <= today
    );
  }, [state.appointments, period, today]);

  const ingresos = useMemo(
    () => filteredAppointments.reduce((acc, a) => acc + a.totalPrice, 0),
    [filteredAppointments]
  );

  const egresos = useMemo(() => {
    const startISO =
      period === "hoy"
        ? today
        : period === "semana"
        ? addDaysISO(today, -6)
        : addDaysISO(today, -30);
    return state.movements
      .filter(
        (m) =>
          m.movementType === "egreso" &&
          m.createdAt.slice(0, 10) >= startISO
      )
      .reduce((acc, m) => acc + m.amount, 0);
  }, [state.movements, period, today]);

  const netResult = ingresos - egresos;
  const ticketPromedio =
    filteredAppointments.length > 0
      ? Math.round(ingresos / filteredAppointments.length)
      : 0;

  // Servicios por empleado
  const employeePerf = useMemo(() => {
    const washers = state.team.filter((t) => t.role === "washer" || t.role === "manager");
    const list = washers.map((w) => {
      const apps = filteredAppointments.filter((a) => a.washedById === w.id);
      return {
        member: w,
        count: apps.length,
        amount: apps.reduce((acc, a) => acc + a.totalPrice, 0),
      };
    });
    return list.sort((a, b) => b.count - a.count);
  }, [state.team, filteredAppointments]);

  const maxEmpCount = Math.max(...employeePerf.map((e) => e.count), 1);

  // Servicios más vendidos
  const topServices = useMemo(() => {
    const map: Record<string, { name: string; count: number; revenue: number }> = {};
    for (const a of filteredAppointments) {
      if (!map[a.serviceSummary]) {
        map[a.serviceSummary] = { name: a.serviceSummary, count: 0, revenue: 0 };
      }
      map[a.serviceSummary].count++;
      map[a.serviceSummary].revenue += a.totalPrice;
    }
    return Object.values(map).sort((a, b) => b.revenue - a.revenue);
  }, [filteredAppointments]);

  const maxSrvRev = Math.max(...topServices.map((s) => s.revenue), 1);

  // Vehículos por estado (Hoy)
  const todayStates = useMemo(() => {
    const todayApps = state.appointments.filter((a) => a.scheduledDate === today);
    return {
      reservados: todayApps.filter((a) => a.status === "pendiente" || a.status === "confirmado").length,
      recibidos: todayApps.filter((a) => a.status === "recibido").length,
      en_proceso: todayApps.filter((a) => a.status === "en_proceso").length,
      listos: todayApps.filter((a) => a.status === "listo").length,
      entregados: todayApps.filter((a) => a.status === "entregado").length,
    };
  }, [state.appointments, today]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">
            Reportes e indicadores
          </h1>
          <p className="text-[13px]" style={{ color: "var(--texto-3)" }}>
            Rentabilidad, servicios más vendidos y rendimiento del equipo.
          </p>
        </div>

        <div
          className="inline-flex rounded-[8px] border p-0.5 self-start"
          style={{ borderColor: "var(--borde)", backgroundColor: "var(--superficie)" }}
        >
          {(["hoy", "semana", "mes"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className="h-8 px-3.5 rounded-[6px] text-[13px] font-medium capitalize cursor-pointer"
              style={{
                backgroundColor: period === p ? "var(--accion)" : "transparent",
                color: period === p ? "var(--accion-texto)" : "var(--texto-2)",
              }}
            >
              {p === "hoy" ? "Hoy" : p === "semana" ? "Últimos 7 días" : "Últimos 30 días"}
            </button>
          ))}
        </div>
      </div>

      {/* KPIs principales */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <div className="text-[12px]" style={{ color: "var(--texto-3)" }}>
            Vehículos atendidos
          </div>
          <div className="font-display text-[30px] leading-[38px] num-tabular mt-1">
            {filteredAppointments.length}
          </div>
          <div className="text-[12px]" style={{ color: "var(--texto-2)" }}>
            Ticket promedio {formatARS(ticketPromedio)}
          </div>
        </Card>

        <Card className="p-5">
          <div className="text-[12px]" style={{ color: "var(--texto-3)" }}>
            Ingresos del período
          </div>
          <div className="font-display text-[26px] md:text-[30px] leading-[38px] num-tabular mt-1">
            {formatARS(ingresos)}
          </div>
        </Card>

        <Card className="p-5">
          <div className="text-[12px]" style={{ color: "var(--texto-3)" }}>
            Egresos registrados
          </div>
          <div className="font-display text-[26px] md:text-[30px] leading-[38px] num-tabular mt-1">
            {formatARS(egresos)}
          </div>
        </Card>

        <Card
          className="p-5"
          style={{
            backgroundColor: "#101418",
            borderColor: "#101418",
            color: "#F5F6F6",
          }}
        >
          <div className="text-[12px] text-[#A9B0B6]">Resultado neto</div>
          <div
            className="font-display text-[26px] md:text-[30px] leading-[38px] num-tabular mt-1"
            style={{ color: "#FF5A1F" }}
          >
            {formatARS(netResult)}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Servicios por empleado */}
        <Card className="p-5 space-y-4">
          <div>
            <h2 className="text-[15px] font-semibold">
              Servicios por empleado
            </h2>
            <p className="text-[12px]" style={{ color: "var(--texto-3)" }}>
              Autos atendidos y facturación generada en el período
            </p>
          </div>
          <div className="space-y-3.5">
            {employeePerf.map((item, idx) => (
              <div key={item.member.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-medium">{item.member.name}</span>
                  <span className="font-mono-data text-[12px]">
                    {item.count} autos · {formatARS(item.amount)}
                  </span>
                </div>
                <div className="h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: "var(--borde)" }}>
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(8, Math.round((item.count / maxEmpCount) * 100))}%`,
                      backgroundColor: idx === 0 ? "#FF5A1F" : "var(--texto)",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Servicios más vendidos */}
        <Card className="p-5 space-y-4">
          <div>
            <h2 className="text-[15px] font-semibold">
              Servicios más vendidos
            </h2>
            <p className="text-[12px]" style={{ color: "var(--texto-3)" }}>
              Participación por facturación
            </p>
          </div>
          <div className="space-y-3.5">
            {topServices.slice(0, 6).map((srv, idx) => (
              <div key={srv.name} className="space-y-1.5">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-medium truncate pr-3">{srv.name}</span>
                  <span className="font-mono-data text-[12px] whitespace-nowrap">
                    {srv.count} · {formatARS(srv.revenue)}
                  </span>
                </div>
                <div className="h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: "var(--borde)" }}>
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(8, Math.round((srv.revenue / maxSrvRev) * 100))}%`,
                      backgroundColor: idx === 0 ? "var(--marca-espacio)" : "var(--acero)",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Franja Vehículos por estado */}
      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <span className="text-[13px] font-semibold">Vehículos de hoy por estado</span>
        <div className="flex flex-wrap gap-2 text-[12px] font-medium">
          <span className="px-2.5 py-1 rounded-[6px]" style={{ backgroundColor: "var(--superficie-sutil)" }}>
            ● Reservados · {todayStates.reservados}
          </span>
          <span className="px-2.5 py-1 rounded-[6px]" style={{ backgroundColor: "var(--confirmado-fondo)", color: "var(--confirmado)" }}>
            ● Recibidos · {todayStates.recibidos}
          </span>
          <span className="px-2.5 py-1 rounded-[6px]" style={{ backgroundColor: "var(--en-proceso-fondo)", color: "var(--en-proceso)" }}>
            ● En proceso · {todayStates.en_proceso}
          </span>
          <span className="px-2.5 py-1 rounded-[6px]" style={{ backgroundColor: "var(--listo-fondo)", color: "var(--listo)" }}>
            ● Listos · {todayStates.listos}
          </span>
          <span className="px-2.5 py-1 rounded-[6px]" style={{ backgroundColor: "#101418", color: "#F5F6F6" }}>
            ● Entregados · {todayStates.entregados}
          </span>
        </div>
      </Card>
    </div>
  );
}
