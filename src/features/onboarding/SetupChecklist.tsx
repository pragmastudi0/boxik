import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { useWorkspace } from "@/features/workspaces/useWorkspace";
import { BoxikIcon } from "@/shared/components/BoxikIcons";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { useOnboarding } from "./onboarding-context";
import {
  SETUP_CHECKLIST_ID,
  SETUP_CHECKLIST_VERSION,
  TIER_LABEL,
  summarize,
  visibleTasks,
  type SetupTier,
} from "./setup-tasks";
import { useSetupStatus } from "./useSetupStatus";

const TIERS: SetupTier[] = ["essential", "recommended", "optional"];

/**
 * "Preparemos tu lavadero": independiente del recorrido personal. No bloquea nada,
 * se minimiza, se oculta y se retoma desde Ayuda.
 */
export function SetupChecklist({
  variant = "panel",
}: {
  /** `panel` en el Panel (respeta ocultar); `help` en Ayuda (siempre visible). */
  variant?: "panel" | "help";
}) {
  const { hasPermission } = useWorkspace();
  const { basePath, rows, loaded, save } = useOnboarding();
  const canSee = hasPermission("workspace.settings.manage");
  const statusQuery = useSetupStatus(canSee);
  const [showPending, setShowPending] = useState(false);

  const row = rows.find((r) => r.tour_id === SETUP_CHECKLIST_ID);
  const tasks = visibleTasks(hasPermission);

  if (!canSee || !loaded || !statusQuery.data || tasks.length === 0) {
    return null;
  }
  if (
    variant === "panel" &&
    (row?.status === "skipped" || row?.status === "completed")
  ) {
    return null;
  }

  const status = statusQuery.data;
  const s = summarize(tasks, status);
  const collapsed = variant === "panel" && Boolean(row?.collapsed);
  const persist = (
    next: "in_progress" | "skipped" | "completed",
    nextCollapsed?: boolean,
  ) => {
    save({
      tourId: SETUP_CHECKLIST_ID,
      version: SETUP_CHECKLIST_VERSION,
      status: next,
      collapsed: nextCollapsed,
    });
  };

  const progressBar = (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--borde)]"
      role="progressbar"
      aria-label="Avance de la puesta en marcha"
      aria-valuemin={0}
      aria-valuemax={s.total}
      aria-valuenow={s.done}
    >
      <div
        className="h-full rounded-full bg-[#FF5A1F] transition-[width] duration-[260ms] motion-reduce:transition-none"
        style={{ width: `${String(s.percent)}%` }}
      />
    </div>
  );

  if (collapsed) {
    return (
      <Card
        className="p-3 pl-4 flex flex-wrap items-center gap-3"
        data-testid="setup-checklist"
      >
        <BoxikIcon name="box" size={18} className="text-[var(--texto-3)]" />
        <span className="text-[14px] font-medium">Preparemos tu lavadero</span>
        <span className="font-mono-data text-[12px] text-[var(--texto-3)]">
          {s.done}/{s.total}
        </span>
        <div className="flex-1 min-w-[80px] max-w-[200px]">{progressBar}</div>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="ml-auto"
          onClick={() => {
            persist("in_progress", false);
          }}
        >
          Ver pasos
        </Button>
      </Card>
    );
  }

  const ready = s.essentialsDone && variant === "panel" && !showPending;

  return (
    <Card className="p-5 space-y-4" data-testid="setup-checklist">
      {ready ? (
        <div className="flex flex-wrap items-start gap-4">
          <div
            aria-hidden="true"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[var(--listo-fondo)] text-[var(--listo)]"
          >
            <BoxikIcon name="listo" size={22} />
          </div>
          <div className="flex-1 min-w-[220px]">
            <h2 className="font-display text-[18px] leading-[26px]">
              ¡Tu lavadero ya está listo para operar!
            </h2>
            <p className="text-[14px] text-[var(--texto-2)]">
              Completaste lo indispensable. Ya podés tomar turnos, recibir
              vehículos y cobrar con Boxik.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {s.done < s.total && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setShowPending(true);
                }}
              >
                Ver lo opcional
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() => {
                persist("completed");
              }}
            >
              Entendido
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-[18px] leading-[26px]">
                Preparemos tu lavadero.
              </h2>
              <p className="text-[14px] text-[var(--texto-3)]">
                Completá estos pasos para comenzar a trabajar con Boxik.
              </p>
            </div>
            {variant === "panel" && (
              <div className="flex gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  onClick={() => {
                    persist("in_progress", true);
                  }}
                >
                  Minimizar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  onClick={() => {
                    persist("skipped");
                    toast("Lo retomás cuando quieras desde Ayuda.");
                  }}
                >
                  Ocultar
                </Button>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[12px] text-[var(--texto-3)]">
              <span>
                {s.essentialsDone
                  ? "Indispensables completos"
                  : s.essentialsPending === 1
                    ? "1 paso indispensable pendiente"
                    : `${String(s.essentialsPending)} pasos indispensables pendientes`}
              </span>
              <span className="font-mono-data">
                {s.done} de {s.total}
              </span>
            </div>
            {progressBar}
          </div>

          {TIERS.map((tier) => {
            const group = tasks.filter((t) => t.tier === tier);
            if (group.length === 0) return null;
            return (
              <section key={tier} className="space-y-1">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--texto-3)] pt-1">
                  {TIER_LABEL[tier]}
                </h3>
                <ul className="divide-y divide-[var(--borde)]">
                  {group.map((task) => {
                    const done = status[task.flag];
                    return (
                      <li
                        key={task.flag}
                        className="flex flex-wrap items-center gap-3 py-2.5"
                        data-setup-task={task.flag}
                        data-done={done ? "true" : "false"}
                      >
                        <span
                          aria-hidden="true"
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] border ${
                            done
                              ? "border-transparent bg-[var(--listo-fondo)] text-[var(--listo)]"
                              : "border-[var(--borde-campo)]"
                          }`}
                        >
                          {done && <BoxikIcon name="listo" size={14} />}
                        </span>
                        <div className="flex-1 min-w-[180px]">
                          <div
                            className={`text-[14px] font-medium ${
                              done ? "text-[var(--texto-3)]" : ""
                            }`}
                          >
                            {task.title}
                            <span className="sr-only">
                              {done ? " (hecho)" : " (pendiente)"}
                            </span>
                          </div>
                          <div className="text-[13px] text-[var(--texto-3)]">
                            {task.description}
                          </div>
                        </div>
                        {done ? (
                          <Badge variant="success">Hecho</Badge>
                        ) : (
                          <Button asChild size="sm" variant="secondary">
                            <Link to={`${basePath}/${task.route}`}>
                              {task.actionLabel}
                            </Link>
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </>
      )}
    </Card>
  );
}
