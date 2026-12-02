"use client";

import React, { useMemo, useState } from "react";
import { BoxikIcon } from "@/components/brand/BoxikIcons";
import { Button, Card, Modal } from "@/components/ui/Primitives";
import { useBoxik } from "@/lib/store";
import { formatARS } from "@/lib/utils";
import type { TeamMember, TeamRole } from "@/types/boxik";

const ROLE_LABELS: Record<TeamRole, string> = {
  owner: "Dueño",
  admin: "Administrador",
  manager: "Encargado",
  washer: "Lavador / Detailing",
};

export default function EquipoPage() {
  const { state, upsertTeamMember, toggleTeamActive } = useBoxik();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [name, setName] = useState("");
  const [role, setRole] = useState<TeamRole>("washer");
  const [phone, setPhone] = useState("");

  const memberMetrics = useMemo(() => {
    return state.team.map((m) => {
      const handled = state.appointments.filter(
        (a) =>
          a.status !== "cancelado" &&
          (a.washedById === m.id || a.receivedById === m.id)
      );
      const revenue = handled.reduce((acc, a) => acc + a.totalPrice, 0);
      return { member: m, count: handled.length, revenue };
    });
  }, [state.team, state.appointments]);

  const openNew = () => {
    setEditing(null);
    setName("");
    setRole("washer");
    setPhone("");
    setModalOpen(true);
  };

  const openEdit = (m: TeamMember) => {
    setEditing(m);
    setName(m.name);
    setRole(m.role);
    setPhone(m.phone);
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const initials = name
      .trim()
      .split(" ")
      .map((p) => p[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);

    upsertTeamMember({
      id: editing?.id,
      name: name.trim(),
      initials: initials || "BX",
      role,
      phone: phone.trim(),
      active: editing ? editing.active : true,
    });
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">Equipo</h1>
          <p className="text-[13px]" style={{ color: "var(--texto-3)" }}>
            Personal del lavadero, roles y autos atendidos por cada integrante.
          </p>
        </div>
        <Button onClick={openNew}>
          <BoxikIcon name="mas" size={16} />
          Sumar integrante
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {memberMetrics.map(({ member, count, revenue }) => (
          <Card key={member.id} className="p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="w-11 h-11 rounded-[10px] flex items-center justify-center font-semibold text-[14px]"
                  style={{
                    backgroundColor: "var(--marca-espacio)",
                    color: "var(--marca-espacio-texto)",
                  }}
                >
                  {member.initials}
                </div>
                <div>
                  <div className="font-semibold text-[15px]">{member.name}</div>
                  <div className="text-[12px]" style={{ color: "var(--texto-3)" }}>
                    {ROLE_LABELS[member.role]}
                  </div>
                </div>
              </div>
              {!member.active && (
                <span className="text-[11px] px-2 py-0.5 rounded bg-black/5" style={{ color: "var(--texto-3)" }}>
                  Inactivo
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 p-3 rounded-[8px]" style={{ backgroundColor: "var(--superficie-sutil)" }}>
              <div>
                <div className="text-[11px]" style={{ color: "var(--texto-3)" }}>
                  Autos atendidos
                </div>
                <div className="font-display text-[20px] num-tabular">{count}</div>
              </div>
              <div>
                <div className="text-[11px]" style={{ color: "var(--texto-3)" }}>
                  Producción
                </div>
                <div className="font-display text-[20px] num-tabular">
                  {formatARS(revenue)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1 text-[12px]">
              <span className="font-mono-data" style={{ color: "var(--texto-3)" }}>
                {member.phone || "Sin teléfono"}
              </span>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => openEdit(member)}>
                  Editar
                </Button>
                <Button
                  variant="tertiary"
                  size="sm"
                  onClick={() => toggleTeamActive(member.id)}
                >
                  {member.active ? "Desactivar" : "Activar"}
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Editar integrante" : "Nuevo integrante"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="form-equipo">
              Guardar integrante
            </Button>
          </>
        }
      >
        <form id="form-equipo" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium mb-1">Nombre</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Lucas S."
              className="input-boxik w-full"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium mb-1">Rol</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as TeamRole)}
              className="input-boxik w-full"
            >
              {Object.entries(ROLE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[13px] font-medium mb-1">Teléfono</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="11 5501 4455"
              className="input-boxik w-full"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
