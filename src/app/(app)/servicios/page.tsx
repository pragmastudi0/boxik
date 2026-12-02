"use client";

import React, { useState } from "react";
import { BoxikIcon } from "@/components/brand/BoxikIcons";
import { Button, Card, Modal } from "@/components/ui/Primitives";
import { useBoxik } from "@/lib/store";
import { formatARS } from "@/lib/utils";
import type { ServiceItem } from "@/types/boxik";

export default function ServiciosPage() {
  const { state, upsertService, toggleServiceActive } = useBoxik();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Lavado");
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [priceArs, setPriceArs] = useState(22000);

  const openNew = () => {
    setEditing(null);
    setName("");
    setCategory("Lavado");
    setDurationMinutes(45);
    setPriceArs(22000);
    setModalOpen(true);
  };

  const openEdit = (s: ServiceItem) => {
    setEditing(s);
    setName(s.name);
    setCategory(s.category);
    setDurationMinutes(s.durationMinutes);
    setPriceArs(s.priceArs);
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    upsertService({
      id: editing?.id,
      name: name.trim(),
      category,
      durationMinutes: Number(durationMinutes),
      priceArs: Number(priceArs),
      active: editing ? editing.active : true,
    });
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">Servicios</h1>
          <p className="text-[13px]" style={{ color: "var(--texto-3)" }}>
            Catálogo de servicios, duraciones estimadas y precios actualizados.
          </p>
        </div>
        <Button onClick={openNew}>
          <BoxikIcon name="mas" size={16} />
          Nuevo servicio
        </Button>
      </div>

      <Card className="overflow-hidden">
        <div className="divide-y" style={{ borderColor: "var(--borde)" }}>
          {state.services.map((srv) => (
            <div
              key={srv.id}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[15px]">{srv.name}</span>
                  {!srv.active && (
                    <span className="text-[11px] px-2 py-0.5 rounded bg-black/5" style={{ color: "var(--texto-3)" }}>
                      Pausado
                    </span>
                  )}
                </div>
                <div className="text-[12px]" style={{ color: "var(--texto-3)" }}>
                  {srv.category} · {srv.durationMinutes} min
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="font-display text-[18px] num-tabular">
                  {formatARS(srv.priceArs)}
                </span>
                <Button variant="secondary" size="sm" onClick={() => openEdit(srv)}>
                  Editar
                </Button>
                <Button
                  variant="tertiary"
                  size="sm"
                  onClick={() => toggleServiceActive(srv.id)}
                >
                  {srv.active ? "Pausar" : "Activar"}
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Editar servicio" : "Nuevo servicio"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="form-servicio">
              Guardar servicio
            </Button>
          </>
        }
      >
        <form id="form-servicio" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium mb-1">Nombre del servicio</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Lavado completo + encerado"
              className="input-boxik w-full"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium mb-1">Categoría</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="input-boxik w-full"
            >
              <option value="Lavado">Lavado</option>
              <option value="Protección">Protección</option>
              <option value="Detailing">Detailing</option>
              <option value="Adicional">Adicional</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium mb-1">Duración (min)</label>
              <input
                type="number"
                min={15}
                step={15}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="input-boxik w-full num-tabular"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium mb-1">Precio (ARS)</label>
              <input
                type="number"
                min={0}
                value={priceArs}
                onChange={(e) => setPriceArs(Number(e.target.value))}
                className="input-boxik w-full num-tabular"
              />
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
