import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { waitForTarget } from "../dom";
import { useTourController } from "../tour-context";
import { TourProvider } from "../TourProvider";
import type {
  SaveProgressInput,
  TourContext,
  TourDefinition,
  TourProgressRow,
} from "../types";

const TOUR: TourDefinition = {
  id: "module.prueba",
  version: 1,
  title: "Prueba",
  summary: "",
  steps: [
    { id: "intro", title: "Introducción", body: "Hola" },
    {
      id: "uno",
      route: "agenda",
      target: "t-uno",
      title: "Elemento real",
      body: "Este existe",
    },
    {
      id: "falta",
      target: "no-existe",
      title: "No debería verse",
      body: "Elemento ausente",
    },
    {
      id: "restringido",
      target: "t-uno",
      anyPermission: ["cash.operate"],
      title: "Sin permiso",
      body: "No corresponde",
    },
    {
      id: "fin",
      target: "t-uno",
      title: "Último paso",
      body: "Terminamos",
    },
  ],
};

const CTX: TourContext = {
  permissions: new Set(["agenda.read"]),
  roleProfile: "receptionist",
  isMobile: false,
};

beforeAll(() => {
  // jsdom no calcula layout: los elementos marcados se consideran visibles
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const visible = this.hasAttribute("data-tour");
      return {
        x: 100,
        y: 100,
        top: 100,
        left: 100,
        bottom: visible ? 140 : 100,
        right: visible ? 220 : 100,
        width: visible ? 120 : 0,
        height: visible ? 40 : 0,
        toJSON: () => ({}),
      };
    },
  );
  Element.prototype.scrollIntoView = vi.fn();
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

afterAll(() => {
  vi.restoreAllMocks();
});

function Starter({ resume = false }: { resume?: boolean }) {
  const { start, activeTourId } = useTourController();
  return (
    <button
      type="button"
      onClick={() => {
        start(TOUR.id, { resume });
      }}
    >
      {activeTourId ? "en curso" : "Iniciar"}
    </button>
  );
}

function setup(progress: TourProgressRow[] = [], resume = false) {
  const onSave = vi.fn<(input: SaveProgressInput) => void>();
  const navigate = vi.fn<(path: string) => void>();
  render(
    <TourProvider
      context={CTX}
      findTour={(id) => (id === TOUR.id ? TOUR : undefined)}
      progress={progress}
      onSave={onSave}
      basePath="/w/lavadero"
      pathname="/w/lavadero"
      navigate={navigate}
      targetTimeoutMs={60}
    >
      <button type="button" data-tour="t-uno">
        Nuevo turno
      </button>
      <Starter resume={resume} />
    </TourProvider>,
  );
  return { onSave, navigate, user: userEvent.setup() };
}

async function currentStep() {
  return screen.findByRole("dialog");
}

describe("TourProvider", () => {
  it("recorre, navega, saltea lo que no existe y completa", async () => {
    const { onSave, navigate, user } = setup();
    await user.click(screen.getByRole("button", { name: "Iniciar" }));

    expect(await currentStep()).toHaveTextContent("Paso 1 de 4");
    expect(screen.getByRole("dialog")).toHaveTextContent("Introducción");

    await user.click(screen.getByRole("button", { name: "Siguiente" }));
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toHaveTextContent("Elemento real");
    });
    expect(navigate).toHaveBeenCalledWith("/w/lavadero/agenda");
    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({
        status: "in_progress",
        stepId: "uno",
        stepIndex: 1,
      }),
    );

    // "falta" no existe y "restringido" no corresponde: se saltean sin romper
    await user.click(screen.getByRole("button", { name: "Siguiente" }));
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toHaveTextContent("Último paso");
    });
    expect(screen.queryByText("Sin permiso")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveTextContent("Paso 4 de 4");

    // Hacia atrás también saltea el ausente
    await user.click(screen.getByRole("button", { name: "Anterior" }));
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toHaveTextContent("Elemento real");
    });
    await user.click(screen.getByRole("button", { name: "Siguiente" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Finalizar" })).toBeVisible();
    });
    await user.click(screen.getByRole("button", { name: "Finalizar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: "completed", tourId: TOUR.id }),
    );
  });

  it("Omitir guarda el recorrido como omitido", async () => {
    const { onSave, user } = setup();
    await user.click(screen.getByRole("button", { name: "Iniciar" }));
    await currentStep();
    await user.click(screen.getByRole("button", { name: "Omitir recorrido" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: "skipped" }),
    );
  });

  it("Escape pausa sin omitir: queda en curso para retomarlo", async () => {
    const { onSave, user } = setup();
    await user.click(screen.getByRole("button", { name: "Iniciar" }));
    await currentStep();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onSave.mock.calls.map((c) => c[0].status)).not.toContain("skipped");
    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: "in_progress" }),
    );
  });

  it("retoma desde el último paso guardado en otro dispositivo", async () => {
    const { user } = setup(
      [
        {
          tour_id: TOUR.id,
          tour_version: 1,
          status: "in_progress",
          last_step_id: "uno",
          last_step_index: 1,
          collapsed: false,
          started_at: null,
          completed_at: null,
          skipped_at: null,
        },
      ],
      true,
    );
    await user.click(screen.getByRole("button", { name: "Iniciar" }));
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toHaveTextContent("Paso 2 de 4");
    });
  });

  it("el teclado avanza con las flechas y el foco va al globo", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Iniciar" }));
    const dialog = await currentStep();
    await waitFor(() => {
      expect(dialog).toHaveFocus();
    });
    await act(async () => {
      await user.keyboard("{ArrowRight}");
    });
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toHaveTextContent("Paso 2 de 4");
    });
  });

  it("no ejecuta acciones de la interfaz: el elemento resaltado no recibe clics", async () => {
    const onClick = vi.fn();
    const { user } = setup();
    screen.getByRole("button", { name: "Nuevo turno" }).onclick = onClick;
    await user.click(screen.getByRole("button", { name: "Iniciar" }));
    await user.click(await screen.findByRole("button", { name: "Siguiente" }));
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toHaveTextContent("Elemento real");
    });
    expect(onClick).not.toHaveBeenCalled();
  });

  it("si la pantalla sigue cargando, espera el elemento en vez de saltearlo", async () => {
    const busy = document.createElement("div");
    busy.setAttribute("aria-busy", "true");
    busy.setAttribute("data-tour", "esqueleto");
    document.body.append(busy);
    const pending = waitForTarget("tarde", 50, new AbortController().signal);
    await new Promise((r) => setTimeout(r, 300));
    const late = document.createElement("button");
    late.setAttribute("data-tour", "tarde");
    document.body.append(late);
    busy.remove();
    await expect(pending).resolves.toBe(late);
    late.remove();
  });

  it("sin carga en curso, vencido el plazo lo da por ausente", async () => {
    await expect(
      waitForTarget("nunca", 50, new AbortController().signal),
    ).resolves.toBeNull();
  });
});
