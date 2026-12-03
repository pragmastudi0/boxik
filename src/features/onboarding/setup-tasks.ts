/**
 * Puesta en marcha del lavadero. El cumplimiento sale de `get_workspace_setup_status`,
 * que mira datos reales del workspace: nunca se marca a mano ni se crean registros.
 */

export const SETUP_CHECKLIST_ID = "setup.checklist";
export const SETUP_CHECKLIST_VERSION = 1;

export type SetupFlag =
  | "business_profile"
  | "business_hours"
  | "boxes"
  | "services"
  | "payment_methods"
  | "cash"
  | "employees"
  | "team"
  | "customers"
  | "appointments";

export type SetupStatus = Record<SetupFlag, boolean>;

export type SetupTier = "essential" | "recommended" | "optional";

export interface SetupTask {
  flag: SetupFlag;
  tier: SetupTier;
  title: string;
  description: string;
  /** Ruta relativa al workspace. */
  route: string;
  actionLabel: string;
  /** Solo se muestra a quien puede hacerla. */
  permission: string;
}

export const SETUP_TASKS: SetupTask[] = [
  {
    flag: "business_profile",
    tier: "essential",
    title: "Completá los datos del lavadero",
    description: "Teléfono y dirección, para tus clientes y los mensajes.",
    route: "configuracion",
    actionLabel: "Completar datos",
    permission: "workspace.settings.manage",
  },
  {
    flag: "business_hours",
    tier: "essential",
    title: "Configurá los horarios de atención",
    description: "La agenda ofrece turnos solo dentro de estos horarios.",
    route: "configuracion",
    actionLabel: "Cargar horarios",
    permission: "availability.manage",
  },
  {
    flag: "boxes",
    tier: "essential",
    title: "Creá tus boxes de trabajo",
    description: "Cada box es un lugar donde se lava un vehículo a la vez.",
    route: "configuracion",
    actionLabel: "Crear boxes",
    permission: "availability.manage",
  },
  {
    flag: "services",
    tier: "essential",
    title: "Configurá servicios y precios",
    description: "Precio y duración de lo que ofrecés.",
    route: "servicios",
    actionLabel: "Cargar servicios",
    permission: "services.manage",
  },
  {
    flag: "customers",
    tier: "essential",
    title: "Registrá tu primer cliente",
    description: "Con su vehículo, para poder darle un turno.",
    route: "clientes",
    actionLabel: "Ir a Clientes",
    permission: "customers.write",
  },
  {
    flag: "appointments",
    tier: "essential",
    title: "Creá tu primer turno",
    description: "O recibí un vehículo que llegó sin turno.",
    route: "agenda",
    actionLabel: "Ir a la agenda",
    permission: "appointments.create",
  },
  {
    flag: "payment_methods",
    tier: "recommended",
    title: "Revisá los medios de pago",
    description:
      "Activá los que usás. Queda hecho al editar uno o registrar el primer cobro.",
    route: "caja",
    actionLabel: "Revisar medios",
    permission: "payment_methods.manage",
  },
  {
    flag: "cash",
    tier: "recommended",
    title: "Abrí la caja por primera vez",
    description: "Con el fondo inicial, para cobrar en efectivo.",
    route: "caja",
    actionLabel: "Ir a la caja",
    permission: "cash.operate",
  },
  {
    flag: "employees",
    tier: "optional",
    title: "Registrá a tu personal",
    description: "Si trabajás con más gente, para asignar y medir el trabajo.",
    route: "personal",
    actionLabel: "Ir a Personal",
    permission: "employees.manage",
  },
  {
    flag: "team",
    tier: "optional",
    title: "Invitá a tu equipo",
    description: "Solo si otras personas van a usar Boxik.",
    route: "equipo",
    actionLabel: "Invitar",
    permission: "members.invite",
  },
];

export const TIER_LABEL: Record<SetupTier, string> = {
  essential: "Indispensable",
  recommended: "Recomendado",
  optional: "Opcional",
};

export function parseSetupStatus(raw: unknown): SetupStatus {
  const obj =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const flags = SETUP_TASKS.map((t) => t.flag);
  return Object.fromEntries(
    flags.map((f) => [f, obj[f] === true]),
  ) as SetupStatus;
}

export function visibleTasks(hasPermission: (code: string) => boolean) {
  return SETUP_TASKS.filter((t) => hasPermission(t.permission));
}

export function summarize(tasks: SetupTask[], status: SetupStatus) {
  const done = tasks.filter((t) => status[t.flag]).length;
  const essentials = tasks.filter((t) => t.tier === "essential");
  const essentialsDone = essentials.every((t) => status[t.flag]);
  return {
    done,
    total: tasks.length,
    percent: tasks.length === 0 ? 100 : Math.round((done / tasks.length) * 100),
    essentialsDone,
    essentialsPending: essentials.filter((t) => !status[t.flag]).length,
  };
}
