"use client";

import React, { useMemo, useState } from "react";
import { BoxikIcon } from "@/components/brand/BoxikIcons";
import { Button, Modal } from "@/components/ui/Primitives";
import { useBoxik } from "@/lib/store";
import {
  buildWaMeUrl,
  formatARS,
  formatPlate,
  getQuarterHourSlots,
  interpolateWhatsappMessage,
  PAYMENT_METHOD_LABELS,
} from "@/lib/utils";
import type { PaymentMethod } from "@/types/boxik";

export function GlobalModals() {
  return (
    <>
      <NewAppointmentModal />
      <ChargeModal />
      <WhatsappModal />
      <ToastContainer />
    </>
  );
}

function ToastContainer() {
  const { toasts, dismissToast } = useBoxik();
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed z-[60] top-4 left-4 right-4 md:top-auto md:bottom-5 md:left-6 md:right-auto flex flex-col gap-2 max-w-[380px] pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-[8px] text-[13px] font-medium"
          style={{
            backgroundColor: "#101418",
            color: "#F5F6F6",
            boxShadow: "var(--sombra)",
            border: "1px solid rgba(245,246,246,0.12)",
          }}
        >
          <span
            className="w-2 h-2 rounded-[2px] shrink-0"
            style={{
              backgroundColor:
                t.tone === "error"
                  ? "#EF4444"
                  : t.tone === "ok"
                  ? "#22C55E"
                  : "#FF5A1F",
            }}
          />
          <span className="flex-1">{t.message}</span>
          {t.undo && (
            <button
              type="button"
              onClick={() => {
                t.undo?.();
                dismissToast(t.id);
              }}
              className="text-[12px] font-semibold underline cursor-pointer"
              style={{ color: "#FF5A1F" }}
            >
              Deshacer
            </button>
          )}
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Cerrar aviso"
            className="opacity-65 hover:opacity-100 cursor-pointer"
          >
            <BoxikIcon name="cerrar" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

function NewAppointmentModal() {
  const { newAppointmentModalOpen, newAppointmentDefaults } = useBoxik();
  if (!newAppointmentModalOpen) return null;
  return (
    <NewAppointmentModalInner
      key={`${newAppointmentDefaults?.boxId || ""}-${newAppointmentDefaults?.scheduledDate || ""}-${newAppointmentDefaults?.startTime || ""}-${newAppointmentDefaults?.customerId || ""}`}
    />
  );
}

function NewAppointmentModalInner() {
  const {
    newAppointmentDefaults,
    closeNewAppointment,
    state,
    todayISO,
    createAppointment,
  } = useBoxik();

  const activeBoxes = useMemo(
    () => state.boxes.filter((b) => b.active).sort((a, b) => a.sortOrder - b.sortOrder),
    [state.boxes]
  );
  const activeServices = useMemo(
    () => state.services.filter((s) => s.active),
    [state.services]
  );
  const washers = useMemo(
    () => state.team.filter((m) => m.active && (m.role === "washer" || m.role === "manager")),
    [state.team]
  );

  const d = newAppointmentDefaults;
  const initialCustomer = d?.customerId || state.customers[0]?.id || "";
  const initialVehicles = state.vehicles.filter((v) => v.customerId === initialCustomer);

  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [customerId, setCustomerId] = useState(initialCustomer);
  const [vehicleId, setVehicleId] = useState(d?.vehicleId || initialVehicles[0]?.id || "");
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [newVehiclePlate, setNewVehiclePlate] = useState("");
  const [newVehicleModel, setNewVehicleModel] = useState("");
  const [newVehicleColor, setNewVehicleColor] = useState("");
  const [boxId, setBoxId] = useState(d?.boxId || activeBoxes[0]?.id || "");
  const [scheduledDate, setScheduledDate] = useState(d?.scheduledDate || todayISO);
  const [startTime, setStartTime] = useState(d?.startTime || "15:00");
  const [serviceIds, setServiceIds] = useState<string[]>(
    d?.serviceIds && d.serviceIds.length > 0
      ? d.serviceIds
      : activeServices[1]
      ? [activeServices[1].id]
      : activeServices[0]
      ? [activeServices[0].id]
      : []
  );
  const [washedById, setWashedById] = useState(d?.washedById || washers[0]?.id || "");
  const [observations, setObservations] = useState(d?.observations || "");
  const [error, setError] = useState("");

  const customerVehicles = useMemo(
    () => state.vehicles.filter((v) => v.customerId === customerId),
    [state.vehicles, customerId]
  );

  const effectiveVehicleId = customerVehicles.some((v) => v.id === vehicleId)
    ? vehicleId
    : customerVehicles[0]?.id || "";

  const occupiedSlots = useMemo(() => {
    return new Set(
      state.appointments
        .filter(
          (a) =>
            a.scheduledDate === scheduledDate &&
            a.boxId === boxId &&
            a.status !== "cancelado"
        )
        .map((a) => a.startTime)
    );
  }, [state.appointments, scheduledDate, boxId]);

  const timeSlots = useMemo(() => getQuarterHourSlots(8, 19), []);

  const selectedServices = activeServices.filter((s) => serviceIds.includes(s.id));
  const totalAmount = selectedServices.reduce((acc, s) => acc + s.priceArs, 0);
  const totalDuration = selectedServices.reduce((acc, s) => acc + s.durationMinutes, 0);

  const toggleService = (id: string) => {
    setServiceIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (serviceIds.length === 0) {
      setError("Elegí al menos un servicio para el turno.");
      return;
    }
    if (mode === "new") {
      if (!newCustomerName.trim() || !newVehiclePlate.trim()) {
        setError("Completá el nombre del cliente y la patente del vehículo.");
        return;
      }
    } else if (!customerId || !effectiveVehicleId) {
      setError("Seleccioná un cliente y un vehículo.");
      return;
    }

    createAppointment({
      boxId,
      scheduledDate,
      startTime,
      serviceIds,
      customerId: mode === "existing" ? customerId : undefined,
      vehicleId: mode === "existing" ? effectiveVehicleId : undefined,
      newCustomerName: mode === "new" ? newCustomerName : undefined,
      newCustomerPhone: mode === "new" ? newCustomerPhone : undefined,
      newVehiclePlate: mode === "new" ? formatPlate(newVehiclePlate) : undefined,
      newVehicleModel: mode === "new" ? newVehicleModel : undefined,
      newVehicleColor: mode === "new" ? newVehicleColor : undefined,
      washedById: washedById || undefined,
      observations: observations.trim() || undefined,
      status: "confirmado",
    });

    closeNewAppointment();
  };

  return (
    <Modal
      open
      onClose={closeNewAppointment}
      title="Nuevo turno"
      wide
      footer={
        <>
          <Button variant="secondary" type="button" onClick={closeNewAppointment}>
            Cancelar
          </Button>
          <Button type="submit" form="form-nuevo-turno">
            Confirmar turno
          </Button>
        </>
      }
    >
      <form id="form-nuevo-turno" onSubmit={handleSubmit} className="space-y-5">
        <div
          className="flex gap-2 p-1 rounded-[8px] border"
          style={{ borderColor: "var(--borde)", backgroundColor: "var(--superficie-sutil)" }}
        >
          <button
            type="button"
            onClick={() => setMode("existing")}
            className="flex-1 h-9 rounded-[6px] text-[13px] font-medium cursor-pointer transition-colors"
            style={{
              backgroundColor: mode === "existing" ? "var(--superficie)" : "transparent",
              color: mode === "existing" ? "var(--texto)" : "var(--texto-3)",
              boxShadow: mode === "existing" ? "0 1px 2px rgba(16,20,24,0.06)" : "none",
            }}
          >
            Cliente registrado
          </button>
          <button
            type="button"
            onClick={() => setMode("new")}
            className="flex-1 h-9 rounded-[6px] text-[13px] font-medium cursor-pointer transition-colors"
            style={{
              backgroundColor: mode === "new" ? "var(--superficie)" : "transparent",
              color: mode === "new" ? "var(--texto)" : "var(--texto-3)",
              boxShadow: mode === "new" ? "0 1px 2px rgba(16,20,24,0.06)" : "none",
            }}
          >
            Cliente y vehículo nuevo
          </button>
        </div>

        {mode === "existing" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[13px] font-medium mb-1.5" style={{ color: "var(--texto-2)" }}>
                Cliente
              </label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="input-boxik w-full"
              >
                {state.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.phone}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[13px] font-medium mb-1.5" style={{ color: "var(--texto-2)" }}>
                Vehículo
              </label>
              <select
                value={effectiveVehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                className="input-boxik w-full"
              >
                {customerVehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.plate} — {v.brandModel} ({v.color})
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[13px] font-medium mb-1.5" style={{ color: "var(--texto-2)" }}>
                Nombre del cliente
              </label>
              <input
                type="text"
                value={newCustomerName}
                onChange={(e) => setNewCustomerName(e.target.value)}
                placeholder="Ej. Martín R."
                className="input-boxik w-full"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium mb-1.5" style={{ color: "var(--texto-2)" }}>
                Teléfono / WhatsApp
              </label>
              <input
                type="tel"
                value={newCustomerPhone}
                onChange={(e) => setNewCustomerPhone(e.target.value)}
                placeholder="Ej. 11 5432 1098"
                className="input-boxik w-full"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium mb-1.5" style={{ color: "var(--texto-2)" }}>
                Patente
              </label>
              <input
                type="text"
                value={newVehiclePlate}
                onChange={(e) => setNewVehiclePlate(e.target.value.toUpperCase())}
                placeholder="AF 789 HJ"
                className="input-boxik w-full patente"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[13px] font-medium mb-1.5" style={{ color: "var(--texto-2)" }}>
                  Marca y modelo
                </label>
                <input
                  type="text"
                  value={newVehicleModel}
                  onChange={(e) => setNewVehicleModel(e.target.value)}
                  placeholder="Toyota Corolla"
                  className="input-boxik w-full"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium mb-1.5" style={{ color: "var(--texto-2)" }}>
                  Color (opcional)
                </label>
                <input
                  type="text"
                  value={newVehicleColor}
                  onChange={(e) => setNewVehicleColor(e.target.value)}
                  placeholder="Gris"
                  className="input-boxik w-full"
                />
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-[13px] font-medium mb-1.5" style={{ color: "var(--texto-2)" }}>
              Fecha
            </label>
            <input
              type="date"
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              className="input-boxik w-full"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium mb-1.5" style={{ color: "var(--texto-2)" }}>
              Box
            </label>
            <select
              value={boxId}
              onChange={(e) => setBoxId(e.target.value)}
              className="input-boxik w-full"
            >
              {activeBoxes.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} · {b.category}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[13px] font-medium mb-1.5" style={{ color: "var(--texto-2)" }}>
              Responsable (opcional)
            </label>
            <select
              value={washedById}
              onChange={(e) => setWashedById(e.target.value)}
              className="input-boxik w-full"
            >
              <option value="">Sin asignar</option>
              {washers.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-[13px] font-medium mb-1.5" style={{ color: "var(--texto-2)" }}>
            Horario disponible
          </label>
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-[132px] overflow-y-auto p-1">
            {timeSlots.map((slot) => {
              const busy = occupiedSlots.has(slot);
              const selected = startTime === slot;
              return (
                <button
                  key={slot}
                  type="button"
                  disabled={busy}
                  onClick={() => setStartTime(slot)}
                  className="h-9 rounded-[8px] border text-[13px] font-mono-data transition-colors cursor-pointer disabled:opacity-35 disabled:line-through disabled:cursor-not-allowed"
                  style={{
                    backgroundColor: selected ? "var(--accion)" : "var(--superficie)",
                    color: selected ? "var(--accion-texto)" : "var(--texto)",
                    borderColor: selected ? "var(--accion)" : "var(--borde-campo)",
                  }}
                >
                  {slot}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-[13px] font-medium" style={{ color: "var(--texto-2)" }}>
              Servicios
            </label>
            <span className="text-[12px] num-tabular" style={{ color: "var(--texto-3)" }}>
              {totalDuration} min · Total {formatARS(totalAmount)}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {activeServices.map((s) => {
              const checked = serviceIds.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggleService(s.id)}
                  className="flex items-center justify-between px-3 py-2.5 rounded-[8px] border text-left cursor-pointer transition-colors"
                  style={{
                    backgroundColor: checked ? "rgba(58, 82, 99, 0.08)" : "var(--superficie)",
                    borderColor: checked ? "var(--marca-espacio)" : "var(--borde-campo)",
                  }}
                >
                  <div>
                    <div className="text-[13px] font-medium">{s.name}</div>
                    <div className="text-[11px]" style={{ color: "var(--texto-3)" }}>
                      {s.category} · {s.durationMinutes} min
                    </div>
                  </div>
                  <span className="text-[13px] font-semibold num-tabular">
                    {formatARS(s.priceArs)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-[13px] font-medium mb-1.5" style={{ color: "var(--texto-2)" }}>
            Observaciones del vehículo (opcional)
          </label>
          <input
            type="text"
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
            placeholder="Ej. Rayón previo en puerta trasera derecha."
            className="input-boxik w-full"
          />
        </div>

        {error && (
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-[8px] text-[13px]"
            style={{ backgroundColor: "var(--cancelado-fondo)", color: "var(--cancelado)" }}
          >
            <BoxikIcon name="alerta" size={16} />
            <span>{error}</span>
          </div>
        )}
      </form>
    </Modal>
  );
}

function ChargeModal() {
  const { chargeAppointmentId, closeChargeModal, state, chargeAppointment } = useBoxik();
  const [method, setMethod] = useState<PaymentMethod>("transferencia");
  const [invoiced, setInvoiced] = useState(true);

  const appointment = state.appointments.find((a) => a.id === chargeAppointmentId);
  const customer = state.customers.find((c) => c.id === appointment?.customerId);
  const vehicle = state.vehicles.find((v) => v.id === appointment?.vehicleId);
  const services = state.services.filter((s) => appointment?.serviceIds.includes(s.id));

  if (!appointment) return null;

  const methods: PaymentMethod[] = [
    "efectivo",
    "transferencia",
    "debito",
    "credito",
    "qr",
  ];

  const handleConfirm = () => {
    chargeAppointment(appointment.id, method, invoiced);
    closeChargeModal();
  };

  return (
    <Modal
      open={Boolean(chargeAppointmentId)}
      onClose={closeChargeModal}
      title="Cobrar servicio"
      footer={
        <>
          <Button variant="secondary" onClick={closeChargeModal}>
            Cancelar
          </Button>
          <Button onClick={handleConfirm}>Registrar cobro</Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center justify-between pb-3 border-b" style={{ borderColor: "var(--borde)" }}>
          <div>
            <div className="patente text-[14px]">{vehicle?.plate || "SIN PATENTE"}</div>
            <div className="text-[13px]" style={{ color: "var(--texto-3)" }}>
              {customer?.name} · {vehicle?.brandModel}
            </div>
          </div>
          <span className="text-[12px] font-mono-data" style={{ color: "var(--texto-3)" }}>
            {appointment.startTime}
          </span>
        </div>

        <div
          className="rounded-[10px] border p-3.5 space-y-2"
          style={{ borderColor: "var(--borde)", backgroundColor: "var(--superficie-sutil)" }}
        >
          {services.length > 0 ? (
            services.map((s) => (
              <div key={s.id} className="flex items-center justify-between text-[13px]">
                <span>{s.name}</span>
                <span className="num-tabular font-medium">{formatARS(s.priceArs)}</span>
              </div>
            ))
          ) : (
            <div className="flex items-center justify-between text-[13px]">
              <span>{appointment.serviceSummary}</span>
              <span className="num-tabular font-medium">
                {formatARS(appointment.totalPrice)}
              </span>
            </div>
          )}
        </div>

        <div className="text-center py-2">
          <div
            className="text-[12px] uppercase tracking-wider font-semibold"
            style={{ color: "var(--texto-3)" }}
          >
            Total a cobrar
          </div>
          <div className="font-display text-[36px] leading-[42px] num-tabular mt-1">
            {formatARS(appointment.totalPrice)}
          </div>
        </div>

        <div>
          <label
            className="block text-[12px] font-semibold uppercase tracking-wider mb-2"
            style={{ color: "var(--texto-3)" }}
          >
            Medio de pago
          </label>
          <div className="grid grid-cols-2 gap-2">
            {methods.map((m) => {
              const active = method === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethod(m)}
                  className={`h-11 px-3 rounded-[8px] border text-[13px] font-medium cursor-pointer transition-colors ${
                    m === "qr" ? "col-span-2" : ""
                  }`}
                  style={{
                    backgroundColor: active ? "var(--accion)" : "var(--superficie)",
                    color: active ? "var(--accion-texto)" : "var(--texto)",
                    borderColor: active ? "var(--accion)" : "var(--borde-campo)",
                  }}
                >
                  {PAYMENT_METHOD_LABELS[m]}
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-[13px] cursor-pointer">
          <input
            type="checkbox"
            checked={invoiced}
            onChange={(e) => setInvoiced(e.target.checked)}
            className="w-4 h-4 accent-[#101418]"
          />
          <span>Emitir control de facturación (comprobante fiscal)</span>
        </label>
      </div>
    </Modal>
  );
}

function WhatsappModal() {
  const { whatsappTarget } = useBoxik();
  if (!whatsappTarget) return null;
  return (
    <WhatsappModalInner
      key={`${whatsappTarget.appointmentId || ""}-${whatsappTarget.customerId || ""}`}
    />
  );
}

function WhatsappModalInner() {
  const { whatsappTarget, closeWhatsappModal, state, updateLoyaltyStatus, notify } =
    useBoxik();

  const appointment = whatsappTarget?.appointmentId
    ? state.appointments.find((a) => a.id === whatsappTarget.appointmentId)
    : undefined;
  const customer = state.customers.find(
    (c) => c.id === (whatsappTarget?.customerId || appointment?.customerId)
  );
  const vehicle = appointment
    ? state.vehicles.find((v) => v.id === appointment.vehicleId)
    : state.vehicles.find((v) => v.customerId === customer?.id);

  const defaultAction =
    appointment?.status === "listo"
      ? "vehiculo_listo"
      : appointment?.status === "en_proceso" || appointment?.status === "recibido"
      ? "ingreso_vehiculo"
      : appointment
      ? "confirmar_turno"
      : "recuperar_cliente";

  const buildTextForAction = (actionKey: string) => {
    if (!customer) return "";
    const tpl =
      state.templates.find((t) => t.actionKey === actionKey) || state.templates[0];
    if (!tpl) return "";
    return interpolateWhatsappMessage(tpl.body, {
      nombre: customer.name.split(" ")[0],
      vehiculo: vehicle?.brandModel || "vehículo",
      patente: vehicle?.plate || "",
      horario: appointment?.startTime || "esta semana",
      servicio: appointment?.serviceSummary || "lavado",
      lavadero: state.workspace.name,
    });
  };

  const [selectedAction, setSelectedAction] = useState(defaultAction);
  const [messageText, setMessageText] = useState(() => buildTextForAction(defaultAction));

  if (!whatsappTarget || !customer) return null;

  const waUrl = buildWaMeUrl(customer.phone, messageText);

  const handleOpenWa = () => {
    window.open(waUrl, "_blank", "noopener,noreferrer");
    if (selectedAction === "recuperar_cliente") {
      updateLoyaltyStatus(customer.id, "contactado");
    } else {
      notify(`WhatsApp abierto para ${customer.name}.`, "info");
    }
    closeWhatsappModal();
  };

  return (
    <Modal
      open={Boolean(whatsappTarget)}
      onClose={closeWhatsappModal}
      title="Avisar por WhatsApp"
      footer={
        <>
          <Button variant="secondary" onClick={closeWhatsappModal}>
            Cerrar
          </Button>
          <Button onClick={handleOpenWa}>
            <BoxikIcon name="mensaje" size={16} />
            Abrir en WhatsApp
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div
          className="flex items-center justify-between pb-3 border-b"
          style={{ borderColor: "var(--borde)" }}
        >
          <div>
            <div className="font-semibold text-[15px]">{customer.name}</div>
            <div className="text-[13px] font-mono-data" style={{ color: "var(--texto-3)" }}>
              {customer.phone} · {vehicle?.plate || "Sin vehículo"}{" "}
              {vehicle ? `(${vehicle.brandModel})` : ""}
            </div>
          </div>
        </div>

        <div>
          <div
            className="text-[11px] font-semibold uppercase tracking-wider mb-2"
            style={{ color: "var(--texto-3)" }}
          >
            Elegí la acción
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {state.templates.map((tpl) => {
              const active = selectedAction === tpl.actionKey;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setSelectedAction(tpl.actionKey);
                    setMessageText(buildTextForAction(tpl.actionKey));
                  }}
                  className="px-3 py-2 rounded-[8px] border text-left text-[13px] font-medium cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? "var(--accion)" : "var(--superficie)",
                    color: active ? "var(--accion-texto)" : "var(--texto)",
                    borderColor: active ? "var(--accion)" : "var(--borde-campo)",
                  }}
                >
                  {tpl.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label
            className="block text-[12px] font-medium mb-1.5"
            style={{ color: "var(--texto-2)" }}
          >
            Mensaje prearmado — revisá o editá antes de enviar
          </label>
          <textarea
            rows={4}
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            className="w-full p-3 rounded-[8px] border text-[14px] leading-[20px]"
            style={{
              backgroundColor: "var(--superficie)",
              borderColor: "var(--borde-campo)",
              color: "var(--texto)",
            }}
          />
          <div
            className="mt-2 px-3 py-1.5 rounded-[6px] text-[11px] font-mono-data truncate"
            style={{
              backgroundColor: "var(--superficie-sutil)",
              color: "var(--texto-3)",
            }}
          >
            {waUrl}
          </div>
        </div>
      </div>
    </Modal>
  );
}
