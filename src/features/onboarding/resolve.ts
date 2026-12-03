import type {
  ResolvedTour,
  RoleProfile,
  TourContext,
  TourDefinition,
  TourProgressRow,
  TourStatus,
  TourStep,
} from "@/features/onboarding/types";

const KNOWN_PROFILES: readonly RoleProfile[] = [
  "owner",
  "admin",
  "receptionist",
  "operator",
  "finance",
];

/** El rol solo orienta el orden; un rol personalizado usa el recorrido completo filtrado por permisos. */
export function resolveRoleProfile(roleKey: string | null | undefined) {
  const key = (roleKey ?? "").toLowerCase() as RoleProfile;
  return KNOWN_PROFILES.includes(key) ? key : "custom";
}

function textOf(
  value: string | ((ctx: TourContext) => string),
  ctx: TourContext,
): string {
  return typeof value === "function" ? value(ctx) : value;
}

export function isStepAvailable(step: TourStep, ctx: TourContext): boolean {
  if (
    step.anyPermission &&
    !step.anyPermission.some((p) => ctx.permissions.has(p))
  ) {
    return false;
  }
  if (
    step.allPermissions &&
    !step.allPermissions.every((p) => ctx.permissions.has(p))
  ) {
    return false;
  }
  return step.when ? step.when(ctx) : true;
}

export function isTourAvailable(tour: TourDefinition, ctx: TourContext) {
  if (
    tour.anyPermission &&
    !tour.anyPermission.some((p) => ctx.permissions.has(p))
  ) {
    return false;
  }
  return tour.steps.some((s) => isStepAvailable(s, ctx));
}

/** Pasos visibles para esta persona, con textos ya resueltos. Nunca agrega permisos. */
export function resolveTour(
  tour: TourDefinition,
  ctx: TourContext,
): ResolvedTour {
  return {
    id: tour.id,
    version: tour.version,
    title: tour.title,
    steps: tour.steps
      .filter((s) => isStepAvailable(s, ctx))
      .map((s) => ({
        id: s.id,
        route: s.route,
        target: ctx.isMobile
          ? s.mobileTarget === undefined
            ? (s.target ?? null)
            : s.mobileTarget
          : (s.target ?? null),
        title: textOf(s.title, ctx),
        body: textOf(s.body, ctx),
        actions: s.actions
          ? typeof s.actions === "function"
            ? s.actions(ctx)
            : s.actions
          : [],
        placement: s.placement ?? "auto",
        fallback: s.fallback ?? "skip",
        interactive: Boolean(s.interactive),
        advanceOn: s.advanceOn,
      })),
  };
}

/** Desde dónde retomar: el último paso guardado, si sigue existiendo para esta persona. */
export function resumeIndex(
  tour: ResolvedTour,
  progress: TourProgressRow | undefined,
): number {
  if (!progress || progress.status !== "in_progress") return 0;
  if (progress.last_step_id) {
    const byId = tour.steps.findIndex((s) => s.id === progress.last_step_id);
    if (byId >= 0) return byId;
  }
  return Math.min(
    Math.max(progress.last_step_index, 0),
    Math.max(tour.steps.length - 1, 0),
  );
}

export function statusOf(progress: TourProgressRow | undefined): TourStatus {
  const s = progress?.status;
  return s === "in_progress" || s === "completed" || s === "skipped"
    ? s
    : "not_started";
}

/** Un recorrido terminado en una versión anterior se marca como actualizado, sin reiniciarse. */
export function hasUpdate(
  tour: Pick<TourDefinition, "version">,
  progress: TourProgressRow | undefined,
): boolean {
  return (
    progress?.status === "completed" && progress.tour_version < tour.version
  );
}

/** Primer nombre para el saludo; sin nombre cargado, el saludo queda sin nombre. */
export function greetingName(fullName: string | null | undefined): string {
  return (fullName ?? "").trim().split(/\s+/)[0] ?? "";
}
