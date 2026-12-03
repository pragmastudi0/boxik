import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { BoxikIcon } from "@/shared/components/BoxikIcons";
import { Button } from "@/shared/ui/button";
import {
  TOUR_LAYER_ATTR,
  computePopoverPosition,
  sheetSide,
  type Box,
  type Size,
} from "./dom";
import type { ResolvedStep } from "./types";

const PAD = 6;
const NARROW_QUERY = "(max-width: 639px)";

function subscribeNarrow(cb: () => void) {
  const mq = window.matchMedia(NARROW_QUERY);
  mq.addEventListener("change", cb);
  return () => {
    mq.removeEventListener("change", cb);
  };
}

function sameBox(a: Box | null, b: Box | null) {
  if (!a || !b) return a === b;
  return (
    Math.abs(a.top - b.top) < 0.5 &&
    Math.abs(a.left - b.left) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 &&
    Math.abs(a.height - b.height) < 0.5
  );
}

function paddedRect(el: HTMLElement): Box {
  const r = el.getBoundingClientRect();
  return {
    top: r.top - PAD,
    left: r.left - PAD,
    width: r.width + PAD * 2,
    height: r.height + PAD * 2,
  };
}

export function TourOverlay({
  step,
  index,
  total,
  tourTitle,
  target,
  locating,
  onNext,
  onPrev,
  onSkip,
  onPause,
  theme,
}: {
  step: ResolvedStep;
  index: number;
  total: number;
  tourTitle: string;
  target: HTMLElement | null;
  locating: boolean;
  onNext: () => void;
  onPrev: () => void;
  onSkip: () => void;
  onPause: () => void;
  theme?: "oscuro";
}) {
  const titleId = useId();
  const bodyId = useId();
  const popoverRef = useRef<HTMLDivElement>(null);
  const narrow = useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia(NARROW_QUERY).matches,
    () => false,
  );
  const [rect, setRect] = useState<Box | null>(null);
  const [popSize, setPopSize] = useState<Size | null>(null);
  const [viewport, setViewport] = useState<Size>(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));

  // Sigue al elemento mientras se desplaza, cambia de tamaño o se anima
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const nextRect = target?.isConnected ? paddedRect(target) : null;
      setRect((prev) => (sameBox(prev, nextRect) ? prev : nextRect));
      const pop = popoverRef.current;
      if (pop) {
        const w = pop.offsetWidth;
        const h = pop.offsetHeight;
        setPopSize((prev) =>
          prev && prev.width === w && prev.height === h
            ? prev
            : { width: w, height: h },
        );
      }
      setViewport((prev) =>
        prev.width === window.innerWidth && prev.height === window.innerHeight
          ? prev
          : { width: window.innerWidth, height: window.innerHeight },
      );
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [target]);

  // Foco en el globo para lectores de pantalla y teclado, salvo que la persona esté usando el elemento
  useEffect(() => {
    if (locating || step.interactive) return;
    popoverRef.current?.focus({ preventScroll: true });
  }, [locating, step.interactive]);

  // Escape pausa; flechas avanzan o retroceden cuando el foco no está en un campo
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onPause();
        return;
      }
      const active = document.activeElement;
      const inPopover = Boolean(popoverRef.current?.contains(active));
      if (!inPopover && active && active !== document.body) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        onNext();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        onPrev();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
    };
  }, [onNext, onPrev, onPause]);

  const isLast = index === total - 1;
  const hole = locating ? null : rect;
  const blockers: Box[] = hole
    ? [
        {
          top: 0,
          left: 0,
          width: viewport.width,
          height: Math.max(hole.top, 0),
        },
        {
          top: hole.top + hole.height,
          left: 0,
          width: viewport.width,
          height: Math.max(viewport.height - hole.top - hole.height, 0),
        },
        {
          top: hole.top,
          left: 0,
          width: Math.max(hole.left, 0),
          height: hole.height,
        },
        {
          top: hole.top,
          left: hole.left + hole.width,
          width: Math.max(viewport.width - hole.left - hole.width, 0),
          height: hole.height,
        },
        // Sin interacción, el elemento resaltado solo se muestra
        ...(step.interactive ? [] : [hole]),
      ]
    : [{ top: 0, left: 0, width: viewport.width, height: viewport.height }];

  const side = narrow ? sheetSide(hole, viewport.height) : null;
  const position =
    !narrow && popSize
      ? computePopoverPosition(hole, popSize, viewport, step.placement)
      : null;

  return createPortal(
    <div
      {...{ [TOUR_LAYER_ATTR]: "" }}
      data-tema={theme}
      className="fixed inset-0 z-[80] pointer-events-none"
    >
      {blockers.map((b, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="fixed pointer-events-auto"
          style={{ top: b.top, left: b.left, width: b.width, height: b.height }}
        />
      ))}

      {/* Oscurece el resto y enmarca el elemento real */}
      <div
        aria-hidden="true"
        className="fixed rounded-[10px] transition-all duration-[180ms] ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none"
        style={
          hole
            ? {
                top: hole.top,
                left: hole.left,
                width: hole.width,
                height: hole.height,
                boxShadow:
                  "0 0 0 2px #FF5A1F, 0 0 0 6px rgba(255, 90, 31, 0.22), 0 0 0 9999px rgba(16, 20, 24, 0.58)",
              }
            : {
                top: "50%",
                left: "50%",
                width: 0,
                height: 0,
                boxShadow: locating
                  ? "0 0 0 9999px rgba(16, 20, 24, 0.32)"
                  : "0 0 0 9999px rgba(16, 20, 24, 0.58)",
              }
        }
      />

      {locating && (
        // Aparece solo si la pantalla tarda: conexiones lentas o datos que cargan
        <div
          role="status"
          data-tour-locating=""
          className="pointer-events-auto fixed bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-3 rounded-full border border-[var(--borde)] bg-[var(--superficie)] py-1.5 pl-4 pr-1.5 text-[13px] text-[var(--texto-2)] shadow-[var(--sombra)] [animation:boxik-tour-in_180ms_ease-out_800ms_both] motion-reduce:[animation:none]"
        >
          <span>Cargando la pantalla…</span>
          <button
            type="button"
            onClick={onPause}
            className="focus-boxik rounded-full px-3 py-1 text-[13px] font-medium text-[var(--texto)] hover:bg-black/[0.05] cursor-pointer"
          >
            Pausar
          </button>
        </div>
      )}

      {!locating && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          aria-describedby={bodyId}
          tabIndex={-1}
          data-tour-popover=""
          className={`pointer-events-auto fixed bg-[var(--superficie)] text-[var(--texto)] border border-[var(--borde)] shadow-[var(--sombra)] focus:outline-none motion-safe:animate-[boxik-tour-in_180ms_cubic-bezier(0.2,0.8,0.2,1)] ${
            narrow
              ? `left-0 right-0 max-h-[55vh] overflow-y-auto px-4 pt-3 ${
                  side === "top"
                    ? "top-0 rounded-b-[16px] pb-4 pt-[max(12px,env(safe-area-inset-top))]"
                    : "bottom-0 rounded-t-[16px] pb-[max(16px,env(safe-area-inset-bottom))]"
                }`
              : "w-[min(360px,calc(100vw-24px))] rounded-[14px] p-4"
          }`}
          style={
            narrow
              ? undefined
              : {
                  top: position?.top ?? -9999,
                  left: position?.left ?? -9999,
                  visibility: position ? "visible" : "hidden",
                }
          }
        >
          {narrow && (
            <div
              aria-hidden="true"
              className="mx-auto mb-2 h-1 w-9 rounded-full bg-[var(--borde-campo)]"
            />
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono-data text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--tour-acento)]">
              <span className="sr-only">{tourTitle}. </span>
              Paso {index + 1} de {total}
            </span>
            <button
              type="button"
              onClick={onPause}
              aria-label="Pausar recorrido"
              title="Pausar (Esc)"
              className="focus-boxik -mr-1 flex h-9 w-9 items-center justify-center rounded-[8px] text-[var(--texto-3)] hover:bg-black/[0.05] hover:text-[var(--texto)] cursor-pointer"
            >
              <BoxikIcon name="cerrar" size={18} />
            </button>
          </div>

          <div
            className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[var(--borde)]"
            role="progressbar"
            aria-label="Progreso del recorrido"
            aria-valuemin={1}
            aria-valuemax={total}
            aria-valuenow={index + 1}
          >
            <div
              className="h-full rounded-full bg-[#FF5A1F] transition-[width] duration-[260ms] motion-reduce:transition-none"
              style={{ width: `${String(((index + 1) / total) * 100)}%` }}
            />
          </div>

          <h2
            id={titleId}
            className="mt-3 font-display text-[17px] leading-[24px] font-semibold tracking-[-0.01em]"
          >
            {step.title}
          </h2>
          <div id={bodyId} className="mt-1 space-y-2">
            <p className="text-[14px] leading-[20px] text-[var(--texto-2)]">
              {step.body}
            </p>
            {step.actions.length > 0 && (
              <ul className="space-y-1">
                {step.actions.map((a) => (
                  <li
                    key={a}
                    className="flex gap-2 text-[13px] leading-[18px] text-[var(--texto-2)]"
                  >
                    <span
                      aria-hidden="true"
                      className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-[1px] bg-[#FF5A1F]"
                    />
                    <span>{a}</span>
                  </li>
                ))}
              </ul>
            )}
            {step.interactive && hole && (
              <p className="text-[12px] font-medium text-[var(--texto-3)]">
                Tocá el elemento resaltado para seguir, o avanzá con Siguiente.
              </p>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              className="-ml-2 min-h-[44px] md:min-h-0"
              onClick={onSkip}
            >
              Omitir recorrido
            </Button>
            <div className="flex items-center gap-2">
              {index > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="min-h-[44px] md:min-h-0"
                  onClick={onPrev}
                >
                  Anterior
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                className="min-h-[44px] md:min-h-0"
                onClick={onNext}
              >
                {isLast ? "Finalizar" : "Siguiente"}
              </Button>
            </div>
          </div>
        </div>
      )}

      <div aria-live="polite" className="sr-only">
        {locating
          ? ""
          : `Paso ${String(index + 1)} de ${String(total)}: ${step.title}`}
      </div>
    </div>,
    document.body,
  );
}
