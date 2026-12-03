import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useLocation, useNavigate } from "react-router";
import { useAuth } from "@/features/auth/useAuth";
import { useWorkspace } from "@/features/workspaces/useWorkspace";
import {
  OnboardingStateContext,
  type OnboardingState,
} from "./onboarding-context";
import { resolveRoleProfile } from "./resolve";
import { findWorkspaceTour } from "./tours";
import { TourProvider } from "./TourProvider";
import type { TourContext } from "./types";
import { useOnboardingProgress } from "./useOnboardingProgress";
import { WelcomeDialog } from "./WelcomeDialog";

// Debajo de md el menú lateral se oculta: los pasos usan su objetivo móvil
const MOBILE_QUERY = "(max-width: 767px)";

function subscribeMobile(cb: () => void) {
  const mq = window.matchMedia(MOBILE_QUERY);
  mq.addEventListener("change", cb);
  return () => {
    mq.removeEventListener("change", cb);
  };
}

/**
 * Onboarding del workspace activo. Se monta dentro del shell, es decir, recién con
 * sesión, membresía activa y workspace activo resueltos. Montalo con `key={workspaceId}`.
 */
export function WorkspaceOnboarding({
  workspaceId,
  slug,
  roleKey,
  children,
}: {
  workspaceId: string;
  slug: string;
  roleKey: string;
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const { permissions, permissionsLoading } = useWorkspace();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isMobile = useSyncExternalStore(
    subscribeMobile,
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  );

  const progress = useOnboardingProgress(workspaceId, user?.id ?? null);
  const roleProfile = resolveRoleProfile(roleKey);
  const basePath = `/w/${slug}`;

  const tourContext = useMemo<TourContext>(
    () => ({ permissions, roleProfile, isMobile }),
    [permissions, roleProfile, isMobile],
  );
  const findTour = useCallback(
    (id: string) => findWorkspaceTour(id, roleProfile),
    [roleProfile],
  );
  const goTo = useCallback(
    (path: string) => {
      void navigate(path);
    },
    [navigate],
  );

  const state = useMemo<OnboardingState>(
    () => ({
      workspaceId,
      basePath,
      roleProfile,
      tourContext,
      rows: progress.rows,
      loaded: progress.loaded,
      save: progress.save,
    }),
    [
      workspaceId,
      basePath,
      roleProfile,
      tourContext,
      progress.rows,
      progress.loaded,
      progress.save,
    ],
  );

  // Los permisos efectivos llegan después del primer render: la bienvenida espera a tenerlos
  const permissionsReady = !permissionsLoading && permissions.size > 0;

  return (
    <OnboardingStateContext.Provider value={state}>
      <TourProvider
        context={tourContext}
        findTour={findTour}
        progress={progress.rows}
        onSave={progress.save}
        basePath={basePath}
        pathname={pathname}
        navigate={goTo}
      >
        {children}
        {permissionsReady && progress.loaded && <WelcomeDialog />}
      </TourProvider>
    </OnboardingStateContext.Provider>
  );
}
