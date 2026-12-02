"use client";

import React, { useState } from "react";
import { BoxikIcon } from "@/components/brand/BoxikIcons";
import { Button, Card } from "@/components/ui/Primitives";
import { useBoxik } from "@/lib/store";
import { validateWorkspaceColor } from "@/lib/utils";

const PRESET_COLORS = [
  { name: "Verde Parque", hex: "#2F7D6D" },
  { name: "Acero Boxik", hex: "#3A5263" },
  { name: "Azul Taller", hex: "#1E40AF" },
  { name: "Bordó", hex: "#7F1D1D" },
  { name: "Grafito", hex: "#2A3138" },
];

export default function AjustesPage() {
  const {
    state,
    theme,
    setTheme,
    supabaseReady,
    updateWorkspace,
    upsertBox,
    updateTemplate,
    resetDemoData,
  } = useBoxik();

  const [wsName, setWsName] = useState(state.workspace.name);
  const [wsBranch, setWsBranch] = useState(state.workspace.branch);
  const [wsAddress, setWsAddress] = useState(state.workspace.address);
  const [wsPhone, setWsPhone] = useState(state.workspace.phone);
  const [wsColor, setWsColor] = useState(state.workspace.brandColor);
  const [colorError, setColorError] = useState("");

  const [newBoxName, setNewBoxName] = useState("");
  const [newBoxCat, setNewBoxCat] = useState("Lavado");

  const handleSaveWorkspace = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateWorkspaceColor(wsColor);
    if (!check.valid) {
      setColorError(check.reason || "Color inválido.");
      return;
    }
    setColorError("");
    const initials = wsName
      .trim()
      .split(" ")
      .map((w) => w[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);

    updateWorkspace({
      name: wsName.trim(),
      branch: wsBranch.trim(),
      address: wsAddress.trim(),
      phone: wsPhone.trim(),
      brandColor: wsColor,
      initials: initials || "BX",
    });
  };

  const handleAddBox = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBoxName.trim()) return;
    upsertBox({
      name: newBoxName.trim(),
      category: newBoxCat,
      sortOrder: state.boxes.length + 1,
      active: true,
    });
    setNewBoxName("");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[24px] leading-[32px]">Ajustes</h1>
        <p className="text-[13px]" style={{ color: "var(--texto-3)" }}>
          Identidad del espacio, boxes, plantillas de WhatsApp y preferencias de pantalla.
        </p>
      </div>

      {/* Workspace y color */}
      <Card className="p-5 md:p-6">
        <h2 className="text-[16px] font-semibold mb-4">Tu espacio (workspace)</h2>
        <form onSubmit={handleSaveWorkspace} className="space-y-4 max-w-[640px]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[13px] font-medium mb-1">Nombre comercial</label>
              <input
                type="text"
                value={wsName}
                onChange={(e) => setWsName(e.target.value)}
                className="input-boxik w-full"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium mb-1">Sede</label>
              <input
                type="text"
                value={wsBranch}
                onChange={(e) => setWsBranch(e.target.value)}
                className="input-boxik w-full"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium mb-1">Dirección</label>
              <input
                type="text"
                value={wsAddress}
                onChange={(e) => setWsAddress(e.target.value)}
                className="input-boxik w-full"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium mb-1">WhatsApp del lavadero</label>
              <input
                type="tel"
                value={wsPhone}
                onChange={(e) => setWsPhone(e.target.value)}
                className="input-boxik w-full"
              />
            </div>
          </div>

          <div>
            <label className="block text-[13px] font-medium mb-1.5">
              Color del espacio (se aplica al menú activo y avatar; bloquea tonos cercanos al naranja de Boxik)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {PRESET_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => {
                    setWsColor(c.hex);
                    setColorError("");
                  }}
                  className="h-9 px-3 rounded-[8px] border flex items-center gap-2 text-[12px] font-medium cursor-pointer"
                  style={{
                    borderColor: wsColor === c.hex ? "var(--texto)" : "var(--borde-campo)",
                  }}
                >
                  <span className="w-3.5 h-3.5 rounded-[3px]" style={{ backgroundColor: c.hex }} />
                  {c.name}
                </button>
              ))}
              <input
                type="text"
                value={wsColor}
                onChange={(e) => setWsColor(e.target.value)}
                className="input-boxik w-28 font-mono-data"
                placeholder="#3A5263"
              />
            </div>
            {colorError && (
              <p className="mt-1.5 text-[12px]" style={{ color: "var(--cancelado)" }}>
                {colorError}
              </p>
            )}
          </div>

          <Button type="submit">Guardar cambios</Button>
        </form>
      </Card>

      {/* Boxes */}
      <Card className="p-5 md:p-6 space-y-4">
        <h2 className="text-[16px] font-semibold">Boxes del lavadero</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {state.boxes.map((box) => (
            <div
              key={box.id}
              className="p-3.5 rounded-[10px] border flex items-center justify-between"
              style={{ borderColor: "var(--borde)" }}
            >
              <div>
                <div className="font-semibold text-[14px]">{box.name}</div>
                <div className="text-[12px]" style={{ color: "var(--texto-3)" }}>
                  {box.category}
                </div>
              </div>
              <button
                type="button"
                onClick={() => upsertBox({ ...box, active: !box.active })}
                className="text-[12px] font-medium px-2.5 py-1 rounded-[6px] border cursor-pointer"
                style={{ borderColor: "var(--borde-campo)" }}
              >
                {box.active ? "Activo" : "Inactivo"}
              </button>
            </div>
          ))}
        </div>
        <form onSubmit={handleAddBox} className="flex flex-wrap items-center gap-2 max-w-[500px]">
          <input
            type="text"
            value={newBoxName}
            onChange={(e) => setNewBoxName(e.target.value)}
            placeholder="Box 5"
            className="input-boxik flex-1 min-w-[140px]"
          />
          <select
            value={newBoxCat}
            onChange={(e) => setNewBoxCat(e.target.value)}
            className="input-boxik w-36"
          >
            <option value="Lavado">Lavado</option>
            <option value="Detailing">Detailing</option>
            <option value="Secado">Secado</option>
          </select>
          <Button type="submit" variant="secondary">
            <BoxikIcon name="mas" size={16} />
            Agregar box
          </Button>
        </form>
      </Card>

      {/* Plantillas WhatsApp */}
      <Card className="p-5 md:p-6 space-y-4">
        <div>
          <h2 className="text-[16px] font-semibold">Plantillas de WhatsApp (wa.me/)</h2>
          <p className="text-[12px]" style={{ color: "var(--texto-3)" }}>
            Variables disponibles: <code className="font-mono-data">{"{nombre}"}</code>,{" "}
            <code className="font-mono-data">{"{vehiculo}"}</code>,{" "}
            <code className="font-mono-data">{"{patente}"}</code>,{" "}
            <code className="font-mono-data">{"{horario}"}</code>,{" "}
            <code className="font-mono-data">{"{servicio}"}</code>,{" "}
            <code className="font-mono-data">{"{lavadero}"}</code>.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {state.templates.map((tpl) => (
            <div key={tpl.id} className="space-y-1.5">
              <label className="block text-[13px] font-medium">{tpl.label}</label>
              <textarea
                rows={3}
                value={tpl.body}
                onChange={(e) => updateTemplate(tpl.id, e.target.value)}
                className="w-full p-3 rounded-[8px] border text-[13px]"
                style={{
                  backgroundColor: "var(--superficie)",
                  borderColor: "var(--borde-campo)",
                  color: "var(--texto)",
                }}
              />
            </div>
          ))}
        </div>
      </Card>

      {/* Apariencia y sistema */}
      <Card className="p-5 md:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="font-semibold text-[15px]">Tema y entorno</div>
          <div className="text-[13px]" style={{ color: "var(--texto-3)" }}>
            Conexión Supabase:{" "}
            <strong>
              {supabaseReady ? "Configurada (.env.local)" : "Modo Demo Local activo"}
            </strong>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={() => setTheme(theme === "claro" ? "oscuro" : "claro")}
          >
            <BoxikIcon name={theme === "claro" ? "luna" : "sol"} size={16} />
            {theme === "claro" ? "Usar modo oscuro" : "Usar modo claro"}
          </Button>
          <Button variant="secondary" onClick={resetDemoData}>
            Restaurar datos demo
          </Button>
        </div>
      </Card>
    </div>
  );
}
