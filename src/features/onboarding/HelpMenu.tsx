import { Link, useLocation } from "react-router";
import { BoxikIcon, type BoxikIconName } from "@/shared/components/BoxikIcons";
import { useOnboarding } from "./onboarding-context";
import { isTourAvailable, statusOf } from "./resolve";
import { useTourController } from "./tour-context";
import {
  GENERAL_TOUR_ID,
  MODULE_TOURS,
  getGeneralTour,
  moduleTourForPath,
} from "./tours";

const itemClass =
  "focus-boxik w-full flex items-start gap-2.5 rounded-[8px] px-3 py-2.5 text-left hover:bg-black/[0.04] cursor-pointer min-h-[44px]";

function Item({
  icon,
  title,
  hint,
  onClick,
}: {
  icon: BoxikIconName;
  title: string;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      className={itemClass}
      onClick={onClick}
    >
      <BoxikIcon
        name={icon}
        size={18}
        className="mt-0.5 text-[var(--texto-3)]"
      />
      <span className="min-w-0">
        <span className="block text-[14px] font-medium">{title}</span>
        {hint && (
          <span className="block text-[12px] text-[var(--texto-3)]">
            {hint}
          </span>
        )}
      </span>
    </button>
  );
}

/** Menú contextual de Ayuda del shell: guía de la pantalla actual, lo pendiente y el centro de ayuda. */
export function HelpMenu({ close }: { close: () => void }) {
  const { pathname } = useLocation();
  const { basePath, rows, tourContext, roleProfile } = useOnboarding();
  const { start } = useTourController();

  const relative = pathname.startsWith(basePath)
    ? pathname.slice(basePath.length).replace(/^\//, "")
    : "";
  const moduleTour = moduleTourForPath(relative);
  const contextual =
    moduleTour && isTourAvailable(moduleTour, tourContext) ? moduleTour : null;

  const titles = new Map<string, string>([
    [GENERAL_TOUR_ID, getGeneralTour(roleProfile).title],
    ...MODULE_TOURS.map((t) => [t.id, t.title] as [string, string]),
  ]);
  const pending = rows.find(
    (r) =>
      statusOf(r) === "in_progress" &&
      titles.has(r.tour_id) &&
      r.tour_id !== contextual?.id,
  );

  const run = (id: string, resume = false) => {
    close();
    start(id, { resume });
  };

  return (
    <div className="space-y-0.5">
      {contextual && (
        <Item
          icon="ayuda"
          title="Guía de esta pantalla"
          hint={contextual.title}
          onClick={() => {
            run(contextual.id);
          }}
        />
      )}
      {pending && (
        <Item
          icon="chevron-right"
          title="Retomar recorrido"
          hint={titles.get(pending.tour_id)}
          onClick={() => {
            run(pending.tour_id, true);
          }}
        />
      )}
      <Item
        icon="turno"
        title="Recorrido de bienvenida"
        hint="Lo esencial para tu rol"
        onClick={() => {
          run(GENERAL_TOUR_ID);
        }}
      />
      <Link
        to={`${basePath}/ayuda`}
        role="menuitem"
        className={itemClass}
        onClick={close}
      >
        <BoxikIcon
          name="reportes"
          size={18}
          className="mt-0.5 text-[var(--texto-3)]"
        />
        <span>
          <span className="block text-[14px] font-medium">Cómo usar Boxik</span>
          <span className="block text-[12px] text-[var(--texto-3)]">
            Guías por módulo y manual
          </span>
        </span>
      </Link>
    </div>
  );
}
