"use client";

import React, { useMemo, useState } from "react";
import { BoxikIcon } from "@/components/brand/BoxikIcons";
import { Button, Card, Modal } from "@/components/ui/Primitives";
import { useBoxik } from "@/lib/store";
import {
  formatARS,
  PAYMENT_METHOD_LABELS,
} from "@/lib/utils";
import type { PaymentMethod } from "@/types/boxik";

export default function CajaPage() {
  const {
    state,
    todayISO: today,
    addCashMovement,
    toggleCashSession,
    openChargeModal,
  } = useBoxik();

  const [movModalOpen, setMovModalOpen] = useState(false);
  const [movType, setMovType] = useState<"ingreso" | "egreso">("egreso");
  const [concept, setConcept] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("efectivo");
  const [invoiced, setInvoiced] = useState(true);
  const [filterType, setFilterType] = useState<"todos" | "ingreso" | "egreso">("todos");

  const sessionMovements = useMemo(
    () =>
      state.movements
        .filter((m) => m.sessionId === state.cashSession.id)
        .filter((m) => (filterType === "todos" ? true : m.movementType === filterType)),
    [state.movements, state.cashSession.id, filterType]
  );

  const ingresosTotal = useMemo(
    () =>
      state.movements
        .filter((m) => m.sessionId === state.cashSession.id && m.movementType === "ingreso")
        .reduce((acc, m) => acc + m.amount, 0),
    [state.movements, state.cashSession.id]
  );

  const egresosTotal = useMemo(
    () =>
      state.movements
        .filter((m) => m.sessionId === state.cashSession.id && m.movementType === "egreso")
        .reduce((acc, m) => acc + m.amount, 0),
    [state.movements, state.cashSession.id]
  );

  const saldo = ingresosTotal - egresosTotal;

  const byMethod = useMemo(() => {
    const map: Record<PaymentMethod, number> = {
      transferencia: 0,
      efectivo: 0,
      debito: 0,
      credito: 0,
      qr: 0,
    };
    for (const m of state.movements) {
      if (m.sessionId === state.cashSession.id && m.movementType === "ingreso") {
        map[m.paymentMethod] += m.amount;
      }
    }
    return map;
  }, [state.movements, state.cashSession.id]);

  const pendingAppointments = useMemo(
    () =>
      state.appointments
        .filter(
          (a) =>
            a.scheduledDate === today &&
            !a.paid &&
            a.status !== "cancelado"
        )
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [state.appointments, today]
  );

  const handleSaveMovement = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!concept.trim() || !numeric || numeric <= 0) return;
    addCashMovement({
      movementType: movType,
      concept: concept.trim(),
      paymentMethod: method,
      amount: Math.round(numeric),
      invoiced,
    });
    setConcept("");
    setAmount("");
    setMovModalOpen(false);
  };

  const totalMethodSum = Math.max(ingresosTotal, 1);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">Caja</h1>
          <div className="flex items-center gap-2 mt-0.5 text-[13px]" style={{ color: "var(--texto-3)" }}>
            <span
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] text-[12px] font-medium"
              style={{
                backgroundColor:
                  state.cashSession.status === "abierta"
                    ? "var(--listo-fondo)"
                    : "var(--borrador-fondo)",
                color:
                  state.cashSession.status === "abierta"
                    ? "var(--listo)"
                    : "var(--borrador)",
              }}
            >
              ● {state.cashSession.status === "abierta" ? "Abierta" : "Cerrada"}
            </span>
            <span>
              Apertura {state.cashSession.openedAt.slice(11, 16)} · Fondo inicial{" "}
              {formatARS(state.cashSession.openingBalance)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              setMovType("egreso");
              setMovModalOpen(true);
            }}
          >
            <BoxikIcon name="egreso" size={16} />
            Registrar egreso
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setMovType("ingreso");
              setMovModalOpen(true);
            }}
          >
            <BoxikIcon name="ingreso" size={16} />
            Ingreso manual
          </Button>
          <Button
            variant={state.cashSession.status === "abierta" ? "primary" : "secondary"}
            onClick={() => toggleCashSession(25000)}
          >
            {state.cashSession.status === "abierta" ? "Cerrar caja" : "Abrir caja"}
          </Button>
        </div>
      </div>

      {/* 3 KPIs de caja */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5">
          <div className="text-[12px] font-medium" style={{ color: "var(--texto-3)" }}>
            Ingresos
          </div>
          <div className="font-display text-[30px] leading-[38px] num-tabular mt-1">
            {formatARS(ingresosTotal)}
          </div>
        </Card>
        <Card className="p-5">
          <div className="text-[12px] font-medium" style={{ color: "var(--texto-3)" }}>
            Egresos
          </div>
          <div className="font-display text-[30px] leading-[38px] num-tabular mt-1">
            {formatARS(egresosTotal)}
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
          <div className="text-[12px] font-medium text-[#A9B0B6]">Saldo neto del día</div>
          <div
            className="font-display text-[30px] leading-[38px] num-tabular mt-1"
            style={{ color: "#FF5A1F" }}
          >
            {formatARS(saldo)}
          </div>
        </Card>
      </div>

      {/* Ingresos por medio de pago */}
      <Card className="p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold">Ingresos por medio de pago</h2>
          <span className="text-[12px] num-tabular" style={{ color: "var(--texto-3)" }}>
            Total {formatARS(ingresosTotal)}
          </span>
        </div>

        <div className="h-3 rounded-full overflow-hidden flex gap-0.5" style={{ backgroundColor: "var(--borde)" }}>
          <div style={{ width: `${(byMethod.transferencia / totalMethodSum) * 100}%`, backgroundColor: "#FF5A1F" }} />
          <div style={{ width: `${(byMethod.efectivo / totalMethodSum) * 100}%`, backgroundColor: "#101418" }} />
          <div style={{ width: `${(byMethod.debito / totalMethodSum) * 100}%`, backgroundColor: "#3A5263" }} />
          <div style={{ width: `${(byMethod.credito / totalMethodSum) * 100}%`, backgroundColor: "#5E6871" }} />
          <div style={{ width: `${(byMethod.qr / totalMethodSum) * 100}%`, backgroundColor: "#A9B0B6" }} />
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-2 text-[12px]">
          {(
            [
              { key: "transferencia", color: "#FF5A1F" },
              { key: "efectivo", color: "#101418" },
              { key: "debito", color: "#3A5263" },
              { key: "credito", color: "#5E6871" },
              { key: "qr", color: "#A9B0B6" },
            ] as { key: PaymentMethod; color: string }[]
          ).map((item) => (
            <div key={item.key} className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-[2px]"
                style={{ backgroundColor: item.color }}
              />
              <span style={{ color: "var(--texto-2)" }}>
                {PAYMENT_METHOD_LABELS[item.key]}:
              </span>
              <span className="font-semibold num-tabular">
                {formatARS(byMethod[item.key])}
              </span>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {/* Últimos movimientos */}
        <Card className="lg:col-span-2 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b" style={{ borderColor: "var(--borde)" }}>
            <h2 className="text-[15px] font-semibold">Últimos movimientos</h2>
            <div className="flex gap-1">
              {(["todos", "ingreso", "egreso"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFilterType(t)}
                  className="h-7 px-2.5 rounded-[6px] text-[12px] font-medium capitalize cursor-pointer"
                  style={{
                    backgroundColor: filterType === t ? "var(--accion)" : "var(--superficie-sutil)",
                    color: filterType === t ? "var(--accion-texto)" : "var(--texto-2)",
                  }}
                >
                  {t === "todos" ? "Todos" : t === "ingreso" ? "Ingresos" : "Egresos"}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y" style={{ borderColor: "var(--borde)" }}>
            {sessionMovements.length === 0 ? (
              <div className="p-8 text-center text-[13px]" style={{ color: "var(--texto-3)" }}>
                Sin movimientos registrados en esta sesión.
              </div>
            ) : (
              sessionMovements.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono-data text-[12px]" style={{ color: "var(--texto-3)" }}>
                      {m.createdAt.slice(11, 16)}
                    </span>
                    <div className="min-w-0">
                      <div className="font-medium text-[14px] truncate">{m.concept}</div>
                      <div className="text-[12px]" style={{ color: "var(--texto-3)" }}>
                        {PAYMENT_METHOD_LABELS[m.paymentMethod]} ·{" "}
                        {m.invoiced ? "Facturado" : "Sin factura"}
                      </div>
                    </div>
                  </div>
                  <span
                    className="font-semibold text-[14px] num-tabular whitespace-nowrap"
                    style={{
                      color: m.movementType === "ingreso" ? "var(--listo)" : "var(--cancelado)",
                    }}
                  >
                    {m.movementType === "ingreso" ? "+ " : "- "}
                    {formatARS(m.amount)}
                  </span>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* Pendientes de cobro */}
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold">Pendientes de cobro</h2>
            <span className="text-[12px] num-tabular" style={{ color: "var(--texto-3)" }}>
              {pendingAppointments.length}
            </span>
          </div>

          {pendingAppointments.length === 0 ? (
            <p className="text-[13px] py-2" style={{ color: "var(--texto-3)" }}>
              Todos los turnos de hoy ya fueron cobrados.
            </p>
          ) : (
            <div className="divide-y" style={{ borderColor: "var(--borde)" }}>
              {pendingAppointments.map((apt) => {
                const cust = state.customers.find((c) => c.id === apt.customerId);
                const veh = state.vehicles.find((v) => v.id === apt.vehicleId);
                return (
                  <div key={apt.id} className="py-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="patente text-[13px]">{veh?.plate}</div>
                      <div className="text-[12px] truncate" style={{ color: "var(--texto-3)" }}>
                        {cust?.name} · {apt.serviceSummary}
                      </div>
                    </div>
                    <Button size="sm" onClick={() => openChargeModal(apt.id)}>
                      {formatARS(apt.totalPrice)}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Modal registrar movimiento manual */}
      <Modal
        open={movModalOpen}
        onClose={() => setMovModalOpen(false)}
        title={movType === "ingreso" ? "Registrar ingreso" : "Registrar egreso"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setMovModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="form-movimiento">
              Guardar movimiento
            </Button>
          </>
        }
      >
        <form id="form-movimiento" onSubmit={handleSaveMovement} className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium mb-1">Concepto</label>
            <input
              type="text"
              required
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder={
                movType === "egreso"
                  ? "Compra de insumos / microfibras"
                  : "Venta producto detailing"
              }
              className="input-boxik w-full"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium mb-1">Importe (ARS)</label>
              <input
                type="number"
                required
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="18500"
                className="input-boxik w-full num-tabular"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium mb-1">Medio de pago</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="input-boxik w-full"
              >
                {Object.entries(PAYMENT_METHOD_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-[13px] cursor-pointer">
            <input
              type="checkbox"
              checked={invoiced}
              onChange={(e) => setInvoiced(e.target.checked)}
              className="w-4 h-4 accent-[#101418]"
            />
            <span>Con comprobante / factura</span>
          </label>
        </form>
      </Modal>
    </div>
  );
}
