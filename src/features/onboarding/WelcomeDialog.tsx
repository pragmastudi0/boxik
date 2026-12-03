import { useAuth } from "@/features/auth/useAuth";
import { useWorkspace } from "@/features/workspaces/useWorkspace";
import { BoxikLogoHorizontal } from "@/shared/components/BoxikIcons";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/ui/dialog";
import { useOnboarding } from "./onboarding-context";
import { greetingName, resolveTour } from "./resolve";
import { useTourController } from "./tour-context";
import { GENERAL_TOUR_ID, GENERAL_TOUR_VERSION, getGeneralTour } from "./tours";

/** Bienvenida del primer ingreso al workspace. Se muestra una sola vez: comenzar u omitir quedan guardados. */
export function WelcomeDialog() {
  const { profile } = useAuth();
  const { activeWorkspace } = useWorkspace();
  const { rows, save, roleProfile, tourContext } = useOnboarding();
  const { start, activeTourId } = useTourController();

  const general = rows.find((r) => r.tour_id === GENERAL_TOUR_ID);
  const stepCount = resolveTour(getGeneralTour(roleProfile), tourContext).steps
    .length;
  const open = !general && !activeTourId && stepCount > 0;
  const name = greetingName(profile?.full_name);

  const explore = () => {
    save({
      tourId: GENERAL_TOUR_ID,
      version: GENERAL_TOUR_VERSION,
      status: "skipped",
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) explore();
      }}
    >
      <DialogContent
        className="max-w-[440px] overflow-hidden"
        data-testid="onboarding-welcome"
      >
        <div className="relative bg-[#101418] px-6 pt-6 pb-7 text-[#F5F6F6]">
          <BoxikLogoHorizontal height={26} variant="negativo" />
          {/* Detalle de marca: la grilla de boxes, con el box activo en Naranja Señal */}
          <div
            aria-hidden="true"
            className="absolute right-6 top-6 grid grid-cols-3 gap-1.5"
          >
            {Array.from({ length: 6 }, (_, i) => (
              <span
                key={i}
                className={`h-3 w-3 rounded-[3px] ${
                  i === 4 ? "bg-[#FF5A1F]" : "bg-[#F5F6F6]/[0.14]"
                }`}
              />
            ))}
          </div>
          <DialogTitle className="mt-6 font-display text-[24px] leading-[30px] text-[#F5F6F6]">
            {name ? `¡Bienvenido a Boxik, ${name}!` : "¡Bienvenido a Boxik!"}
          </DialogTitle>
          {activeWorkspace && (
            <p className="mt-1 text-[13px] text-[#A9B0B6]">
              {activeWorkspace.name} · {activeWorkspace.role_name}
            </p>
          )}
        </div>
        <div className="px-6 pt-5 pb-6 space-y-5">
          <DialogDescription className="text-[15px] leading-[22px]">
            Vamos a mostrarte cómo utilizar las herramientas que necesitás para
            gestionar tu lavadero.
          </DialogDescription>
          <p className="font-mono-data text-[12px] text-[var(--texto-3)]">
            {stepCount} pasos · menos de 2 minutos · lo podés pausar
          </p>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
            <Button type="button" variant="secondary" onClick={explore}>
              Explorar por mi cuenta
            </Button>
            <Button
              type="button"
              onClick={() => {
                start(GENERAL_TOUR_ID);
              }}
            >
              Comenzar recorrido
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
