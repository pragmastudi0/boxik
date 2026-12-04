import { useCallback, useMemo } from "react";
import { TourProvider } from "@/features/onboarding/TourProvider";
import { useTourController } from "@/features/onboarding/tour-context";
import type { TourContext } from "@/features/onboarding/types";
import { useOnboardingProgress } from "@/features/onboarding/useOnboardingProgress";
import { BoxikIcon } from "@/shared/components/BoxikIcons";
import { Button } from "@/shared/ui/button";
import { PLATFORM_TOUR } from "./platform-tour";

const EMPTY = new Set<string>();

/**
 * Onboarding de la consola SUPERADMIN. Se monta solo con sesión aal2 verificada:
 * el progreso se guarda sin workspace y la base exige MFA para leerlo o escribirlo.
 */
export function PlatformOnboarding({
  userId,
  children,
}: {
  userId: string;
  children: React.ReactNode;
}) {
  const progress = useOnboardingProgress(null, userId);
  const context = useMemo<TourContext>(
    () => ({ permissions: EMPTY, roleProfile: "custom", isMobile: false }),
    [],
  );
  const findTour = useCallback(
    (id: string) => (id === PLATFORM_TOUR.id ? PLATFORM_TOUR : undefined),
    [],
  );
  const row = progress.rows.find((r) => r.tour_id === PLATFORM_TOUR.id);

  return (
    <TourProvider
      context={context}
      findTour={findTour}
      progress={progress.rows}
      onSave={progress.save}
      theme="oscuro"
    >
      {progress.loaded && (
        <PlatformTourBar
          firstTime={!row}
          resumable={row?.status === "in_progress"}
          onDismiss={() => {
            progress.save({
              tourId: PLATFORM_TOUR.id,
              version: PLATFORM_TOUR.version,
              status: "skipped",
            });
          }}
        />
      )}
      {children}
    </TourProvider>
  );
}

function PlatformTourBar({
  firstTime,
  resumable,
  onDismiss,
}: {
  firstTime: boolean;
  resumable: boolean;
  onDismiss: () => void;
}) {
  const { start, activeTourId } = useTourController();
  if (activeTourId) return null;

  if (!firstTime) {
    return (
      <div className="flex justify-end">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          data-testid="platform-tour-start"
          onClick={() => {
            start(PLATFORM_TOUR.id, { resume: resumable });
          }}
        >
          <BoxikIcon name="ayuda" size={16} />
          {resumable ? "Retomar guía de la consola" : "Guía de la consola"}
        </Button>
      </div>
    );
  }

  return (
    <div
      className="rounded-[12px] border border-[#FF5A1F]/40 bg-[#1A2026] p-4 flex flex-wrap items-center gap-3"
      data-testid="platform-welcome"
    >
      <BoxikIcon name="ayuda" size={22} className="text-[#FF5A1F]" />
      <div className="flex-1 min-w-[220px]">
        <div className="text-[15px] font-semibold">
          Primera vez en la consola
        </div>
        <p className="text-[13px] text-[#A9B0B6]">
          Te mostramos en 7 pasos qué podés administrar desde acá.
        </p>
      </div>
      <Button type="button" size="sm" variant="secondary" onClick={onDismiss}>
        Ahora no
      </Button>
      <Button
        type="button"
        size="sm"
        onClick={() => {
          start(PLATFORM_TOUR.id);
        }}
      >
        Ver la guía
      </Button>
    </div>
  );
}
