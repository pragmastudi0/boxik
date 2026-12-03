import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import { findTarget, prefersReducedMotion, waitForTarget } from "./dom";
import { resolveTour, resumeIndex } from "./resolve";
import { TourControllerContext, type TourController } from "./tour-context";
import { TourOverlay } from "./TourOverlay";
import type {
  ResolvedTour,
  SaveProgressInput,
  TourContext,
  TourDefinition,
  TourProgressRow,
} from "./types";

const TARGET_TIMEOUT_MS = 6000;

interface RunState {
  tour: ResolvedTour;
  index: number;
  /** Sentido del último movimiento: si falta un elemento, se sigue para ese lado. */
  dir: 1 | -1;
}

interface ViewState {
  key: string;
  el: HTMLElement | null;
}

export function TourProvider({
  context,
  findTour,
  progress,
  onSave,
  basePath,
  pathname,
  navigate,
  theme,
  targetTimeoutMs = TARGET_TIMEOUT_MS,
  children,
}: {
  context: TourContext;
  findTour: (id: string) => TourDefinition | undefined;
  progress: TourProgressRow[];
  onSave: (input: SaveProgressInput) => void;
  /** Raíz de las rutas del workspace; sin ella, los pasos no navegan (consola de plataforma). */
  basePath?: string | null;
  pathname?: string;
  navigate?: (path: string) => void;
  /** Fuerza el tema del globo (la consola de plataforma siempre es oscura). */
  theme?: "oscuro";
  /** Cuánto esperar a que aparezca un elemento antes de saltear el paso. */
  targetTimeoutMs?: number;
  children: React.ReactNode;
}) {
  const [run, setRun] = useState<RunState | null>(null);
  const [view, setView] = useState<ViewState | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const step = run ? run.tour.steps[run.index] : undefined;
  const stepKey = run && step ? `${run.tour.id}:${String(run.index)}` : null;
  const ready = Boolean(stepKey && view?.key === stepKey);

  const save = useEffectEvent((input: SaveProgressInput) => {
    onSave(input);
  });
  const goTo = useEffectEvent((path: string) => {
    if (navigate && pathname !== path) navigate(path);
  });

  const restoreFocus = useCallback(() => {
    const el = returnFocusRef.current;
    returnFocusRef.current = null;
    if (el?.isConnected) el.focus();
  }, []);

  const finish = useCallback(
    (state: RunState) => {
      const last = state.tour.steps[state.tour.steps.length - 1];
      onSave({
        tourId: state.tour.id,
        version: state.tour.version,
        status: "completed",
        stepId: last?.id ?? null,
        stepIndex: Math.max(state.tour.steps.length - 1, 0),
      });
      setRun(null);
      restoreFocus();
    },
    [onSave, restoreFocus],
  );

  // Ubica cada paso: navega si hace falta, espera el elemento y lo lleva a la vista
  useEffect(() => {
    if (!run || !step || !stepKey) return;
    const controller = new AbortController();
    void (async () => {
      await Promise.resolve();
      if (step.route !== undefined && basePath) {
        goTo(step.route ? `${basePath}/${step.route}` : basePath);
      }
      const el = step.target
        ? await waitForTarget(step.target, targetTimeoutMs, controller.signal)
        : null;
      if (controller.signal.aborted) return;

      if (step.target && !el && step.fallback === "skip") {
        // El elemento no existe, está oculto o no corresponde a esta persona
        const nextIndex = run.index + run.dir;
        if (nextIndex >= run.tour.steps.length) {
          finish(run);
        } else if (nextIndex < 0) {
          setRun({ ...run, index: run.index + 1, dir: 1 });
        } else {
          setRun({ ...run, index: nextIndex });
        }
        return;
      }

      if (el) {
        const narrow = window.matchMedia("(max-width: 639px)").matches;
        el.scrollIntoView({
          block: narrow ? "start" : "center",
          inline: "nearest",
          behavior: prefersReducedMotion() ? "auto" : "smooth",
        });
        if (narrow && window.getComputedStyle(el).position !== "fixed") {
          // Deja libre el encabezado fijo del celular
          window.scrollBy({ top: -72, behavior: "auto" });
        }
      }
      setView({ key: stepKey, el });
      save({
        tourId: run.tour.id,
        version: run.tour.version,
        status: "in_progress",
        stepId: step.id,
        stepIndex: run.index,
      });
    })();
    return () => {
      controller.abort();
    };
  }, [run, step, stepKey, basePath, finish, targetTimeoutMs]);

  const next = useCallback(() => {
    if (!run) return;
    if (run.index + 1 >= run.tour.steps.length) {
      finish(run);
      return;
    }
    setRun({ ...run, index: run.index + 1, dir: 1 });
  }, [run, finish]);

  const prev = useCallback(() => {
    if (!run || run.index === 0) return;
    setRun({ ...run, index: run.index - 1, dir: -1 });
  }, [run]);

  // "Aprender haciendo": cuando la persona abre el formulario real, el recorrido sigue ahí
  useEffect(() => {
    if (!ready || !step?.advanceOn) return;
    const advanceOn = step.advanceOn;
    const interval = window.setInterval(() => {
      if (findTarget(advanceOn)) next();
    }, 200);
    return () => {
      window.clearInterval(interval);
    };
  }, [ready, step, next]);

  const skip = useCallback(() => {
    if (!run) return;
    onSave({
      tourId: run.tour.id,
      version: run.tour.version,
      status: "skipped",
      stepId: step?.id ?? null,
      stepIndex: run.index,
    });
    setRun(null);
    restoreFocus();
  }, [run, step, onSave, restoreFocus]);

  // Pausar no cambia el estado: el paso ya quedó guardado y se retoma desde Ayuda
  const pause = useCallback(() => {
    setRun(null);
    restoreFocus();
  }, [restoreFocus]);

  const start = useCallback<TourController["start"]>(
    (tourId, options) => {
      const def = findTour(tourId);
      if (!def) return;
      const resolved = resolveTour(def, context);
      if (resolved.steps.length === 0) return;
      const saved = progress.find((p) => p.tour_id === tourId);
      const index = options?.resume ? resumeIndex(resolved, saved) : 0;
      if (
        !returnFocusRef.current &&
        document.activeElement instanceof HTMLElement
      ) {
        returnFocusRef.current = document.activeElement;
      }
      setView(null);
      setRun({ tour: resolved, index, dir: 1 });
    },
    [findTour, context, progress],
  );

  const controller = useMemo<TourController>(
    () => ({ start, activeTourId: run?.tour.id ?? null }),
    [start, run],
  );

  return (
    <TourControllerContext.Provider value={controller}>
      {children}
      {run && step && stepKey && (
        <TourOverlay
          key={stepKey}
          step={step}
          index={run.index}
          total={run.tour.steps.length}
          tourTitle={run.tour.title}
          target={ready ? (view?.el ?? null) : null}
          locating={!ready}
          onNext={next}
          onPrev={prev}
          onSkip={skip}
          onPause={pause}
          theme={theme}
        />
      )}
    </TourControllerContext.Provider>
  );
}
