import type { TourPlacement } from "@/features/onboarding/types";

export const TOUR_LAYER_ATTR = "data-tour-layer";

function isVisible(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return false;
  const style = window.getComputedStyle(el);
  return style.visibility !== "hidden" && style.display !== "none";
}

/** Primer elemento visible con ese `data-tour` (el mismo id puede estar en el menú de escritorio y en el móvil). */
export function findTarget(id: string): HTMLElement | null {
  const nodes = document.querySelectorAll<HTMLElement>(
    `[data-tour="${CSS.escape(id)}"]`,
  );
  for (const node of nodes) {
    if (isVisible(node)) return node;
  }
  return null;
}

/** Tope de espera mientras la pantalla muestra su estado de carga (conexiones lentas). */
export const LOADING_MAX_WAIT_MS = 20_000;

/** La interfaz marca con aria-busy los esqueletos de carga de rutas y datos. */
export function isScreenLoading(): boolean {
  return [...document.querySelectorAll('[aria-busy="true"]')].some(
    (el) =>
      !el.closest(`[${TOUR_LAYER_ATTR}]`) &&
      el.getBoundingClientRect().width > 0,
  );
}

/** Espera a que el elemento esté renderizado y visible (rutas diferidas, datos que cargan). */
export function waitForTarget(
  id: string,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    const found = findTarget(id);
    if (found) {
      resolve(found);
      return;
    }
    let done = false;
    const finish = (value: HTMLElement | null) => {
      if (done) return;
      done = true;
      observer.disconnect();
      window.clearInterval(interval);
      window.clearTimeout(timer);
      resolve(value);
    };
    const check = () => {
      const el = findTarget(id);
      if (el) finish(el);
    };
    const observer = new MutationObserver(check);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "hidden", "data-tour"],
    });
    // Cubre cambios de tamaño que no mutan el DOM (por ejemplo, transiciones)
    const interval = window.setInterval(check, 250);
    // Vencido el plazo, si la pantalla sigue cargando se espera un poco más
    const startedAt = Date.now();
    const expire = () => {
      if (isScreenLoading() && Date.now() - startedAt < LOADING_MAX_WAIT_MS) {
        timer = window.setTimeout(expire, 500);
        return;
      }
      finish(null);
    };
    let timer = window.setTimeout(expire, timeoutMs);
    signal.addEventListener("abort", () => {
      finish(null);
    });
  });
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

const GAP = 12;
const MARGIN = 12;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * Ubica el globo junto al elemento resaltado sin salir del viewport.
 * Prueba el lado pedido y, si no entra, el que tenga más espacio.
 */
export function computePopoverPosition(
  target: Box | null,
  popover: Size,
  viewport: Size,
  preferred: TourPlacement = "auto",
): { top: number; left: number; placement: Exclude<TourPlacement, "auto"> } {
  if (!target) {
    return {
      top: clamp(
        (viewport.height - popover.height) / 2,
        MARGIN,
        viewport.height - popover.height - MARGIN,
      ),
      left: clamp(
        (viewport.width - popover.width) / 2,
        MARGIN,
        viewport.width - popover.width - MARGIN,
      ),
      placement: "bottom",
    };
  }

  const space = {
    bottom: viewport.height - (target.top + target.height) - GAP,
    top: target.top - GAP,
    right: viewport.width - (target.left + target.width) - GAP,
    left: target.left - GAP,
  };
  const fits = {
    bottom: space.bottom >= popover.height + MARGIN,
    top: space.top >= popover.height + MARGIN,
    right: space.right >= popover.width + MARGIN,
    left: space.left >= popover.width + MARGIN,
  };
  const order: Exclude<TourPlacement, "auto">[] = [
    "bottom",
    "top",
    "right",
    "left",
  ];
  let placement: Exclude<TourPlacement, "auto">;
  if (preferred !== "auto" && fits[preferred]) {
    placement = preferred;
  } else {
    placement =
      order.find((p) => fits[p]) ??
      order.reduce((best, p) => (space[p] > space[best] ? p : best), "bottom");
  }

  const centerX = target.left + target.width / 2 - popover.width / 2;
  const centerY = target.top + target.height / 2 - popover.height / 2;
  let top: number;
  let left: number;
  switch (placement) {
    case "bottom":
      top = target.top + target.height + GAP;
      left = centerX;
      break;
    case "top":
      top = target.top - GAP - popover.height;
      left = centerX;
      break;
    case "right":
      top = centerY;
      left = target.left + target.width + GAP;
      break;
    case "left":
      top = centerY;
      left = target.left - GAP - popover.width;
      break;
  }
  return {
    top: clamp(top, MARGIN, viewport.height - popover.height - MARGIN),
    left: clamp(left, MARGIN, viewport.width - popover.width - MARGIN),
    placement,
  };
}

/** En celulares el globo es un panel: arriba si el elemento quedó en la mitad de abajo. */
export function sheetSide(target: Box | null, viewportHeight: number) {
  if (!target) return "bottom" as const;
  return target.top + target.height / 2 > viewportHeight / 2
    ? ("top" as const)
    : ("bottom" as const);
}
