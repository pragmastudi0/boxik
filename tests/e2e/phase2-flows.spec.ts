import fs from "node:fs";
import { expect, test } from "@playwright/test";

test.describe("Fase 2 — Auth, Multi-workspace, RBAC y SUPERADMIN", () => {
  test("redirige rutas protegidas sin sesión hacia /login", async ({
    page,
  }) => {
    await page.goto("/w/del-parque");
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole("heading", { name: "Iniciar sesión" }),
    ).toBeVisible();
  });

  test("usuario multi-workspace cambia entre A (Propietario) y B (Operador) en el mismo navegador", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.fill("#login-email", "multi@test.local");
    await page.fill("#login-password", "BoxikLocal#2026");
    await page.getByRole("button", { name: "Entrar a Boxik" }).click();

    await expect(page).toHaveURL(/\/espacios$/);
    await expect(
      page.getByRole("heading", { name: "Lavadero Del Parque" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "AutoSpa Norte" }),
    ).toBeVisible();

    // Ingresar a Workspace A (Propietario)
    await page
      .getByRole("button", { name: "Ingresar al espacio" })
      .first()
      .click();
    await expect(page).toHaveURL(/\/w\/autospa-norte|\/w\/del-parque/);
    // A está ordenado primero por nombre ("AutoSpa Norte" vs "Lavadero Del Parque"): entrar explícitamente a Del Parque
    await page.goto("/w/del-parque");
    await expect(
      page.getByRole("heading", { name: "Lavadero Del Parque" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Equipo y roles", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Configuración", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Auditoría", exact: true }),
    ).toBeVisible();

    // Cambiar a Workspace B (Operador): permisos administrativos desaparecen por completo
    await page.getByRole("button", { name: "Cambiar espacio" }).first().click();
    await expect(page).toHaveURL(/\/espacios$/);
    await page
      .getByRole("button", { name: "Ingresar al espacio" })
      .first()
      .click();
    await expect(page).toHaveURL(/\/w\/autospa-norte(\/trabajos)?$/);
    await expect(
      page.getByRole("heading", { name: "Mis trabajos asignados" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Equipo y roles" }),
    ).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Configuración" })).toHaveCount(
      0,
    );
    await expect(page.getByRole("link", { name: "Auditoría" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Clientes" })).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Caja y finanzas" }),
    ).toHaveCount(0);
  });

  test("workspace suspendido muestra pantalla informativa y permite exportación propia al Owner (D-06)", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.fill("#login-email", "owner.suspended@test.local");
    await page.fill("#login-password", "BoxikLocal#2026");
    await page.getByRole("button", { name: "Entrar a Boxik" }).click();

    await expect(page.getByText("Espacio suspendido")).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Exportar datos propios (JSON)" })
      .click();
    const download = await downloadPromise;
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    if (filePath) {
      const jsonText = fs.readFileSync(filePath, "utf8");
      expect(jsonText).toContain("suspendido-demo");
      expect(jsonText).toContain("suspended");
    }
  });

  test("usuario sin membresías activas ve pantalla sin espacios", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.fill("#login-email", "nomember@test.local");
    await page.fill("#login-password", "BoxikLocal#2026");
    await page.getByRole("button", { name: "Entrar a Boxik" }).click();

    await expect(page).toHaveURL(/\/sin-espacio$/);
    await expect(
      page.getByText("Sin espacios de trabajo activos"),
    ).toBeVisible();
  });

  test("usuario operativo no accede a /platform.html y el SW no cachea ni intercepta platform tras visitar /", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await page.evaluate(async () => {
      if ("serviceWorker" in navigator) {
        await navigator.serviceWorker.ready;
      }
    });

    await page.goto("/platform.html");
    await expect(
      page.getByRole("heading", { name: "Panel SUPERADMIN de plataforma" }),
    ).toBeVisible();
    await expect(page.locator('link[rel="manifest"]')).toHaveCount(0);

    await page.fill("#plat-email", "owner.a@test.local");
    await page.fill("#plat-pw", "BoxikLocal#2026");
    await page.getByRole("button", { name: "Ingresar a consola" }).click();

    await expect(page.getByText(/Acceso denegado/i)).toBeVisible();
    await expect(
      page.getByText("Empresas y lavaderos registrados"),
    ).toHaveCount(0);

    // Aunque "/" haya registrado SW en este origen, Cache Storage no debe contener nada de platform
    const cachedUrls = await page.evaluate(async () => {
      const names = await caches.keys();
      const urls: string[] = [];
      for (const name of names) {
        const cache = await caches.open(name);
        const reqs = await cache.keys();
        for (const req of reqs) urls.push(req.url);
      }
      return urls;
    });
    expect(cachedUrls.some((u) => u.includes("platform"))).toBe(false);

    // En modo offline, /platform.html debe ir a red (NetworkOnly) y NO recibir index.html del fallback SW
    await context.setOffline(true);
    let navFailed = false;
    try {
      await page.goto("/platform.html", { timeout: 5000 });
    } catch {
      navFailed = true;
    }
    expect(navFailed).toBe(true);
    await context.setOffline(false);
  });

  test("SUPERADMIN es obligado a completar MFA TOTP en /platform.html antes de operar", async ({
    page,
  }) => {
    await page.goto("/platform.html");
    await page.fill("#plat-email", "superadmin@pragma.test.local");
    await page.fill("#plat-pw", "BoxikLocal#2026");
    await page.getByRole("button", { name: "Ingresar a consola" }).click();

    await expect(
      page.getByText("Verificación MFA obligatoria (TOTP)"),
    ).toBeVisible();
    await expect(
      page.getByText("Empresas y lavaderos registrados"),
    ).toHaveCount(0);
  });
});
