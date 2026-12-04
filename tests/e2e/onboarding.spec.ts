import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  LOCAL_PASSWORD,
  ROLE_ADMIN_ID,
  ROLE_OPER_ID,
  ROLE_OWNER_ID,
  ROLE_RECEP_ID,
  WS_A_ID,
  WS_B_ID,
  createTestFixtureAdminClient,
  signInAs,
} from "../integration/helpers/supabase";

/**
 * Onboarding con usuarios propios: cada prueba crea una persona nueva (primer ingreso real)
 * y la suma a un workspace del seed. No toca el progreso de los usuarios del seed.
 */

async function newMember(
  label: string,
  memberships: { workspaceId: string; roleId: string }[],
  fullName = "Lucía Prueba",
): Promise<string> {
  const admin = createTestFixtureAdminClient();
  const email = `onb.${label}.${String(Date.now())}.${String(Math.floor(Math.random() * 1e6))}@test.local`;
  const create = () =>
    admin.auth.admin.createUser({
      email,
      password: LOCAL_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
  let { data, error } = await create();
  // Auth local marca como reintentables sus demoras transitorias
  for (let i = 0; i < 2 && error?.name === "AuthRetryableFetchError"; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    ({ data, error } = await create());
  }
  expect(error).toBeNull();
  const userId = data.user?.id ?? "";
  for (const m of memberships) {
    const { error: memberError } = await admin
      .from("workspace_members")
      .insert({
        workspace_id: m.workspaceId,
        user_id: userId,
        role_id: m.roleId,
        status: "active",
      });
    expect(memberError).toBeNull();
  }
  return email;
}

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.fill("#login-email", email);
  await page.fill("#login-password", LOCAL_PASSWORD);
  await page.getByRole("button", { name: "Entrar a Boxik" }).click();
}

/** Descarta la bienvenida y espera que el servidor guarde la decisión antes de seguir. */
async function exploreOnMyOwn(page: Page) {
  const saved = page.waitForResponse(
    (r) => r.url().includes("/rpc/save_onboarding_progress") && r.ok(),
  );
  await page
    .getByTestId("onboarding-welcome")
    .getByRole("button", { name: "Explorar por mi cuenta" })
    .click();
  await saved;
  await expect(page.getByTestId("onboarding-welcome")).toHaveCount(0);
}

const tourPopover = (page: Page) => page.locator("[data-tour-popover]");

async function currentStep(page: Page): Promise<[number, number] | null> {
  const popover = tourPopover(page);
  if ((await popover.count()) === 0) return null;
  const m = /Paso (\d+) de (\d+)/.exec((await popover.textContent()) ?? "");
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** Avanza un paso esperando que el siguiente se ubique; en el último, finaliza. */
async function advance(page: Page): Promise<"next" | "done"> {
  await expect(tourPopover(page)).toBeVisible();
  const step = await currentStep(page);
  if (!step) throw new Error("Sin paso visible");
  const [n, total] = step;
  if (n === total) {
    await page.getByRole("button", { name: "Finalizar", exact: true }).click();
    await expect(tourPopover(page)).toHaveCount(0);
    return "done";
  }
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await expect
    .poll(async () => (await currentStep(page))?.[0])
    .toBeGreaterThan(n);
  return "next";
}

async function businessCounts(workspaceId: string) {
  const admin = createTestFixtureAdminClient();
  const counts: Record<string, number> = {};
  for (const table of [
    "customers",
    "vehicles",
    "appointments",
    "payments",
    "expenses",
    "cash_sessions",
  ] as const) {
    const { count } = await admin
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId);
    counts[table] = count ?? 0;
  }
  return counts;
}

async function newDevice(browser: Browser, email: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page, email);
  return { context, page };
}

test.describe("Onboarding", () => {
  test("Dueño: bienvenida personalizada, recorrido completo y checklist con datos reales", async ({
    page,
  }) => {
    const email = await newMember("owner", [
      { workspaceId: WS_B_ID, roleId: ROLE_OWNER_ID },
    ]);
    const before = await businessCounts(WS_B_ID);
    await login(page, email);

    const welcome = page.getByTestId("onboarding-welcome");
    await expect(welcome).toBeVisible();
    await expect(
      welcome.getByRole("heading", { name: "¡Bienvenido a Boxik, Lucía!" }),
    ).toBeVisible();
    await expect(welcome.getByRole("img", { name: "boxik" })).toBeVisible();

    await welcome.getByRole("button", { name: "Comenzar recorrido" }).click();
    await expect(tourPopover(page)).toContainText(/Paso 1 de \d+/);

    // El recorrido navega entre rutas reales
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      seen.add(new URL(page.url()).pathname);
      if ((await advance(page)) === "done") break;
    }
    expect([...seen]).toEqual(
      expect.arrayContaining([
        "/w/autospa-norte/agenda",
        "/w/autospa-norte/caja",
        "/w/autospa-norte/configuracion",
      ]),
    );
    await expect(tourPopover(page)).toHaveCount(0);

    // Persistido: no vuelve a aparecer
    await page.goto("/w/autospa-norte");
    await expect(page.getByTestId("setup-checklist")).toBeVisible();
    await expect(page.getByTestId("onboarding-welcome")).toHaveCount(0);

    // El checklist refleja la base: B tiene box, servicio, cliente y turno; no tiene dirección
    const checklist = page.getByTestId("setup-checklist");
    await expect(checklist.getByText("Preparemos tu lavadero.")).toBeVisible();
    await expect(
      checklist.locator('[data-setup-task="boxes"]'),
    ).toHaveAttribute("data-done", "true");
    await expect(
      checklist.locator('[data-setup-task="services"]'),
    ).toHaveAttribute("data-done", "true");
    await expect(
      checklist.locator('[data-setup-task="business_profile"]'),
    ).toHaveAttribute("data-done", "false");

    // Minimizar y retomar quedan guardados
    await checklist.getByRole("button", { name: "Minimizar" }).click();
    await expect(
      checklist.getByRole("button", { name: "Ver pasos" }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page
        .getByTestId("setup-checklist")
        .getByRole("button", { name: "Ver pasos" }),
    ).toBeVisible();

    expect(await businessCounts(WS_B_ID)).toEqual(before);
  });

  test("Recepción: explorar por su cuenta no repite la bienvenida", async ({
    page,
  }) => {
    const email = await newMember("recep", [
      { workspaceId: WS_A_ID, roleId: ROLE_RECEP_ID },
    ]);
    await login(page, email);
    await exploreOnMyOwn(page);
    await expect(page.getByTestId("onboarding-welcome")).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("onboarding-welcome")).toHaveCount(0);

    // Sin permiso de configuración no ve el checklist del lavadero
    await expect(page.getByTestId("setup-checklist")).toHaveCount(0);

    await page.goto("/w/del-parque/ayuda");
    const general = page.getByTestId("help-tour-general");
    await expect(general).toContainText("Omitido");
    // Solo las guías de su rol
    await expect(page.getByTestId("help-tour-module.agenda")).toBeVisible();
    await expect(page.getByTestId("help-tour-module.finance")).toBeVisible();
    await expect(page.getByTestId("help-tour-module.settings")).toHaveCount(0);
  });

  test("Administración: interrumpe y retoma desde otro dispositivo", async ({
    page,
    browser,
  }) => {
    const email = await newMember("admin", [
      { workspaceId: WS_A_ID, roleId: ROLE_ADMIN_ID },
    ]);
    await login(page, email);
    await page
      .getByTestId("onboarding-welcome")
      .getByRole("button", { name: "Comenzar recorrido" })
      .click();
    await expect(tourPopover(page)).toContainText(/Paso 1 de/);
    await page.getByRole("button", { name: "Siguiente", exact: true }).click();
    await page.getByRole("button", { name: "Siguiente", exact: true }).click();
    await expect(tourPopover(page)).toContainText(/Paso 3 de/);
    await page.keyboard.press("Escape");
    await expect(tourPopover(page)).toHaveCount(0);

    // Otro navegador = otro dispositivo, sin datos locales
    const other = await newDevice(browser, email);
    await expect(other.page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(other.page.getByTestId("onboarding-welcome")).toHaveCount(0);
    await other.page.locator('[data-tour="shell-help"]:visible').click();
    await other.page
      .getByRole("menuitem", { name: /Retomar recorrido/ })
      .click();
    await expect(tourPopover(other.page)).toContainText(/Paso 3 de/);
    await other.context.close();
  });

  test("Operador en el celular: recorrido corto, sin finanzas y sin desbordes", async ({
    browser,
  }) => {
    const email = await newMember("oper", [
      { workspaceId: WS_A_ID, roleId: ROLE_OPER_ID },
    ]);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    await login(page, email);
    await page
      .getByTestId("onboarding-welcome")
      .getByRole("button", { name: "Comenzar recorrido" })
      .click();

    const popover = tourPopover(page);
    await expect(popover).toContainText(/Paso 1 de [2-4](?!\d)/);
    const texts: string[] = [];
    for (let i = 0; i < 6; i++) {
      await expect(popover).toBeVisible();
      texts.push((await popover.textContent()) ?? "");
      // Medir con la animación de entrada terminada
      await popover.evaluate((el) =>
        Promise.all(el.getAnimations().map((a) => a.finished)),
      );
      const box = await popover.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(390);
        expect(box.y + box.height).toBeLessThanOrEqual(844);
      }
      if ((await advance(page)) === "done") break;
    }
    expect(texts.join(" ")).toContain("Tus trabajos asignados");
    expect(texts.join(" ")).not.toMatch(/caja|cobro|egreso|tel[eé]fono/i);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
    await context.close();
  });

  test("Cambio de workspace: cada contexto tiene su propio onboarding", async ({
    page,
  }) => {
    const email = await newMember("multi", [
      { workspaceId: WS_A_ID, roleId: ROLE_OWNER_ID },
      { workspaceId: WS_B_ID, roleId: ROLE_OPER_ID },
    ]);
    await login(page, email);
    await page
      .getByRole("button", { name: "Ingresar al espacio" })
      .first()
      .waitFor();
    await page.goto("/w/del-parque");
    await exploreOnMyOwn(page);

    await page.goto("/w/autospa-norte/trabajos");
    const welcome = page.getByTestId("onboarding-welcome");
    await expect(welcome).toBeVisible();
    await expect(welcome).toContainText("Operador");
    await welcome.getByRole("button", { name: "Comenzar recorrido" }).click();
    await expect(tourPopover(page)).toContainText("Tu recorrido como Operador");

    // Volver al primero no reabre su bienvenida
    await page.keyboard.press("Escape");
    await page.goto("/w/del-parque");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("onboarding-welcome")).toHaveCount(0);

    // Lo guardado es de esta persona y de cada workspace
    const { client } = await signInAs(email);
    const { data } = await client
      .from("onboarding_progress")
      .select("workspace_id, tour_id, status")
      .order("workspace_id");
    expect(data).toEqual([
      { workspace_id: WS_A_ID, tour_id: "general", status: "skipped" },
      { workspace_id: WS_B_ID, tour_id: "general", status: "in_progress" },
    ]);
  });

  test("Guía de Agenda: usa el formulario real sin crear nada", async ({
    page,
  }) => {
    const email = await newMember("agenda", [
      { workspaceId: WS_B_ID, roleId: ROLE_OWNER_ID },
    ]);
    const before = await businessCounts(WS_B_ID);
    await login(page, email);
    await exploreOnMyOwn(page);
    await page.goto("/w/autospa-norte/agenda");
    await expect(page.getByRole("heading", { name: "Agenda" })).toBeVisible();

    await page.locator('[data-tour="shell-help"]:visible').click();
    await page.getByRole("menuitem", { name: /Guía de esta pantalla/ }).click();
    await expect(tourPopover(page)).toContainText("Organizá tus turnos");

    // Avanza hasta el paso del botón real y lo usa
    for (let i = 0; i < 5; i++) {
      if (
        (await tourPopover(page).textContent())?.includes(
          "Nuevo turno o recepción",
        )
      ) {
        break;
      }
      await advance(page);
    }
    await page.locator('[data-tour="agenda-new"]').click();
    await expect(tourPopover(page)).toContainText(
      /¿Llegó sin turno\?|Buscá por patente/,
    );
    await expect(
      page.getByRole("dialog", { name: "Nuevo turno o recepción" }),
    ).toBeVisible();

    // Enseña el circuito nuevo, en orden y sobre el formulario real
    const seen: string[] = [];
    for (let i = 0; i < 20; i++) {
      seen.push((await tourPopover(page).textContent()) ?? "");
      if ((await advance(page)) === "done") break;
    }
    const steps = [
      "1. Buscá por patente, teléfono o nombre",
      "2. Elegí o registrá en el momento",
      "3. Servicios",
      "4. Box, fecha y hora",
      "5. Confirmá el turno o la recepción",
    ].map((t) => seen.findIndex((s) => s.includes(t)));
    expect(steps.every((i) => i >= 0)).toBe(true);
    expect([...steps].sort((a, b) => a - b)).toEqual(steps);
    expect(seen.join(" ")).toContain(
      "Registrar un cliente nuevo con su vehículo.",
    );
    expect(seen.join(" ")).not.toMatch(/cargados antes|registralo antes/);
    // El formulario sigue abierto: confirmar es decisión de la persona
    const form = page.getByRole("dialog", { name: "Nuevo turno o recepción" });
    await expect(form).toBeVisible();
    await form.getByRole("button", { name: "Cancelar" }).click();
    await expect(form).toHaveCount(0);

    expect(await businessCounts(WS_B_ID)).toEqual(before);
  });

  test("Modo oscuro: el globo usa la superficie oscura", async ({ page }) => {
    const email = await newMember("dark", [
      { workspaceId: WS_B_ID, roleId: ROLE_OWNER_ID },
    ]);
    await page.addInitScript(() => {
      localStorage.setItem("boxik-tema", "oscuro");
    });
    await login(page, email);
    await page
      .getByTestId("onboarding-welcome")
      .getByRole("button", { name: "Comenzar recorrido" })
      .click();
    const bg = await tourPopover(page).evaluate(
      (el) => window.getComputedStyle(el).backgroundColor,
    );
    expect(bg).toBe("rgb(26, 32, 38)");
  });
});
