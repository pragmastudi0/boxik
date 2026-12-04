import { describe, expect, it } from "vitest";
import { PLATFORM_TOUR } from "@/features/platform-admin/platform-tour";
import {
  greetingName,
  hasUpdate,
  isTourAvailable,
  resolveRoleProfile,
  resolveTour,
  resumeIndex,
  statusOf,
} from "../resolve";
import {
  GENERAL_TOUR_ID,
  MODULE_TOURS,
  getGeneralTour,
  moduleTourForPath,
} from "../tours";
import type { RoleProfile, TourContext, TourProgressRow } from "../types";

// Permisos de fábrica de cada rol (boxik.role_permissions)
const ROLE_PERMS: Record<Exclude<RoleProfile, "custom">, string[]> = {
  owner:
    "agenda.read,appointments.cancel,appointments.create,appointments.deliver,appointments.receive,appointments.schedule_exception,appointments.update,appointments.work,assignments.manage,audit.read,availability.manage,cash.operate,cash.read,crm.manage,crm.read,crm.settings.manage,customers.anonymize,customers.archive,customers.read,customers.write,dashboard.finance,dashboard.read,employees.manage,employees.read,expenses.manage,finance.reports,members.invite,members.manage,members.read,payment_methods.manage,payments.create,payments.void,productivity.read,refunds.create,roles.manage,services.manage,services.read,vehicles.archive,vehicles.read,vehicles.write,whatsapp.templates.manage,whatsapp.use,workspace.ownership.transfer,workspace.read,workspace.settings.manage".split(
      ",",
    ),
  admin:
    "agenda.read,appointments.cancel,appointments.create,appointments.deliver,appointments.receive,appointments.schedule_exception,appointments.update,appointments.work,assignments.manage,audit.read,availability.manage,cash.read,crm.manage,crm.read,crm.settings.manage,customers.archive,customers.read,customers.write,dashboard.read,employees.manage,employees.read,members.invite,members.manage,members.read,payments.create,productivity.read,services.manage,services.read,vehicles.archive,vehicles.read,vehicles.write,whatsapp.templates.manage,whatsapp.use,workspace.read,workspace.settings.manage".split(
      ",",
    ),
  receptionist:
    "agenda.read,appointments.cancel,appointments.create,appointments.deliver,appointments.receive,appointments.update,assignments.manage,crm.manage,crm.read,customers.read,customers.write,dashboard.read,employees.read,payments.create,services.read,vehicles.read,vehicles.write,whatsapp.use,workspace.read".split(
      ",",
    ),
  operator: [
    "appointments.work",
    "jobs.read_assigned",
    "services.read",
    "workspace.read",
  ],
  finance:
    "agenda.read,cash.operate,cash.read,customers.read,dashboard.finance,dashboard.read,employees.read,expenses.manage,finance.reports,payment_methods.manage,payments.create,payments.void,refunds.create,services.read,vehicles.read,workspace.read".split(
      ",",
    ),
};

function ctxFor(
  profile: Exclude<RoleProfile, "custom">,
  isMobile = false,
): TourContext {
  return {
    permissions: new Set(ROLE_PERMS[profile]),
    roleProfile: profile,
    isMobile,
  };
}

const progressRow: TourProgressRow = {
  tour_id: "module.agenda",
  tour_version: 1,
  status: "completed",
  last_step_id: null,
  last_step_index: 0,
  collapsed: false,
  started_at: null,
  completed_at: null,
  skipped_at: null,
};

function allSteps(ctx: TourContext) {
  return [getGeneralTour(ctx.roleProfile), ...MODULE_TOURS]
    .filter((t) => isTourAvailable(t, ctx))
    .flatMap((t) => resolveTour(t, ctx).steps);
}

describe("perfil de rol", () => {
  it("reconoce los roles de fábrica y trata el resto como personalizado", () => {
    expect(resolveRoleProfile("owner")).toBe("owner");
    expect(resolveRoleProfile("FINANCE")).toBe("finance");
    expect(resolveRoleProfile("encargado_turno")).toBe("custom");
    expect(resolveRoleProfile(null)).toBe("custom");
  });
});

describe("recorrido general por rol", () => {
  it("el del Dueño recorre la administración completa", () => {
    const ids = resolveTour(getGeneralTour("owner"), ctxFor("owner")).steps.map(
      (s) => s.id,
    );
    expect(ids).toEqual(
      expect.arrayContaining([
        "dashboard-ops",
        "dashboard-finance",
        "agenda-new",
        "services-new",
        "finance-cash",
        "crm-segments",
        "members-invite",
        "settings-business",
      ]),
    );
  });

  it("el del Operador es corto y no muestra finanzas ni datos de clientes", () => {
    const steps = allSteps(ctxFor("operator", true));
    const general = resolveTour(
      getGeneralTour("operator"),
      ctxFor("operator", true),
    );
    expect(general.steps.length).toBeLessThanOrEqual(4);
    expect(general.steps.map((s) => s.id)).toContain("jobs-list");
    for (const s of steps) {
      expect(s.target ?? "").not.toMatch(
        /^(finance|dashboard|customers|vehicles|crm|members|settings)/,
      );
      expect(`${s.title} ${s.body}`).not.toMatch(
        /cobr|caja|egreso|tel[eé]fono/i,
      );
    }
  });

  it("Recepción no ve caja y solo ve las acciones que su rol permite", () => {
    const ctx = ctxFor("receptionist");
    const steps = allSteps(ctx);
    expect(steps.some((s) => s.target === "finance-cash")).toBe(false);
    const board = steps.find((s) => s.id === "agenda-board");
    expect(board?.actions).toContain("Registrar un cobro.");
    expect(board?.actions).not.toContain("Iniciarlo y marcarlo listo.");
  });

  it("el Administrador no recibe pasos de apertura de caja ni resultados", () => {
    const steps = allSteps(ctxFor("admin"));
    const cash = steps.find((s) => s.id === "finance-cash");
    expect(cash?.body).toMatch(/la abren y la cierran el Dueño o Finanzas/i);
    expect(steps.some((s) => s.target === "dashboard-finance")).toBe(false);
  });

  it("Finanzas prioriza caja, cobros y egresos", () => {
    const ids = resolveTour(
      getGeneralTour("finance"),
      ctxFor("finance"),
    ).steps.map((s) => s.id);
    expect(ids.slice(0, 4)).toEqual([
      "intro",
      "finance-cash",
      "finance-actions",
      "finance-tabs",
    ]);
  });

  it("un rol personalizado ve solo lo que sus permisos permiten", () => {
    const ctx: TourContext = {
      permissions: new Set(["agenda.read", "customers.read", "workspace.read"]),
      roleProfile: "custom",
      isMobile: false,
    };
    const ids = resolveTour(getGeneralTour("custom"), ctx).steps.map(
      (s) => s.id,
    );
    expect(ids).toEqual([
      "intro",
      "nav",
      "agenda-board",
      "customers-search",
      "help",
    ]);
  });

  it("en el celular usa el objetivo móvil del menú", () => {
    const desktop = resolveTour(getGeneralTour("owner"), ctxFor("owner"));
    const mobile = resolveTour(getGeneralTour("owner"), ctxFor("owner", true));
    expect(desktop.steps.find((s) => s.id === "nav")?.target).toBe("shell-nav");
    expect(mobile.steps.find((s) => s.id === "nav")?.target).toBe(
      "shell-mobile-menu",
    );
  });
});

describe("recorridos por módulo", () => {
  it("cada módulo se ofrece solo con su permiso", () => {
    const op = ctxFor("operator");
    const available = MODULE_TOURS.filter((t) => isTourAvailable(t, op)).map(
      (t) => t.id,
    );
    // services.read es real en el rol: ve el catálogo, sin pasos de edición
    expect(available).toEqual(["module.services", "module.jobs"]);
    const services = MODULE_TOURS.find((t) => t.id === "module.services");
    if (!services) throw new Error("falta module.services");
    expect(resolveTour(services, op).steps.map((s) => s.id)).toEqual([
      "services-list",
    ]);
  });

  it("la ayuda contextual encuentra la guía de cada pantalla", () => {
    expect(moduleTourForPath("agenda")?.id).toBe("module.agenda");
    expect(moduleTourForPath("vehiculos")?.id).toBe("module.customers");
    expect(moduleTourForPath("")?.id).toBe("module.dashboard");
    expect(moduleTourForPath("ayuda")).toBeUndefined();
  });

  it("los identificadores de pasos son únicos dentro de cada recorrido", () => {
    for (const tour of [
      ...MODULE_TOURS,
      getGeneralTour("custom"),
      PLATFORM_TOUR,
    ]) {
      const ids = tour.steps.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("la guía de Agenda enseña el alta rápida, sin cargar clientes antes", () => {
    const agenda = MODULE_TOURS.find((t) => t.id === "module.agenda");
    if (!agenda) throw new Error("falta module.agenda");
    const recep = resolveTour(agenda, ctxFor("receptionist"));
    const ids = recep.steps.map((s) => s.id);
    const order = [
      "appointment-search",
      "appointment-customer",
      "appointment-services",
      "appointment-schedule",
      "appointment-submit",
    ].map((id) => ids.indexOf(id));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(
      recep.steps.find((s) => s.id === "appointment-customer")?.actions,
    ).toContain("Registrar un cliente nuevo con su vehículo.");

    const texts = [agenda, getGeneralTour("owner")]
      .flatMap((t) => resolveTour(t, ctxFor("owner")).steps)
      .map((s) => `${s.title} ${s.body}`);
    for (const t of texts) {
      expect(t).not.toMatch(/cargados antes|registralo antes/i);
    }
    // Quien ya completó la guía ve que hay novedades
    expect(hasUpdate(agenda, { ...progressRow, tour_id: agenda.id })).toBe(
      true,
    );

    // Sin permiso de alta, no se promete
    const custom: TourContext = {
      permissions: new Set(["agenda.read", "appointments.create"]),
      roleProfile: "custom",
      isMobile: false,
    };
    const actions =
      resolveTour(agenda, custom).steps.find(
        (s) => s.id === "appointment-customer",
      )?.actions ?? [];
    expect(actions.join(" ")).not.toMatch(/Registrar|Sumar/);
  });

  it("no afirma envíos automáticos de WhatsApp", () => {
    const texts = allSteps(ctxFor("owner")).map((s) => `${s.title} ${s.body}`);
    const whatsapp = texts.filter((t) => /whatsapp/i.test(t));
    expect(whatsapp.length).toBeGreaterThan(0);
    for (const t of whatsapp) {
      expect(t).not.toMatch(/se env[ií]a autom|env[ií]o autom[aá]tico(?! )/i);
    }
  });
});

describe("objetivos estables", () => {
  it("todo objetivo de un recorrido existe como data-tour en la interfaz", () => {
    const files = import.meta.glob<string>(
      ["/src/**/*.tsx", "!/src/**/__tests__/**"],
      { query: "?raw", import: "default", eager: true },
    );
    const src = Object.values(files).join("\n");
    const declared = new Set(
      [...src.matchAll(/data-tour="([a-z0-9-]+)"/g)].map((m) => m[1]),
    );
    const targets = [
      ...MODULE_TOURS,
      ...(
        [
          "owner",
          "admin",
          "receptionist",
          "operator",
          "finance",
          "custom",
        ] as const
      ).map(getGeneralTour),
      PLATFORM_TOUR,
    ].flatMap((t) =>
      t.steps.flatMap((s) =>
        [s.target, s.mobileTarget, s.advanceOn].filter(
          (x): x is string => typeof x === "string",
        ),
      ),
    );
    const missing = [...new Set(targets)].filter((t) => !declared.has(t));
    expect(missing).toEqual([]);
  });
});

describe("progreso", () => {
  const tour = resolveTour(getGeneralTour("owner"), ctxFor("owner"));
  const row = (over: Partial<TourProgressRow>): TourProgressRow => ({
    tour_id: GENERAL_TOUR_ID,
    tour_version: 1,
    status: "in_progress",
    last_step_id: null,
    last_step_index: 0,
    collapsed: false,
    started_at: null,
    completed_at: null,
    skipped_at: null,
    ...over,
  });

  it("retoma desde el último paso guardado", () => {
    expect(resumeIndex(tour, row({ last_step_id: "finance-cash" }))).toBe(
      tour.steps.findIndex((s) => s.id === "finance-cash"),
    );
  });

  it("si el paso ya no existe para el rol, usa la posición guardada", () => {
    expect(
      resumeIndex(
        tour,
        row({ last_step_id: "ya-no-existe", last_step_index: 3 }),
      ),
    ).toBe(3);
    expect(resumeIndex(tour, row({ last_step_index: 999 }))).toBe(
      tour.steps.length - 1,
    );
  });

  it("un recorrido completado o sin empezar arranca desde el principio", () => {
    expect(
      resumeIndex(tour, row({ status: "completed", last_step_index: 5 })),
    ).toBe(0);
    expect(resumeIndex(tour, undefined)).toBe(0);
  });

  it("estados y versiones", () => {
    expect(statusOf(undefined)).toBe("not_started");
    expect(statusOf(row({ status: "skipped" }))).toBe("skipped");
    expect(hasUpdate({ version: 2 }, row({ status: "completed" }))).toBe(true);
    expect(hasUpdate({ version: 1 }, row({ status: "completed" }))).toBe(false);
    expect(hasUpdate({ version: 2 }, row({ status: "skipped" }))).toBe(false);
  });

  it("saludo con el primer nombre", () => {
    expect(greetingName("  Ana María López ")).toBe("Ana");
    expect(greetingName(null)).toBe("");
  });
});
