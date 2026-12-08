import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

async function login(page: Page, email: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await page.fill("#login-email", email);
  await page.fill("#login-password", "BoxikLocal#2026");
  await page.getByRole("button", { name: "Entrar a Boxik" }).click();
  await expect(page).toHaveURL(/\/w\/del-parque/);
}

test.describe("Equipo: una pantalla y el puesto es el rol", () => {
  test("alta sin cuenta con puesto y acceso desde la misma fila", async ({
    page,
  }) => {
    await login(page, "owner.a@test.local");

    // La ruta anterior de Personal lleva a Equipo
    await page.goto("/w/del-parque/personal");
    await expect(page).toHaveURL(/\/w\/del-parque\/equipo$/);
    await expect(
      page.getByRole("heading", { name: "Equipo", exact: true }),
    ).toBeVisible();

    // Ficha y cuenta del seed en una sola fila, con el rol como puesto
    const tomas = page.locator("li", { hasText: "Tomás Operador A" });
    await expect(tomas).toHaveCount(1);
    await expect(tomas.getByText("Operador", { exact: true })).toBeVisible();
    await expect(tomas.getByText("Con acceso")).toBeVisible();

    const suffix = String(Date.now()).slice(-7);
    const name = `Lavador ${suffix}`;
    await page.getByRole("button", { name: "Nueva persona" }).click();
    await page.fill("#person-name", name);
    await page.selectOption("#person-role", { label: "Recepción" });
    await page.getByRole("button", { name: "Agregar" }).click();
    await expect(page.getByText("Persona agregada.")).toBeVisible();

    const row = page.locator("li", { hasText: name });
    await expect(row.getByText("Recepción", { exact: true })).toBeVisible();
    await expect(row.getByText("Sin acceso")).toBeVisible();

    // Dar acceso propone el puesto como rol y deja la invitación en la fila
    await row.getByRole("button", { name: "Dar acceso" }).click();
    await expect(page.locator("#inv-role")).toHaveValue(
      "10000000-0000-4000-8000-000000000003",
    );
    await page.fill("#inv-email", `lavador.${suffix}@test.local`);
    await page.getByRole("button", { name: "Enviar invitación" }).click();
    await expect(row.getByText("Invitación pendiente")).toBeVisible();
    await expect(row.getByText(`lavador.${suffix}@test.local`)).toBeVisible();
    await expect(page.locator("li", { hasText: name })).toHaveCount(1);
  });

  test("recepción ve al equipo sin acciones de acceso", async ({ page }) => {
    await login(page, "recep.a@test.local");
    await page.goto("/w/del-parque/equipo");
    await expect(
      page.getByRole("heading", { name: "Equipo", exact: true }),
    ).toBeVisible();
    await expect(
      page.locator("li", { hasText: "Mateo Detailing" }).getByText("Operador", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Invitar" })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Nueva persona" }),
    ).toHaveCount(0);
  });
});
