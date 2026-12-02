"use client";

import React, { useMemo, useState } from "react";
import { BoxikIcon } from "@/components/brand/BoxikIcons";
import { Button, Card, Modal } from "@/components/ui/Primitives";
import { useBoxik } from "@/lib/store";
import {
  formatARS,
  getCustomerMetrics,
} from "@/lib/utils";
import type { LoyaltyFollowupStatus, LoyaltySegment } from "@/types/boxik";

const FOLLOWUP_LABELS: Record<LoyaltyFollowupStatus, string> = {
  pendiente: "Pendiente",
  contactado: "Contactado",
  respondio: "Respondió",
  recuperado: "Recuperado",
};

export default function FidelizacionPage() {
  const {
    state,
    todayISO: today,
    updateLoyaltyStatus,
    updateWorkspace,
    openWhatsappModal,
    updateCustomer,
  } = useBoxik();

  const [activeSegment, setActiveSegment] = useState<LoyaltySegment>("por_recuperar");
  const [periodsModalOpen, setPeriodsModalOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  const [recoverDays, setRecoverDays] = useState(state.workspace.loyaltyRecoverDays);
  const [inactiveDays, setInactiveDays] = useState(state.workspace.loyaltyInactiveDays);
  const [lostDays, setLostDays] = useState(state.workspace.loyaltyLostDays);

  const allEvaluated = useMemo(() => {
    return state.customers.map((customer) => ({
      customer,
      metrics: getCustomerMetrics(
        customer,
        state.appointments,
        state.vehicles,
        state.workspace,
        today
      ),
    }));
  }, [state.customers, state.appointments, state.vehicles, state.workspace, today]);

  const countsBySegment = useMemo(() => {
    return {
      reciente: allEvaluated.filter((x) => x.metrics.segment === "reciente").length,
      por_recuperar: allEvaluated.filter((x) => x.metrics.segment === "por_recuperar").length,
      inactivo: allEvaluated.filter((x) => x.metrics.segment === "inactivo").length,
      sin_actividad: allEvaluated.filter((x) => x.metrics.segment === "sin_actividad").length,
    };
  }, [allEvaluated]);

  const segmentRows = useMemo(() => {
    return allEvaluated
      .filter((x) => x.metrics.segment === activeSegment)
      .sort((a, b) => b.metrics.daysSinceLastVisit - a.metrics.daysSinceLastVisit);
  }, [allEvaluated, activeSegment]);

  const followupCounts = useMemo(() => {
    const target = allEvaluated.filter(
      (x) => x.metrics.segment === "por_recuperar" || x.metrics.segment === "inactivo"
    );
    return {
      pendiente: target.filter((x) => x.customer.loyaltyStatus === "pendiente").length,
      contactado: target.filter((x) => x.customer.loyaltyStatus === "contactado").length,
      respondio: target.filter((x) => x.customer.loyaltyStatus === "respondio").length,
      recuperado: target.filter((x) => x.customer.loyaltyStatus === "recuperado").length,
    };
  }, [allEvaluated]);

  const totalCustomers = Math.max(allEvaluated.length, 1);
  const recurrentCount = allEvaluated.filter((x) => x.metrics.visitsCount >= 2).length;
  const returnRate = Math.round((recurrentCount / totalCustomers) * 100);

  const selectedEntry = allEvaluated.find((x) => x.customer.id === selectedCustomerId);

  const segmentCards: {
    id: LoyaltySegment;
    label: string;
    range: string;
    count: number;
  }[] = [
    {
      id: "reciente",
      label: "Recientes",
      range: `0 a ${state.workspace.loyaltyRecoverDays - 1} días`,
      count: countsBySegment.reciente,
    },
    {
      id: "por_recuperar",
      label: "Por recuperar",
      range: `${state.workspace.loyaltyRecoverDays} a ${state.workspace.loyaltyInactiveDays - 1} días`,
      count: countsBySegment.por_recuperar,
    },
    {
      id: "inactivo",
      label: "Inactivos",
      range: `${state.workspace.loyaltyInactiveDays} a ${state.workspace.loyaltyLostDays - 1} días`,
      count: countsBySegment.inactivo,
    },
    {
      id: "sin_actividad",
      label: "Sin actividad",
      range: `Más de ${state.workspace.loyaltyLostDays} días`,
      count: countsBySegment.sin_actividad,
    },
  ];

  const handleSavePeriods = (e: React.FormEvent) => {
    e.preventDefault();
    updateWorkspace({
      loyaltyRecoverDays: Math.max(7, Number(recoverDays)),
      loyaltyInactiveDays: Math.max(Number(recoverDays) + 10, Number(inactiveDays)),
      loyaltyLostDays: Math.max(Number(inactiveDays) + 10, Number(lostDays)),
    });
    setPeriodsModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">
            Clientes y fidelización
          </h1>
          <p className="text-[13px]" style={{ color: "var(--texto-3)" }}>
            Segmentación automática por última visita, seguimiento y recupero por WhatsApp.
          </p>
        </div>

        <Button
          variant="secondary"
          onClick={() => {
            setRecoverDays(state.workspace.loyaltyRecoverDays);
            setInactiveDays(state.workspace.loyaltyInactiveDays);
            setLostDays(state.workspace.loyaltyLostDays);
            setPeriodsModalOpen(true);
          }}
        >
          Editar períodos
        </Button>
      </div>

      {/* 4 segmentos */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        {segmentCards.map((card) => {
          const active = activeSegment === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setActiveSegment(card.id)}
              className="text-left rounded-[12px] border p-4 md:p-5 transition-all cursor-pointer"
              style={{
                backgroundColor: active ? "#101418" : "var(--superficie)",
                color: active ? "#F5F6F6" : "var(--texto)",
                borderColor: active ? "#101418" : "var(--borde)",
              }}
            >
              <div
                className="text-[12px] font-medium"
                style={{ color: active ? "#A9B0B6" : "var(--texto-3)" }}
              >
                {card.label}
              </div>
              <div
                className="font-display text-[30px] leading-[38px] num-tabular mt-1"
                style={{ color: active ? "#FF5A1F" : "var(--texto)" }}
              >
                {card.count}
              </div>
              <div
                className="text-[12px]"
                style={{ color: active ? "#A9B0B6" : "var(--texto-3)" }}
              >
                {card.range}
              </div>
            </button>
          );
        })}
      </div>

      {/* Barra proporcional de segmentos */}
      <div className="h-2.5 rounded-full overflow-hidden flex gap-0.5" style={{ backgroundColor: "var(--borde)" }}>
        <div style={{ width: `${(countsBySegment.reciente / totalCustomers) * 100}%`, backgroundColor: "#15803D" }} />
        <div style={{ width: `${(countsBySegment.por_recuperar / totalCustomers) * 100}%`, backgroundColor: "#FF5A1F" }} />
        <div style={{ width: `${(countsBySegment.inactivo / totalCustomers) * 100}%`, backgroundColor: "#3A5263" }} />
        <div style={{ width: `${(countsBySegment.sin_actividad / totalCustomers) * 100}%`, backgroundColor: "#A9B0B6" }} />
      </div>

      {/* Tabla + Ficha rápida */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <Card className="lg:col-span-2 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: "var(--borde)" }}>
            <h2 className="text-[15px] font-semibold">
              {segmentCards.find((s) => s.id === activeSegment)?.label} · {segmentRows.length} clientes
            </h2>
            <span className="text-[12px]" style={{ color: "var(--texto-3)" }}>
              Ordenado por última visita
            </span>
          </div>

          {segmentRows.length === 0 ? (
            <div className="p-8 text-center text-[14px]" style={{ color: "var(--texto-3)" }}>
              No hay clientes en este segmento actualmente.
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: "var(--borde)" }}>
              {segmentRows.map(({ customer, metrics }) => (
                <div
                  key={customer.id}
                  onClick={() => setSelectedCustomerId(customer.id)}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-black/[0.02] cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[14px]">{customer.name}</div>
                    <div className="text-[12px]" style={{ color: "var(--texto-3)" }}>
                      <span className="patente mr-1.5">{metrics.primaryVehicle?.plate}</span>
                      {metrics.primaryVehicle?.brandModel} · hace {metrics.daysSinceLastVisit} días
                    </div>
                  </div>

                  <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    <select
                      value={customer.loyaltyStatus}
                      onChange={(e) =>
                        updateLoyaltyStatus(
                          customer.id,
                          e.target.value as LoyaltyFollowupStatus
                        )
                      }
                      className="h-8 px-2.5 rounded-[6px] border text-[12px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: "var(--superficie)",
                        borderColor: "var(--borde-campo)",
                        color: "var(--texto)",
                      }}
                    >
                      {Object.entries(FOLLOWUP_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>

                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openWhatsappModal({ customerId: customer.id })}
                    >
                      <BoxikIcon name="mensaje" size={14} />
                      WhatsApp
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Resumen seguimiento */}
          <div
            className="grid grid-cols-4 border-t p-4 gap-2 text-center"
            style={{ borderColor: "var(--borde)", backgroundColor: "var(--superficie-sutil)" }}
          >
            <div>
              <div className="text-[11px]" style={{ color: "var(--texto-3)" }}>Pendientes</div>
              <div className="font-display text-[18px] num-tabular">{followupCounts.pendiente}</div>
            </div>
            <div>
              <div className="text-[11px]" style={{ color: "var(--texto-3)" }}>Contactados</div>
              <div className="font-display text-[18px] num-tabular">{followupCounts.contactado}</div>
            </div>
            <div>
              <div className="text-[11px]" style={{ color: "var(--texto-3)" }}>Respondieron</div>
              <div className="font-display text-[18px] num-tabular">{followupCounts.respondio}</div>
            </div>
            <div>
              <div className="text-[11px]" style={{ color: "var(--texto-3)" }}>Recuperados</div>
              <div className="font-display text-[18px] num-tabular" style={{ color: "#FF5A1F" }}>
                {followupCounts.recuperado}
              </div>
            </div>
          </div>
        </Card>

        {/* Columna derecha: Ficha rápida o Indicadores */}
        <div className="space-y-4">
          {selectedEntry ? (
            <Card className="p-5 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-semibold text-[16px]">{selectedEntry.customer.name}</div>
                  <div className="text-[12px] font-mono-data" style={{ color: "var(--texto-3)" }}>
                    {selectedEntry.customer.phone}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCustomerId(null)}
                  className="text-[12px] cursor-pointer"
                  style={{ color: "var(--texto-3)" }}
                >
                  Cerrar
                </button>
              </div>

              <div className="space-y-1.5">
                {selectedEntry.metrics.vehicles.map((v) => (
                  <div
                    key={v.id}
                    className="px-3 py-1.5 rounded-[6px] text-[12px] flex items-center justify-between"
                    style={{ backgroundColor: "var(--superficie-sutil)" }}
                  >
                    <span>{v.brandModel}</span>
                    <span className="patente">{v.plate}</span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2 text-center py-2 border-y" style={{ borderColor: "var(--borde)" }}>
                <div>
                  <div className="text-[11px]" style={{ color: "var(--texto-3)" }}>Última visita</div>
                  <div className="font-semibold text-[14px] num-tabular">
                    {selectedEntry.metrics.daysSinceLastVisit} d
                  </div>
                </div>
                <div>
                  <div className="text-[11px]" style={{ color: "var(--texto-3)" }}>Servicios</div>
                  <div className="font-semibold text-[14px] num-tabular">
                    {selectedEntry.metrics.visitsCount}
                  </div>
                </div>
                <div>
                  <div className="text-[11px]" style={{ color: "var(--texto-3)" }}>Gasto acum.</div>
                  <div className="font-semibold text-[14px] num-tabular">
                    {formatARS(selectedEntry.metrics.totalSpent)}
                  </div>
                </div>
              </div>

              <div className="text-[13px] space-y-1">
                <div className="flex justify-between">
                  <span style={{ color: "var(--texto-3)" }}>Más frecuente</span>
                  <span className="font-medium">{selectedEntry.metrics.topService}</span>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: "var(--texto-3)" }}>Seguimiento</span>
                  <span className="font-medium">
                    {FOLLOWUP_LABELS[selectedEntry.customer.loyaltyStatus]}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase mb-1" style={{ color: "var(--texto-3)" }}>
                  Nota interna
                </label>
                <input
                  type="text"
                  value={selectedEntry.customer.notes || ""}
                  onChange={(e) =>
                    updateCustomer(selectedEntry.customer.id, { notes: e.target.value })
                  }
                  placeholder="Preferencias del cliente..."
                  className="input-boxik w-full"
                />
              </div>

              <Button
                className="w-full"
                onClick={() => openWhatsappModal({ customerId: selectedEntry.customer.id })}
              >
                <BoxikIcon name="mensaje" size={16} />
                Abrir en WhatsApp
              </Button>
            </Card>
          ) : (
            <Card className="p-5 space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--texto-3)" }}>
                Indicadores de fidelización
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-[8px] border" style={{ borderColor: "var(--borde)" }}>
                  <div className="text-[11px]" style={{ color: "var(--texto-3)" }}>Clientes recurrentes</div>
                  <div className="font-display text-[22px] num-tabular mt-0.5">{recurrentCount}</div>
                </div>
                <div className="p-3 rounded-[8px] border" style={{ borderColor: "var(--borde)" }}>
                  <div className="text-[11px]" style={{ color: "var(--texto-3)" }}>Recuperados</div>
                  <div className="font-display text-[22px] num-tabular mt-0.5">{followupCounts.recuperado}</div>
                </div>
                <div className="p-3 rounded-[8px] border" style={{ borderColor: "var(--borde)" }}>
                  <div className="text-[11px]" style={{ color: "var(--texto-3)" }}>Clientes que regresan</div>
                  <div className="font-display text-[22px] num-tabular mt-0.5">{returnRate} %</div>
                </div>
                <div className="p-3 rounded-[8px] border" style={{ borderColor: "var(--borde)" }}>
                  <div className="text-[11px]" style={{ color: "var(--texto-3)" }}>Sin actividad</div>
                  <div className="font-display text-[22px] num-tabular mt-0.5">{countsBySegment.sin_actividad}</div>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Modal editar períodos */}
      <Modal
        open={periodsModalOpen}
        onClose={() => setPeriodsModalOpen(false)}
        title="Editar períodos de segmentación"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPeriodsModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="form-periodos">
              Guardar períodos
            </Button>
          </>
        }
      >
        <form id="form-periodos" onSubmit={handleSavePeriods} className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium mb-1">
              Por recuperar desde (días sin visitar)
            </label>
            <input
              type="number"
              min={7}
              value={recoverDays}
              onChange={(e) => setRecoverDays(Number(e.target.value))}
              className="input-boxik w-full"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium mb-1">
              Inactivos desde (días)
            </label>
            <input
              type="number"
              min={14}
              value={inactiveDays}
              onChange={(e) => setInactiveDays(Number(e.target.value))}
              className="input-boxik w-full"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium mb-1">
              Sin actividad desde (días)
            </label>
            <input
              type="number"
              min={30}
              value={lostDays}
              onChange={(e) => setLostDays(Number(e.target.value))}
              className="input-boxik w-full"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
