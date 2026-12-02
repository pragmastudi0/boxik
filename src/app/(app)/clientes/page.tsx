"use client";

import React, { useMemo, useState } from "react";
import { BoxikIcon } from "@/components/brand/BoxikIcons";
import { Button, Card, EmptyState, Modal } from "@/components/ui/Primitives";
import { useBoxik } from "@/lib/store";
import { formatARS, formatDateShortES, getCustomerMetrics } from "@/lib/utils";

export default function ClientesPage() {
  const {
    state,
    todayISO: today,
    addCustomerWithVehicle,
    updateCustomer,
    openWhatsappModal,
    openNewAppointment,
  } = useBoxik();

  const [search, setSearch] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [plate, setPlate] = useState("");
  const [brandModel, setBrandModel] = useState("");
  const [color, setColor] = useState("");
  const [vehicleType, setVehicleType] = useState("Auto");

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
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
      .filter(({ customer, metrics }) => {
        if (!q) return true;
        return (
          customer.name.toLowerCase().includes(q) ||
          customer.phone.toLowerCase().includes(q) ||
          metrics.vehicles.some(
            (v) =>
              v.plate.toLowerCase().includes(q) ||
              v.brandModel.toLowerCase().includes(q)
          )
        );
      });
  }, [state.customers, state.appointments, state.vehicles, state.workspace, today, search]);

  const selectedCustomer = state.customers.find((c) => c.id === selectedId);
  const selectedMetrics = selectedCustomer
    ? getCustomerMetrics(
        selectedCustomer,
        state.appointments,
        state.vehicles,
        state.workspace,
        today
      )
    : null;

  const selectedHistory = useMemo(() => {
    if (!selectedCustomer) return [];
    return state.appointments
      .filter((a) => a.customerId === selectedCustomer.id && a.status !== "cancelado")
      .sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate));
  }, [selectedCustomer, state.appointments]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !plate.trim()) return;
    addCustomerWithVehicle({
      name,
      phone,
      notes,
      plate,
      brandModel: brandModel || "Vehículo",
      color,
      vehicleType,
    });
    setName("");
    setPhone("");
    setNotes("");
    setPlate("");
    setBrandModel("");
    setColor("");
    setNewOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">Clientes</h1>
          <p className="text-[13px]" style={{ color: "var(--texto-3)" }}>
            {state.customers.length} clientes registrados · historial de visitas y contacto directo.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: "var(--texto-3)" }}>
              <BoxikIcon name="buscar" size={16} />
            </span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nombre, teléfono o patente"
              className="input-boxik w-full pl-9"
            />
          </div>
          <Button onClick={() => setNewOpen(true)}>
            <BoxikIcon name="mas" size={16} />
            Nuevo cliente
          </Button>
        </div>
      </div>

      {rows.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            title="Sin clientes para mostrar"
            description="Agregá tu primer cliente o limpiá el buscador para ver toda la base."
            actionLabel="Nuevo cliente"
            onAction={() => setNewOpen(true)}
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr style={{ backgroundColor: "var(--superficie-sutil)" }}>
                  <th className="text-left text-[12px] font-medium px-4 h-10" style={{ color: "var(--texto-3)" }}>
                    Cliente
                  </th>
                  <th className="text-left text-[12px] font-medium px-4 h-10" style={{ color: "var(--texto-3)" }}>
                    Vehículos
                  </th>
                  <th className="text-right text-[12px] font-medium px-4 h-10" style={{ color: "var(--texto-3)" }}>
                    Visitas
                  </th>
                  <th className="text-left text-[12px] font-medium px-4 h-10" style={{ color: "var(--texto-3)" }}>
                    Última visita
                  </th>
                  <th className="text-right text-[12px] font-medium px-4 h-10" style={{ color: "var(--texto-3)" }}>
                    Gasto acum.
                  </th>
                  <th className="text-right text-[12px] font-medium px-4 h-10" style={{ color: "var(--texto-3)" }}>
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ customer, metrics }) => (
                  <tr
                    key={customer.id}
                    onClick={() => setSelectedId(customer.id)}
                    className="border-t hover:bg-black/[0.02] cursor-pointer"
                    style={{ borderColor: "var(--borde)" }}
                  >
                    <td className="px-4 h-14">
                      <div className="font-medium text-[14px]">{customer.name}</div>
                      <div className="text-[12px] font-mono-data" style={{ color: "var(--texto-3)" }}>
                        {customer.phone}
                      </div>
                    </td>
                    <td className="px-4 h-14">
                      <div className="flex flex-wrap gap-1.5">
                        {metrics.vehicles.map((v) => (
                          <span
                            key={v.id}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] text-[12px]"
                            style={{ backgroundColor: "var(--superficie-sutil)", border: "1px solid var(--borde)" }}
                          >
                            <span className="patente">{v.plate}</span>
                            <span style={{ color: "var(--texto-3)" }}>{v.brandModel}</span>
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 h-14 text-right num-tabular">{metrics.visitsCount}</td>
                    <td className="px-4 h-14 text-[13px]" style={{ color: "var(--texto-2)" }}>
                      {metrics.visitsCount > 0 ? `hace ${metrics.daysSinceLastVisit} días` : "Sin visitas"}
                    </td>
                    <td className="px-4 h-14 text-right font-semibold num-tabular">
                      {formatARS(metrics.totalSpent)}
                    </td>
                    <td className="px-4 h-14 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            openNewAppointment({
                              customerId: customer.id,
                              vehicleId: metrics.primaryVehicle?.id,
                            })
                          }
                        >
                          Turno
                        </Button>
                        <button
                          type="button"
                          onClick={() => openWhatsappModal({ customerId: customer.id })}
                          title="Enviar WhatsApp"
                          className="w-8 h-8 rounded-[6px] inline-flex items-center justify-center cursor-pointer hover:bg-black/5"
                          style={{ color: "var(--acero)" }}
                        >
                          <BoxikIcon name="mensaje" size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden divide-y" style={{ borderColor: "var(--borde)" }}>
            {rows.map(({ customer, metrics }) => (
              <div
                key={customer.id}
                onClick={() => setSelectedId(customer.id)}
                className="p-4 space-y-2 cursor-pointer"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-semibold text-[15px]">{customer.name}</div>
                    <div className="text-[12px] font-mono-data" style={{ color: "var(--texto-3)" }}>
                      {customer.phone}
                    </div>
                  </div>
                  <span className="font-semibold text-[14px] num-tabular">
                    {formatARS(metrics.totalSpent)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {metrics.vehicles.map((v) => (
                    <span
                      key={v.id}
                      className="px-2 py-0.5 rounded-[6px] text-[12px] patente"
                      style={{ backgroundColor: "var(--superficie-sutil)" }}
                    >
                      {v.plate} · {v.brandModel}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal nuevo cliente */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="Nuevo cliente y vehículo"
        footer={
          <>
            <Button variant="secondary" onClick={() => setNewOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="form-nuevo-cliente">
              Guardar cliente
            </Button>
          </>
        }
      >
        <form id="form-nuevo-cliente" onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium mb-1">Nombre completo</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="María González"
              className="input-boxik w-full"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium mb-1">Teléfono / WhatsApp</label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="11 5544 3322"
              className="input-boxik w-full"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium mb-1">Patente</label>
              <input
                type="text"
                required
                value={plate}
                onChange={(e) => setPlate(e.target.value.toUpperCase())}
                placeholder="AB 123 CD"
                className="input-boxik w-full patente"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium mb-1">Tipo</label>
              <select
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                className="input-boxik w-full"
              >
                <option value="Auto">Auto</option>
                <option value="SUV">SUV</option>
                <option value="Pick-up">Pick-up</option>
                <option value="Utilitario">Utilitario</option>
                <option value="Moto">Moto</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium mb-1">Marca y modelo</label>
              <input
                type="text"
                value={brandModel}
                onChange={(e) => setBrandModel(e.target.value)}
                placeholder="Toyota Corolla"
                className="input-boxik w-full"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium mb-1">Color (opcional)</label>
              <input
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="Gris"
                className="input-boxik w-full"
              />
            </div>
          </div>
          <div>
            <label className="block text-[13px] font-medium mb-1">Nota interna (opcional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Prefiere turnos a la mañana."
              className="input-boxik w-full"
            />
          </div>
        </form>
      </Modal>

      {/* Modal ficha de cliente */}
      {selectedCustomer && selectedMetrics && (
        <Modal
          open
          onClose={() => setSelectedId(null)}
          title={selectedCustomer.name}
          wide
          footer={
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  openWhatsappModal({ customerId: selectedCustomer.id });
                  setSelectedId(null);
                }}
              >
                <BoxikIcon name="mensaje" size={16} />
                Abrir en WhatsApp
              </Button>
              <Button
                onClick={() => {
                  openNewAppointment({
                    customerId: selectedCustomer.id,
                    vehicleId: selectedMetrics.primaryVehicle?.id,
                  });
                  setSelectedId(null);
                }}
              >
                Nuevo turno
              </Button>
            </>
          }
        >
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 rounded-[10px] border" style={{ borderColor: "var(--borde)" }}>
                <div className="text-[11px]" style={{ color: "var(--texto-3)" }}>Última visita</div>
                <div className="font-semibold text-[16px] mt-0.5">
                  {selectedMetrics.visitsCount > 0 ? `${selectedMetrics.daysSinceLastVisit} días` : "—"}
                </div>
              </div>
              <div className="p-3 rounded-[10px] border" style={{ borderColor: "var(--borde)" }}>
                <div className="text-[11px]" style={{ color: "var(--texto-3)" }}>Servicios</div>
                <div className="font-semibold text-[16px] num-tabular mt-0.5">
                  {selectedMetrics.visitsCount}
                </div>
              </div>
              <div className="p-3 rounded-[10px] border" style={{ borderColor: "var(--borde)" }}>
                <div className="text-[11px]" style={{ color: "var(--texto-3)" }}>Gasto acum.</div>
                <div className="font-semibold text-[16px] num-tabular mt-0.5">
                  {formatARS(selectedMetrics.totalSpent)}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-semibold mb-1.5" style={{ color: "var(--texto-3)" }}>
                Nota interna
              </label>
              <input
                type="text"
                value={selectedCustomer.notes || ""}
                onChange={(e) =>
                  updateCustomer(selectedCustomer.id, { notes: e.target.value })
                }
                placeholder="Agregar preferencia o nota del cliente..."
                className="input-boxik w-full"
              />
            </div>

            <div>
              <div className="text-[12px] font-semibold mb-2" style={{ color: "var(--texto-3)" }}>
                Vehículos ({selectedMetrics.vehicles.length})
              </div>
              <div className="space-y-2">
                {selectedMetrics.vehicles.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center justify-between p-3 rounded-[8px] border"
                    style={{ borderColor: "var(--borde)" }}
                  >
                    <div>
                      <span className="patente text-[14px] font-semibold">{v.plate}</span>
                      <span className="ml-2 text-[13px]">{v.brandModel} · {v.color}</span>
                    </div>
                    <span className="text-[12px]" style={{ color: "var(--texto-3)" }}>
                      {v.vehicleType}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[12px] font-semibold mb-2" style={{ color: "var(--texto-3)" }}>
                Historial de visitas ({selectedHistory.length})
              </div>
              <div className="divide-y rounded-[8px] border" style={{ borderColor: "var(--borde)" }}>
                {selectedHistory.map((h) => {
                  const washer = state.team.find((t) => t.id === h.washedById);
                  return (
                    <div key={h.id} className="flex items-center justify-between px-3 py-2.5 text-[13px]">
                      <div>
                        <span className="font-mono-data mr-2" style={{ color: "var(--texto-3)" }}>
                          {formatDateShortES(h.scheduledDate)}
                        </span>
                        <span className="font-medium">{h.serviceSummary}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span style={{ color: "var(--texto-3)" }}>{washer?.name || "—"}</span>
                        <span className="font-semibold num-tabular">{formatARS(h.totalPrice)}</span>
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
