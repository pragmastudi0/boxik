import { describe, expect, it } from "vitest";
import manual from "../../../../docs/MANUAL_DE_USUARIO.md?raw";
import { computePopoverPosition, sheetSide } from "../dom";
import { slugify } from "../manual-markdown";
import {
  SETUP_TASKS,
  parseSetupStatus,
  summarize,
  visibleTasks,
} from "../setup-tasks";

describe("posición del globo", () => {
  const viewports = [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ];
  const popover = { width: 300, height: 220 };

  it("nunca sale del viewport, esté donde esté el elemento", () => {
    for (const vp of viewports) {
      const pop = {
        width: Math.min(popover.width, vp.width - 24),
        height: popover.height,
      };
      for (let top = -200; top <= vp.height + 200; top += 37) {
        for (let left = -100; left <= vp.width + 100; left += 53) {
          for (const size of [
            { width: 40, height: 40 },
            { width: vp.width, height: 60 },
            { width: 200, height: vp.height },
          ]) {
            const pos = computePopoverPosition(
              { top, left, ...size },
              pop,
              vp,
              "auto",
            );
            expect(pos.top).toBeGreaterThanOrEqual(12);
            expect(pos.left).toBeGreaterThanOrEqual(12);
            expect(pos.top + pop.height).toBeLessThanOrEqual(vp.height - 12);
            expect(pos.left + pop.width).toBeLessThanOrEqual(vp.width - 12);
          }
        }
      }
    }
  });

  it("prefiere abajo y cambia de lado cuando no entra", () => {
    const vp = { width: 1280, height: 800 };
    expect(
      computePopoverPosition(
        { top: 100, left: 500, width: 120, height: 40 },
        popover,
        vp,
      ).placement,
    ).toBe("bottom");
    expect(
      computePopoverPosition(
        { top: 700, left: 500, width: 120, height: 40 },
        popover,
        vp,
      ).placement,
    ).toBe("top");
  });

  it("sin elemento, centra el globo", () => {
    const pos = computePopoverPosition(null, popover, {
      width: 1000,
      height: 800,
    });
    expect(pos.left).toBe(350);
    expect(pos.top).toBe(290);
  });

  it("en celular el panel va del lado opuesto al elemento", () => {
    expect(sheetSide({ top: 80, left: 0, width: 300, height: 40 }, 800)).toBe(
      "bottom",
    );
    expect(sheetSide({ top: 740, left: 0, width: 300, height: 60 }, 800)).toBe(
      "top",
    );
    expect(sheetSide(null, 800)).toBe("bottom");
  });
});

describe("puesta en marcha", () => {
  const all = () => true;

  it("lee solo indicadores booleanos conocidos", () => {
    const status = parseSetupStatus({
      boxes: true,
      services: "si",
      extra: true,
    });
    expect(status.boxes).toBe(true);
    expect(status.services).toBe(false);
    expect(Object.keys(status).sort()).toEqual(
      SETUP_TASKS.map((t) => t.flag).sort(),
    );
    expect(parseSetupStatus(null).boxes).toBe(false);
  });

  it("separa indispensables, recomendadas y opcionales", () => {
    const tiers = new Set(SETUP_TASKS.map((t) => t.tier));
    expect([...tiers].sort()).toEqual(["essential", "optional", "recommended"]);
    expect(
      SETUP_TASKS.filter((t) => t.tier === "optional").map((t) => t.flag),
    ).toEqual(["employees", "team"]);
  });

  it("el lavadero queda listo sin empleados ni equipo", () => {
    const status = parseSetupStatus({
      business_profile: true,
      business_hours: true,
      boxes: true,
      services: true,
      customers: true,
      appointments: true,
    });
    const s = summarize(SETUP_TASKS, status);
    expect(s.essentialsDone).toBe(true);
    expect(s.done).toBe(6);
    expect(s.total).toBe(10);
  });

  it("cuenta lo pendiente con datos reales", () => {
    const s = summarize(SETUP_TASKS, parseSetupStatus({ boxes: true }));
    expect(s.essentialsDone).toBe(false);
    expect(s.essentialsPending).toBe(5);
    expect(s.percent).toBe(10);
  });

  it("muestra solo las tareas que la persona puede hacer", () => {
    const admin = new Set([
      "workspace.settings.manage",
      "availability.manage",
      "services.manage",
      "customers.write",
      "appointments.create",
      "employees.manage",
      "members.invite",
    ]);
    const flags = visibleTasks((p) => admin.has(p)).map((t) => t.flag);
    expect(flags).not.toContain("cash");
    expect(flags).not.toContain("payment_methods");
    expect(visibleTasks(all)).toHaveLength(SETUP_TASKS.length);
  });
});

describe("manual dentro de la app", () => {
  it("cada enlace interno del manual apunta a un título existente", () => {
    const headings = new Set(
      [...manual.matchAll(/^#{2,4}\s+(.*)$/gm)].map((m) => slugify(m[1] ?? "")),
    );
    const anchors = [...manual.matchAll(/\]\(#([^)]+)\)/g)].map((m) => m[1]);
    expect(anchors.length).toBeGreaterThan(5);
    for (const a of anchors) {
      expect(headings.has(a ?? "")).toBe(true);
    }
  });
});
