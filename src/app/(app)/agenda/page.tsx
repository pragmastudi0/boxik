"use client";

import React, { useEffect, useMemo, useState } from "react";
import { BoxikIcon } from "@/components/brand/BoxikIcons";
import { Button, Card, Modal, StatusChip } from "@/components/ui/Primitives";
import { useBoxik } from "@/lib/store";
import {
  addDaysISO,
  formatARS,
  formatDateLongES,
  formatDateShortES,
  STATUS_META,
  timeToMinutes,
} from "@/lib/utils";
import type { Appointment, AppointmentStatus } from "@/types/boxik";

const HOURS = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
const TIMELINE_START_MIN = 9 * 60;
const TIMELINE_TOTAL_MIN = 10 * 60; // 09:00 a 19:00

export default function AgendaPage() {
  const {
    state,
    todayISO,
    openNewAppointment,
    changeAppointmentStatus,
    cancelAppointment,
    openWhatsappModal,
    openChargeModal,
    updateAppointment,
  } = useBoxik();

  const [manualDate, setManualDate] = useState<string | null>(null);
  const selectedDate = manualDate ?? todayISO;
  const setSelectedDate = (date: string) => setManualDate(date);
  const [viewMode, setViewMode] = useState<"dia" | "semana" | "mes">("dia");
  const [search, setSearch] = useState("");
  const [activeAptId, setActiveAptId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [nowMinutes, setNowMinutes] = useState<number | null>(null);

  useEffect(() => {
    const updateNow = () => {
      const now = new Date();
      setNowMinutes(now.getHours() * 60 + now.getMinutes());
    };
    const t = setTimeout(updateNow, 0);
    const id = setInterval(updateNow, 60000);
    return () => {
      clearTimeout(t);
      clearInterval(id);
    };
  }, []);

  const activeBoxes = useMemo(
    () => state.boxes.filter((b) => b.active).sort((a, b) => a.sortOrder - b.sortOrder),
    [state.boxes]
  );

  const filteredDayApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.appointments
      .filter((a) => a.scheduledDate === selectedDate && a.status !== "cancelado")
      .filter((a) => {
        if (!q) return true;
        const cust = state.customers.find((c) => c.id === a.customerId);
        const veh = state.vehicles.find((v) => v.id === a.vehicleId);
        return (
          cust?.name.toLowerCase().includes(q) ||
          veh?.plate.toLowerCase().includes(q) ||
          a.serviceSummary.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [state.appointments, state.customers, state.vehicles, selectedDate, search]);

  const statusCounts = useMemo(() => {
    const counts = { pendiente: 0, confirmado: 0, en_proceso: 0, listo: 0 };
    for (const a of filteredDayApps) {
      if (a.status === "pendiente") counts.pendiente++;
      else if (a.status === "confirmado" || a.status === "recibido") counts.confirmado++;
      else if (a.status === "en_proceso") counts.en_proceso++;
      else if (a.status === "listo" || a.status === "entregado") counts.listo++;
    }
    return counts;
  }, [filteredDayApps]);

  const occupancyPct = useMemo(() => {
    const totalAvailableMin = activeBoxes.length * 10 * 60;
    if (totalAvailableMin === 0) return 0;
    const bookedMin = filteredDayApps.reduce((acc, a) => acc + a.durationMinutes, 0);
    return Math.min(100, Math.round((bookedMin / totalAvailableMin) * 100));
  }, [activeBoxes.length, filteredDayApps]);

  // Semana actual (Lun-Sáb/Dom desde selectedDate)
  const weekDays = useMemo(() => {
    const [y, m, d] = selectedDate.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    const day = dt.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const mondayISO = addDaysISO(selectedDate, diffToMonday);
    return Array.from({ length: 6 }, (_, i) => addDaysISO(mondayISO, i));
  }, [selectedDate]);

  // Mes actual
  const monthDays = useMemo(() => {
    const [y, m] = selectedDate.split("-").map(Number);
    const totalDays = new Date(y, m, 0).getDate();
    return Array.from({ length: totalDays }, (_, i) => {
      const dd = String(i + 1).padStart(2, "0");
      return `${y}-${String(m).padStart(2, "0")}-${dd}`;
    });
  }, [selectedDate]);

  // Línea "Ahora"
  const nowPct =
    selectedDate === todayISO &&
    nowMinutes !== null &&
    nowMinutes >= TIMELINE_START_MIN &&
    nowMinutes <= TIMELINE_START_MIN + TIMELINE_TOTAL_MIN
      ? ((nowMinutes - TIMELINE_START_MIN) / TIMELINE_TOTAL_MIN) * 100
      : null;

  const activeApt = state.appointments.find((a) => a.id === activeAptId);
  const cancelApt = state.appointments.find((a) => a.id === confirmCancelId);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">Agenda</h1>
          <p className="text-[13px] capitalize" style={{ color: "var(--texto-3)" }}>
            {formatDateLongES(selectedDate)} · {filteredDayApps.length} turnos · {activeBoxes.length} boxes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <span
              className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: "var(--texto-3)" }}
            >
              <BoxikIcon name="buscar" size={16} />
            </span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar patente o cliente"
              className="input-boxik w-full pl-9"
            />
          </div>

          <div
            className="inline-flex rounded-[8px] border p-0.5"
            style={{ borderColor: "var(--borde)", backgroundColor: "var(--superficie)" }}
          >
            {(["dia", "semana", "mes"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setViewMode(v)}
                className="h-8 px-3 rounded-[6px] text-[13px] font-medium capitalize cursor-pointer"
                style={{
                  backgroundColor: viewMode === v ? "var(--accion)" : "transparent",
                  color: viewMode === v ? "var(--accion-texto)" : "var(--texto-2)",
                }}
              >
                {v === "dia" ? "Día" : v === "semana" ? "Semana" : "Mes"}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSelectedDate(addDaysISO(selectedDate, -1))}
              aria-label="Día anterior"
            >
              <BoxikIcon name="chevron-left" size={16} />
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSelectedDate(todayISO)}
            >
              Hoy
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSelectedDate(addDaysISO(selectedDate, 1))}
              aria-label="Día siguiente"
            >
              <BoxikIcon name="chevron-right" size={16} />
            </Button>
          </div>

          <div className="hidden md:block">
            <Button onClick={() => openNewAppointment({ scheduledDate: selectedDate })}>
              <BoxikIcon name="mas" size={16} />
              Nuevo turno
            </Button>
          </div>
        </div>
      </div>

      {/* VISTA DÍA (Timeline por Box) */}
      {viewMode === "dia" && (
        <>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <div className="min-w-[880px] relative">
                {/* Línea ahora */}
                {nowPct !== null && (
                  <div
                    className="absolute top-9 bottom-0 w-[2px] z-20 pointer-events-none"
                    style={{
                      left: `calc(120px + (100% - 120px) * ${nowPct / 100})`,
                      backgroundColor: "#FF5A1F",
                    }}
                  >
                    <span
                      className="block w-2.5 h-2.5 -ml-1 -mt-1 rounded-[2px]"
                      style={{ backgroundColor: "#FF5A1F" }}
                    />
                  </div>
                )}

                {/* Encabezado horario */}
                <div
                  className="grid border-b h-9 items-center text-[12px] font-medium"
                  style={{
                    gridTemplateColumns: "120px repeat(10, minmax(0, 1fr))",
                    backgroundColor: "var(--superficie-sutil)",
                    borderColor: "var(--borde)",
                    color: "var(--texto-3)",
                  }}
                >
                  <div className="px-4">Box</div>
                  {HOURS.map((h) => (
                    <div key={h} className="pl-2 font-mono-data">
                      {String(h).padStart(2, "0")}:00
                    </div>
                  ))}
                </div>

                {/* Filas por box */}
                {activeBoxes.map((box) => {
                  const boxApps = filteredDayApps.filter((a) => a.boxId === box.id);
                  return (
                    <div
                      key={box.id}
                      className="grid border-t h-[92px]"
                      style={{
                        gridTemplateColumns: "120px 1fr",
                        borderColor: "var(--borde)",
                      }}
                    >
                      <div
                        className="px-4 py-3.5 border-r flex flex-col justify-center"
                        style={{ borderColor: "var(--borde)" }}
                      >
                        <div className="font-semibold text-[14px]">{box.name}</div>
                        <div className="text-[12px]" style={{ color: "var(--texto-3)" }}>
                          {box.category}
                        </div>
                      </div>

                      <div
                        className="relative"
                        style={{
                          backgroundImage:
                            "repeating-linear-gradient(90deg, transparent 0, transparent calc(10% - 1px), var(--borde) calc(10% - 1px), var(--borde) 10%)",
                        }}
                      >
                        {/* Click en franja vacía para agendar */}
                        <div className="absolute inset-0 grid grid-cols-10">
                          {HOURS.map((h) => (
                            <button
                              key={h}
                              type="button"
                              onClick={() =>
                                openNewAppointment({
                                  boxId: box.id,
                                  scheduledDate: selectedDate,
                                  startTime: `${String(h).padStart(2, "0")}:00`,
                                })
                              }
                              title={`Agendar en ${box.name} a las ${h}:00`}
                              className="h-full hover:bg-black/[0.025] transition-colors cursor-pointer"
                            />
                          ))}
                        </div>

                        {/* Turnos */}
                        {boxApps.map((apt) => {
                          const startMin = timeToMinutes(apt.startTime);
                          const leftPct = Math.max(
                            0,
                            ((startMin - TIMELINE_START_MIN) / TIMELINE_TOTAL_MIN) * 100
                          );
                          const widthPct = Math.max(
                            6.5,
                            (apt.durationMinutes / TIMELINE_TOTAL_MIN) * 100
                          );
                          const meta = STATUS_META[apt.status];
                          const customer = state.customers.find((c) => c.id === apt.customerId);
                          const vehicle = state.vehicles.find((v) => v.id === apt.vehicleId);
                          const washer = state.team.find((t) => t.id === apt.washedById);

                          return (
                            <button
                              key={apt.id}
                              type="button"
                              onClick={() => setActiveAptId(apt.id)}
                              style={{
                                left: `${leftPct}%`,
                                width: `${widthPct}%`,
                                backgroundColor: meta.bg,
                                borderLeft: `3px solid ${meta.border}`,
                              }}
                              className="absolute top-3 h-[68px] rounded-[8px] px-2.5 py-2 text-left overflow-hidden cursor-pointer hover:brightness-95 transition-all z-10"
                            >
                              <div
                                className="patente text-[12px] leading-4 truncate"
                                style={{ color: "var(--texto)" }}
                              >
                                {vehicle?.plate || "S/P"}
                              </div>
                              <div className="text-[12px] font-medium truncate" style={{ color: "var(--texto)" }}>
                                {customer?.name}
                              </div>
                              <div className="text-[11px] truncate" style={{ color: "var(--texto-2)" }}>
                                {apt.serviceSummary}
                                {washer ? ` · ${washer.name.split(" ")[0]}` : ""}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </Card>

          {/* Barra de resumen de estados y ocupación */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-[6px] text-[12px] font-medium" style={{ backgroundColor: "var(--pendiente-fondo)", color: "var(--pendiente)" }}>
                ● Pendiente {statusCounts.pendiente}
              </span>
              <span className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-[6px] text-[12px] font-medium" style={{ backgroundColor: "var(--confirmado-fondo)", color: "var(--confirmado)" }}>
                ● Confirmado {statusCounts.confirmado}
              </span>
              <span className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-[6px] text-[12px] font-medium" style={{ backgroundColor: "var(--en-proceso-fondo)", color: "var(--en-proceso)" }}>
                ● En proceso {statusCounts.en_proceso}
              </span>
              <span className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-[6px] text-[12px] font-medium" style={{ backgroundColor: "var(--listo-fondo)", color: "var(--listo)" }}>
                ● Listo {statusCounts.listo}
              </span>
            </div>
            <div className="text-[12px] font-mono-data" style={{ color: "var(--texto-3)" }}>
              Ocupación del día {occupancyPct}%
            </div>
          </div>

          {/* Listado rápido del día */}
          <Card className="overflow-hidden">
            <div className="px-5 py-3.5 border-b" style={{ borderColor: "var(--borde)" }}>
              <h2 className="text-[14px] font-semibold">Turnos del día ({filteredDayApps.length})</h2>
            </div>
            <div className="divide-y" style={{ borderColor: "var(--borde)" }}>
              {filteredDayApps.map((apt) => {
                const customer = state.customers.find((c) => c.id === apt.customerId);
                const vehicle = state.vehicles.find((v) => v.id === apt.vehicleId);
                const washer = state.team.find((t) => t.id === apt.washedById);
                return (
                  <div
                    key={apt.id}
                    onClick={() => setActiveAptId(apt.id)}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-black/[0.02] cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono-data text-[13px] w-12">{apt.startTime}</span>
                      <span className="patente text-[13px] w-24">{vehicle?.plate}</span>
                      <div className="min-w-0">
                        <div className="font-medium text-[14px] truncate">{customer?.name}</div>
                        <div className="text-[12px]" style={{ color: "var(--texto-3)" }}>
                          {apt.serviceSummary} {washer ? `· ${washer.name}` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusChip status={apt.status} />
                      <span className="text-[13px] font-semibold num-tabular w-24 text-right">
                        {formatARS(apt.totalPrice)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </>
      )}

      {/* VISTA SEMANA */}
      {viewMode === "semana" && (
        <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {weekDays.map((dayIso) => {
            const apps = state.appointments
              .filter((a) => a.scheduledDate === dayIso && a.status !== "cancelado")
              .sort((a, b) => a.startTime.localeCompare(b.startTime));
            const isSelected = dayIso === selectedDate;
            return (
              <Card
                key={dayIso}
                className="p-3.5 flex flex-col gap-2.5"
                style={{
                  borderColor: isSelected ? "var(--marca-espacio)" : "var(--borde)",
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(dayIso);
                    setViewMode("dia");
                  }}
                  className="flex items-center justify-between text-left cursor-pointer"
                >
                  <span className="font-semibold text-[13px] capitalize">
                    {formatDateShortES(dayIso)}
                  </span>
                  <span className="text-[11px] font-mono-data" style={{ color: "var(--texto-3)" }}>
                    {apps.length} turnos
                  </span>
                </button>
                <div className="space-y-1.5">
                  {apps.length === 0 ? (
                    <div className="text-[12px] py-4 text-center" style={{ color: "var(--texto-3)" }}>
                      Sin turnos
                    </div>
                  ) : (
                    apps.map((apt) => {
                      const veh = state.vehicles.find((v) => v.id === apt.vehicleId);
                      const meta = STATUS_META[apt.status];
                      return (
                        <button
                          key={apt.id}
                          type="button"
                          onClick={() => setActiveAptId(apt.id)}
                          className="w-full p-2 rounded-[6px] text-left cursor-pointer"
                          style={{
                            backgroundColor: meta.bg,
                            borderLeft: `3px solid ${meta.border}`,
                          }}
                        >
                          <div className="flex items-center justify-between text-[11px] font-mono-data">
                            <span>{apt.startTime}</span>
                            <span>{veh?.plate}</span>
                          </div>
                          <div className="text-[12px] font-medium truncate mt-0.5">
                            {apt.serviceSummary}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* VISTA MES */}
      {viewMode === "mes" && (
        <Card className="p-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
            {monthDays.map((dayIso) => {
              const count = state.appointments.filter(
                (a) => a.scheduledDate === dayIso && a.status !== "cancelado"
              ).length;
              const isToday = dayIso === todayISO;
              return (
                <button
                  key={dayIso}
                  type="button"
                  onClick={() => {
                    setSelectedDate(dayIso);
                    setViewMode("dia");
                  }}
                  className="p-3 rounded-[8px] border text-left cursor-pointer hover:bg-black/[0.03] transition-colors"
                  style={{
                    borderColor: isToday ? "#FF5A1F" : "var(--borde)",
                    backgroundColor:
                      dayIso === selectedDate ? "var(--superficie-sutil)" : "transparent",
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-data text-[13px] font-semibold">
                      {dayIso.slice(8)}
                    </span>
                    {count > 0 && (
                      <span
                        className="px-1.5 py-0.5 rounded text-[11px] font-mono-data"
                        style={{
                          backgroundColor: "var(--confirmado-fondo)",
                          color: "var(--confirmado)",
                        }}
                      >
                        {count}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] mt-1" style={{ color: "var(--texto-3)" }}>
                    {count === 0 ? "Libre" : `${count} turno${count > 1 ? "s" : ""}`}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {/* Modal detalle del turno */}
      {activeApt && (
        <AppointmentDetailModal
          apt={activeApt}
          onClose={() => setActiveAptId(null)}
          onChangeStatus={(st) => changeAppointmentStatus(activeApt.id, st)}
          onRequestCancel={() => {
            setConfirmCancelId(activeApt.id);
            setActiveAptId(null);
          }}
          onWhatsapp={() => {
            openWhatsappModal({ appointmentId: activeApt.id });
            setActiveAptId(null);
          }}
          onCharge={() => {
            openChargeModal(activeApt.id);
            setActiveAptId(null);
          }}
          onAssignWasher={(washerId) =>
            updateAppointment(activeApt.id, { washedById: washerId })
          }
        />
      )}

      {/* Confirmación destructiva */}
      {cancelApt && (
        <Modal
          open={Boolean(confirmCancelId)}
          onClose={() => setConfirmCancelId(null)}
          title="Cancelar turno"
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirmCancelId(null)}>
                Volver
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  cancelAppointment(cancelApt.id);
                  setConfirmCancelId(null);
                }}
              >
                Cancelar turno
              </Button>
            </>
          }
        >
          <p className="text-[14px]" style={{ color: "var(--texto-2)" }}>
            ¿Cancelar el turno de{" "}
            <span className="patente font-semibold">
              {state.vehicles.find((v) => v.id === cancelApt.vehicleId)?.plate}
            </span>
            ? El box queda libre.
          </p>
        </Modal>
      )}
    </div>
  );
}

function AppointmentDetailModal({
  apt,
  onClose,
  onChangeStatus,
  onRequestCancel,
  onWhatsapp,
  onCharge,
  onAssignWasher,
}: {
  apt: Appointment;
  onClose: () => void;
  onChangeStatus: (status: AppointmentStatus) => void;
  onRequestCancel: () => void;
  onWhatsapp: () => void;
  onCharge: () => void;
  onAssignWasher: (id: string) => void;
}) {
  const { state } = useBoxik();
  const customer = state.customers.find((c) => c.id === apt.customerId);
  const vehicle = state.vehicles.find((v) => v.id === apt.vehicleId);
  const box = state.boxes.find((b) => b.id === apt.boxId);
  const washers = state.team.filter((t) => t.active && (t.role === "washer" || t.role === "manager"));

  const flow: AppointmentStatus[] = [
    "pendiente",
    "confirmado",
    "recibido",
    "en_proceso",
    "listo",
    "entregado",
  ];

  return (
    <Modal
      open
      onClose={onClose}
      title="Detalle del turno"
      footer={
        <div className="flex flex-wrap items-center justify-between w-full gap-2">
          <Button variant="tertiary" onClick={onRequestCancel} style={{ color: "var(--cancelado)" }}>
            Cancelar turno
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onWhatsapp}>
              <BoxikIcon name="mensaje" size={16} />
              WhatsApp
            </Button>
            {!apt.paid && (
              <Button onClick={onCharge}>
                Cobrar {formatARS(apt.totalPrice)}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="patente text-[20px] font-semibold">{vehicle?.plate}</div>
            <div className="text-[13px]" style={{ color: "var(--texto-3)" }}>
              {vehicle?.brandModel} · {vehicle?.color}
            </div>
          </div>
          <StatusChip status={apt.status} />
        </div>

        <div className="grid grid-cols-2 gap-3 p-3.5 rounded-[10px] border" style={{ borderColor: "var(--borde)", backgroundColor: "var(--superficie-sutil)" }}>
          <div>
            <div className="text-[11px] uppercase font-semibold" style={{ color: "var(--texto-3)" }}>
              Cliente
            </div>
            <div className="text-[14px] font-medium">{customer?.name}</div>
            <div className="text-[12px] font-mono-data" style={{ color: "var(--texto-3)" }}>
              {customer?.phone}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase font-semibold" style={{ color: "var(--texto-3)" }}>
              Horario y Box
            </div>
            <div className="text-[14px] font-mono-data font-medium">
              {apt.startTime} · {box?.name}
            </div>
            <div className="text-[12px]" style={{ color: "var(--texto-3)" }}>
              {apt.durationMinutes} min · {apt.paid ? "Cobrado" : "Pendiente de cobro"}
            </div>
          </div>
        </div>

        <div>
          <div className="text-[12px] font-semibold mb-1.5" style={{ color: "var(--texto-2)" }}>
            Servicio solicitado
          </div>
          <div className="flex items-center justify-between text-[14px]">
            <span>{apt.serviceSummary}</span>
            <span className="font-semibold num-tabular">{formatARS(apt.totalPrice)}</span>
          </div>
        </div>

        {apt.observations && (
          <div
            className="p-3 rounded-[8px] text-[13px]"
            style={{ backgroundColor: "var(--pendiente-fondo)", color: "var(--pendiente)" }}
          >
            <strong>Observaciones:</strong> {apt.observations}
          </div>
        )}

        <div>
          <div className="text-[12px] font-semibold mb-2" style={{ color: "var(--texto-2)" }}>
            Estado en tiempo real
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {flow.map((st) => {
              const active = apt.status === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => onChangeStatus(st)}
                  className="h-9 px-2 rounded-[8px] border text-[12px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: active ? "var(--accion)" : "var(--superficie)",
                    color: active ? "var(--accion-texto)" : "var(--texto)",
                    borderColor: active ? "var(--accion)" : "var(--borde-campo)",
                  }}
                >
                  {STATUS_META[st].label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="text-[12px] font-semibold mb-2" style={{ color: "var(--texto-2)" }}>
            Asignar lavador
          </div>
          <div className="flex flex-wrap gap-1.5">
            {washers.map((w) => {
              const selected = apt.washedById === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onAssignWasher(w.id)}
                  className="h-8 px-3 rounded-[8px] border text-[12px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: selected ? "var(--accion)" : "var(--superficie)",
                    color: selected ? "var(--accion-texto)" : "var(--texto)",
                    borderColor: selected ? "var(--accion)" : "var(--borde-campo)",
                  }}
                >
                  {w.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}
