/**
 * Modelo de los recorridos guiados. Las definiciones viven en `tours.ts` (operación)
 * y `platform-tour.ts` (consola SUPERADMIN); el motor en `TourProvider.tsx`.
 */

export type TourStatus =
  "not_started" | "in_progress" | "completed" | "skipped";

/** Perfil orientativo: decide el orden del recorrido general. Los permisos deciden qué pasos se ven. */
export type RoleProfile =
  "owner" | "admin" | "receptionist" | "operator" | "finance" | "custom";

export interface TourContext {
  permissions: ReadonlySet<string>;
  roleProfile: RoleProfile;
  isMobile: boolean;
}

type Text = string | ((ctx: TourContext) => string);
type TextList = string[] | ((ctx: TourContext) => string[]);

export type TourPlacement = "auto" | "top" | "bottom" | "left" | "right";

export interface TourStep {
  /** Identificador estable: se guarda como último paso. No lo cambies una vez publicado. */
  id: string;
  /** Ruta relativa al workspace ("" = Panel, "agenda", "caja"...). Sin ruta, el paso no navega. */
  route?: string;
  /** Valor de `data-tour` del elemento a resaltar. Sin objetivo, el paso se muestra centrado. */
  target?: string;
  /** Objetivo alternativo en pantallas chicas (`null` = mostrar sin resaltar). */
  mobileTarget?: string | null;
  title: Text;
  body: Text;
  /** Qué puede hacer la persona desde ahí (viñetas cortas). */
  actions?: TextList;
  /** Alcanza con uno de estos permisos. */
  anyPermission?: string[];
  /** Hacen falta todos estos permisos. */
  allPermissions?: string[];
  when?: (ctx: TourContext) => boolean;
  placement?: TourPlacement;
  /** Si el elemento no aparece: `skip` (por defecto) lo saltea; `center` explica igual, sin resaltar. */
  fallback?: "skip" | "center";
  /** Deja usar el elemento resaltado (por ejemplo, abrir un formulario real). */
  interactive?: boolean;
  /** Avanza solo cuando aparece este `data-tour` (por ejemplo, el formulario que se abrió). */
  advanceOn?: string;
}

export interface TourDefinition {
  /** `general`, `module.<modulo>` o `platform.<nombre>`. */
  id: string;
  /**
   * Subí la versión solo ante cambios importantes: un recorrido completado en una
   * versión anterior se ofrece como "actualizado", nunca se reinicia solo.
   */
  version: number;
  title: string;
  summary: string;
  /** Ruta del módulo: habilita la ayuda contextual en esa pantalla. */
  route?: string;
  anyPermission?: string[];
  steps: TourStep[];
}

export interface ResolvedStep {
  id: string;
  route?: string;
  target: string | null;
  title: string;
  body: string;
  actions: string[];
  placement: TourPlacement;
  fallback: "skip" | "center";
  interactive: boolean;
  advanceOn?: string;
}

export interface ResolvedTour {
  id: string;
  version: number;
  title: string;
  steps: ResolvedStep[];
}

export interface TourProgressRow {
  tour_id: string;
  tour_version: number;
  status: string;
  last_step_id: string | null;
  last_step_index: number;
  collapsed: boolean;
  started_at: string | null;
  completed_at: string | null;
  skipped_at: string | null;
}

export interface SaveProgressInput {
  tourId: string;
  version: number;
  status: Exclude<TourStatus, "not_started">;
  stepId?: string | null;
  stepIndex?: number;
  collapsed?: boolean;
}
