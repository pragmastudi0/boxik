import { expect, test } from "@playwright/test";

test.describe("Fases 3-7 — Operación integral, finanzas, CRM WhatsApp, D-08 y Dashboard", () => {
  test("owner.a recorre flujo operativo completo y visualiza Dashboard con gráficos Recharts", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login");
    await page.fill("#login-email", "owner.a@test.local");
    await page.fill("#login-password", "BoxikLocal#2026");
    await page.getByRole("button", { name: "Entrar a Boxik" }).click();

    await expect(page).toHaveURL(/\/w\/del-parque$/);
    await expect(
      page.getByRole("heading", { name: "Lavadero Del Parque" }),
    ).toBeVisible();
    await expect(
      page.getByText("Evolución de ingresos vs egresos"),
    ).toBeVisible();
    await expect(
      page.locator(".recharts-responsive-container").first(),
    ).toBeVisible();

    await page.screenshot({
      path: "test-results/phase7-dashboard-light.png",
      fullPage: true,
    });

    // Crear nuevo cliente en Clientes
    await page.getByRole("link", { name: "Clientes", exact: true }).click();
    await expect(page).toHaveURL(/\/w\/del-parque\/clientes$/);
    await page.getByRole("button", { name: "Nuevo cliente" }).click();
    const uniqueName = `Cliente E2E ${String(Date.now()).slice(-4)}`;
    await page.fill("#cust-name", uniqueName);
    await page.fill("#cust-phone", "11 5050 6060");
    await page.getByRole("button", { name: "Crear cliente" }).click();
    await expect(page.getByText(uniqueName)).toBeVisible();

    // Crear vehículo para ese cliente (patente única por corrida)
    const uniqueDigits = String(Date.now()).slice(-3);
    const uniquePlate = `AG ${uniqueDigits} HK`;
    await page.getByRole("link", { name: "Vehículos", exact: true }).click();
    await expect(page).toHaveURL(/\/w\/del-parque\/vehiculos$/);
    await page.getByRole("button", { name: "Nuevo vehículo" }).click();
    await page.selectOption("#veh-cust", { label: uniqueName });
    await page.fill("#veh-plate", uniquePlate);
    await page.fill("#veh-brand", "Honda");
    await page.fill("#veh-model", "HR-V");
    await page.getByRole("button", { name: "Crear vehículo" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText(uniquePlate)).toBeVisible();

    // Revisar Agenda y abrir turno existente
    await page.getByRole("link", { name: "Agenda", exact: true }).click();
    await expect(page).toHaveURL(/\/w\/del-parque\/agenda$/);
    await expect(page.getByText("Box 1 · Express")).toBeVisible();

    // Revisar Caja y finanzas
    await page
      .getByRole("link", { name: "Caja y finanzas", exact: true })
      .click();
    await expect(page).toHaveURL(/\/w\/del-parque\/caja$/);
    await expect(page.getByText("Sesión de caja abierta")).toBeVisible();

    // CRM y enlace seguro WhatsApp
    await page
      .getByRole("link", { name: "CRM y WhatsApp", exact: true })
      .click();
    await expect(page).toHaveURL(/\/w\/del-parque\/crm$/);
    await page.getByRole("button", { name: "WhatsApp" }).first().click();
    const waLink = page.getByRole("link", { name: "Abrir en WhatsApp" });
    await expect(waLink).toHaveAttribute("href", /^https:\/\/wa\.me\//);
    await expect(waLink).toHaveAttribute("rel", /noopener/);
    await page.getByRole("button", { name: "Cerrar" }).click();

    // Auditoría
    await page.getByRole("link", { name: "Auditoría", exact: true }).click();
    await expect(page).toHaveURL(/\/w\/del-parque\/auditoria$/);
    await expect(
      page.getByRole("heading", { name: /Auditoría/i }),
    ).toBeVisible();
  });

  test("oper.a (D-08) accede únicamente a Mis trabajos sin exposición de clientes ni caja", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.fill("#login-email", "oper.a@test.local");
    await page.fill("#login-password", "BoxikLocal#2026");
    await page.getByRole("button", { name: "Entrar a Boxik" }).click();

    await expect(page).toHaveURL(/\/w\/del-parque\/trabajos$/);
    await expect(
      page.getByRole("heading", { name: "Mis trabajos asignados" }),
    ).toBeVisible();
    await expect(page.getByText("AD123XY")).toBeVisible();

    // Sin teléfono ni links restringidos
    await expect(page.getByText("+54911")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Clientes" })).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Caja y finanzas" }),
    ).toHaveCount(0);
  });
});
