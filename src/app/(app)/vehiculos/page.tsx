"use client";

import React, { useMemo, useState } from "react";
import { BoxikIcon } from "@/components/brand/BoxikIcons";
import { Button, Card, EmptyState, Modal, StatusChip } from "@/components/ui/Primitives";
import { useBoxik } from "@/lib/store";
import { formatARS, formatDateShortES } from "@/lib/utils";

export default function VehiculosPage() {
  const { state, openNewAppointment, openWhatsappModal } = useBoxik();
  const [search, setSearch] = useState("");
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);

  const vehiclesList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.vehicles
      .map((v) => {
        const owner = state.customers.find((c) => c.id === v.customerId);
        const visits = state.appointments
          .filter((a) => a.vehicleId === v.id && a.status !== "cancelado")
          .sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate));
        return { vehicle: v, owner, visits };
      })
      .filter(({ vehicle, owner }) => {
        if (!q) return true;
        return (
          vehicle.plate.toLowerCase().includes(q) ||
          vehicle.brandModel.toLowerCase().includes(q) ||
          owner?.name.toLowerCase().includes(q)
        );
      });
  }, [state.vehicles, state.customers, state.appointments, search]);

  const activeItem = vehiclesList.find((x) => x.vehicle.id === selectedVehicleId);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">Vehículos</h1>
          <p className="text-[13px]" style={{ color: "var(--texto-3)" }}>
            Cada auto con su ficha, observaciones e historial de visitas.
          </p>
        </div>

        <div className="relative sm:w-72">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: "var(--texto-3)" }}>
            <BoxikIcon name="buscar" size={16} />
          </span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar patente, modelo o dueño"
            className="input-boxik w-full pl-9"
          />
        </div>
      </div>

      {vehiclesList.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            title="No encontramos vehículos"
            description="Los vehículos se cargan automáticamente cuando agendás un turno o creás un cliente."
            actionLabel="Nuevo turno"
            onAction={() => openNewAppointment()}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {vehiclesList.map(({ vehicle, owner, visits }) => {
            const lastVisit = visits[0];
            return (
              <Card
                key={vehicle.id}
                className="p-5 flex flex-col justify-between gap-4 hover:border-[#A9B0B6] transition-colors cursor-pointer"
              >
                <div onClick={() => setSelectedVehicleId(vehicle.id)} className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="patente text-[17px] font-semibold px-2.5 py-1 rounded-[6px] border" style={{ borderColor: "var(--borde)", backgroundColor: "var(--superficie-sutil)" }}>
                      {vehicle.plate}
                    </span>
                    <span className="text-[12px] num-tabular" style={{ color: "var(--texto-3)" }}>
                      {visits.length} visitas
                    </span>
                  </div>

                  <div>
                    <div className="font-semibold text-[15px]">
                      {vehicle.brandModel} · {vehicle.color}
                    </div>
                    <div className="text-[13px]" style={{ color: "var(--texto-3)" }}>
                      {owner?.name} · {owner?.phone}
                    </div>
                  </div>

                  {vehicle.observations && (
                    <div
                      className="px-3 py-2 rounded-[8px] text-[12px]"
                      style={{ backgroundColor: "var(--pendiente-fondo)", color: "var(--pendiente)" }}
                    >
                      {vehicle.observations}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-3 border-t text-[12px]" style={{ borderColor: "var(--borde)" }}>
                  <span style={{ color: "var(--texto-3)" }}>
                    {lastVisit
                      ? `Último: ${formatDateShortES(lastVisit.scheduledDate)} · ${lastVisit.serviceSummary}`
                      : "Sin visitas previas"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedVehicleId(vehicle.id)}
                    className="font-semibold cursor-pointer"
                    style={{ color: "var(--acero)" }}
                  >
                    Ver ficha
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Ficha del vehículo */}
      {activeItem && (
        <Modal
          open
          onClose={() => setSelectedVehicleId(null)}
          title={`Ficha ${activeItem.vehicle.plate}`}
          wide
          footer={
            <>
              {activeItem.owner && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    openWhatsappModal({ customerId: activeItem.owner!.id });
                    setSelectedVehicleId(null);
                  }}
                >
                  <BoxikIcon name="mensaje" size={16} />
                  WhatsApp
                </Button>
              )}
              <Button
                onClick={() => {
                  openNewAppointment({
                    customerId: activeItem.owner?.id,
                    vehicleId: activeItem.vehicle.id,
                  });
                  setSelectedVehicleId(null);
                }}
              >
                Agendar turno
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="patente text-[22px] font-semibold">{activeItem.vehicle.plate}</div>
                <div className="text-[14px]" style={{ color: "var(--texto-2)" }}>
                  {activeItem.vehicle.brandModel} · {activeItem.vehicle.color} ({activeItem.vehicle.vehicleType})
                </div>
                <div className="text-[13px] mt-0.5" style={{ color: "var(--texto-3)" }}>
                  {activeItem.owner?.name} · {activeItem.owner?.phone}
                </div>
              </div>
            </div>

            {activeItem.vehicle.observations && (
              <div
                className="p-3 rounded-[8px] text-[13px]"
                style={{ backgroundColor: "var(--pendiente-fondo)", color: "var(--pendiente)" }}
              >
                <strong>Observaciones:</strong> {activeItem.vehicle.observations}
              </div>
            )}

            <div>
              <div className="text-[12px] font-semibold uppercase tracking-wider mb-2" style={{ color: "var(--texto-3)" }}>
                Historial ({activeItem.visits.length} visitas)
              </div>
              <div className="divide-y rounded-[10px] border" style={{ borderColor: "var(--borde)" }}>
                {activeItem.visits.map((v) => {
                  const washer = state.team.find((t) => t.id === v.washedById);
                  return (
                    <div key={v.id} className="flex items-center justify-between px-4 py-3 text-[13px]">
                      <div>
                        <div className="font-medium">
                          <span className="font-mono-data mr-2" style={{ color: "var(--texto-3)" }}>
                            {formatDateShortES(v.scheduledDate)}
                          </span>
                          {v.serviceSummary}
                        </div>
                        <div className="text-[12px]" style={{ color: "var(--texto-3)" }}>
                          Atendió: {washer?.name || "Sin asignar"}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <StatusChip status={v.status} />
                        <span className="font-semibold num-tabular">{formatARS(v.totalPrice)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
