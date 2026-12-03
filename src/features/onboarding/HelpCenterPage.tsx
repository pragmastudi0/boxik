import { useState } from "react";
import { useWorkspace } from "@/features/workspaces/useWorkspace";
import { BoxikIcon } from "@/shared/components/BoxikIcons";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { ManualView } from "./ManualView";
import { useOnboarding } from "./onboarding-context";
import { hasUpdate, isTourAvailable, resolveTour, statusOf } from "./resolve";
import { SetupChecklist } from "./SetupChecklist";
import { SETUP_CHECKLIST_ID, SETUP_CHECKLIST_VERSION } from "./setup-tasks";
import { useTourController } from "./tour-context";
import { MODULE_TOURS, getGeneralTour } from "./tours";
import type { TourDefinition, TourProgressRow } from "./types";

const STATUS_BADGE = {
  not_started: { label: "Sin empezar", variant: "neutral" },
  in_progress: { label: "En curso", variant: "warning" },
  completed: { label: "Completado", variant: "success" },
  skipped: { label: "Omitido", variant: "neutral" },
} as const;

function TourCard({
  tour,
  progress,
  featured = false,
}: {
  tour: TourDefinition;
  progress: TourProgressRow | undefined;
  featured?: boolean;
}) {
  const { tourContext } = useOnboarding();
  const { start } = useTourController();
  const status = statusOf(progress);
  const updated = hasUpdate(tour, progress);
  const steps = resolveTour(tour, tourContext).steps;
  const badge = STATUS_BADGE[status];

  return (
    <Card
      className={`p-5 flex flex-col gap-3 ${featured ? "md:flex-row md:items-center" : ""}`}
      data-testid={`help-tour-${tour.id}`}
    >
      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[16px] font-semibold">{tour.title}</h2>
          <Badge variant={badge.variant}>{badge.label}</Badge>
          {updated && <Badge variant="accent">Actualizado</Badge>}
        </div>
        <p className="text-[14px] text-[var(--texto-3)]">{tour.summary}</p>
        {!featured && (
          <details className="group text-[13px]">
            <summary className="cursor-pointer font-medium text-[var(--texto-2)] focus-boxik rounded-[4px] w-fit">
              Qué incluye ({steps.length} pasos)
            </summary>
            <ol className="mt-2 space-y-1.5 pl-1">
              {steps.map((s, i) => (
                <li key={s.id} className="flex gap-2">
                  <span className="font-mono-data text-[11px] text-[var(--texto-3)] pt-[2px] w-4 shrink-0">
                    {i + 1}
                  </span>
                  <span>
                    <span className="font-medium">{s.title}.</span>{" "}
                    <span className="text-[var(--texto-3)]">{s.body}</span>
                  </span>
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {status === "in_progress" && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              start(tour.id, { resume: true });
            }}
          >
            Retomar
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant={status === "in_progress" ? "secondary" : "primary"}
          onClick={() => {
            start(tour.id);
          }}
        >
          {status === "not_started"
            ? "Comenzar"
            : status === "in_progress"
              ? "Desde el inicio"
              : "Volver a hacerlo"}
        </Button>
      </div>
    </Card>
  );
}

export function HelpCenterPage() {
  const { hasPermission } = useWorkspace();
  const { rows, roleProfile, tourContext, save } = useOnboarding();
  const [manualOpen, setManualOpen] = useState(false);

  const general = getGeneralTour(roleProfile);
  const modules = MODULE_TOURS.filter((t) => isTourAvailable(t, tourContext));
  const find = (id: string) => rows.find((r) => r.tour_id === id);
  const checklistRow = find(SETUP_CHECKLIST_ID);
  const checklistHidden =
    checklistRow?.status === "skipped" || checklistRow?.status === "completed";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[24px] leading-[32px]">
          Cómo usar Boxik
        </h1>
        <p className="text-[14px] text-[var(--texto-3)]">
          Guías sobre tus pantallas reales, a tu ritmo. Ninguna guía guarda ni
          modifica datos: las operaciones las confirmás vos.
        </p>
      </div>

      <TourCard tour={general} progress={find(general.id)} featured />

      {hasPermission("workspace.settings.manage") && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[var(--texto-3)]">
              Puesta en marcha
            </h2>
            {checklistHidden && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  save({
                    tourId: SETUP_CHECKLIST_ID,
                    version: SETUP_CHECKLIST_VERSION,
                    status: "in_progress",
                    collapsed: false,
                  });
                }}
              >
                Mostrar en el Panel
              </Button>
            )}
          </div>
          <SetupChecklist variant="help" />
        </section>
      )}

      {modules.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[var(--texto-3)]">
            Guías por módulo
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {modules.map((t) => (
              <TourCard key={t.id} tour={t} progress={find(t.id)} />
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <Card className="p-5 flex flex-wrap items-center gap-3">
          <BoxikIcon
            name="reportes"
            size={22}
            className="text-[var(--texto-3)]"
          />
          <div className="flex-1 min-w-[200px]">
            <h2 className="text-[16px] font-semibold">Manual de usuario</h2>
            <p className="text-[14px] text-[var(--texto-3)]">
              Todo lo que hace Boxik hoy, por tarea. Algunas secciones pueden no
              aplicar a tu rol.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            aria-expanded={manualOpen}
            aria-controls="manual-contenido"
            onClick={() => {
              setManualOpen((o) => !o);
            }}
          >
            {manualOpen ? "Ocultar manual" : "Leer el manual"}
          </Button>
        </Card>
        {manualOpen && (
          <Card id="manual-contenido" className="p-5 md:p-6">
            <ManualView />
          </Card>
        )}
      </section>
    </div>
  );
}
