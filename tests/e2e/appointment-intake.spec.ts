import type { Page } from "@playwright/test";
import {
  WS_A_ID,
  createTestFixtureAdminClient,
  signInAs,
} from "../integration/helpers/supabase";
import { expect, test } from "./fixtures";

/**
 * Alta rápida dentro de "Nuevo turno o recepción": buscar por patente, teléfono o nombre,
 * elegir o registrar en el momento y confirmar en una sola operación.
 */

async function login(page: Page, email: string, mobile = false) {
  await page.setViewportSize(
    mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  );
  await page.goto("/login");
  await page.fill("#login-email", email);
  await page.fill("#login-password", "BoxikLocal#2026");
  await page.getByRole("button", { name: "Entrar a Boxik" }).click();
  await expect(page).toHaveURL(/\/w\/del-parque/);
}

/** Día hábil lejano y al azar, para no chocar con otras corridas. */
function farDate(minDays: number): string {
  const day = new Date(
    Date.now() + (minDays + Math.floor(Math.random() * 3000)) * 86_400_000,
  );
  while (day.getUTCDay() === 0) day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

function randomPlate(): string {
  const L = "ABCDEFGHJKLMNPRSTUVWXYZ";
  const l = () => L.charAt(Math.floor(Math.random() * L.length));
  const d = () => String(Math.floor(Math.random() * 10));
  return `${l()}${l()}${d()}${d()}${d()}${l()}${l()}`;
}

async function openForm(page: Page, date: string) {
  await page.goto("/w/del-parque/agenda");
  await page.getByLabel("Fecha de la agenda").fill(date);
  await page.getByRole("button", { name: "Nuevo turno" }).first().click();
  const form = page.getByRole("dialog", { name: "Nuevo turno o recepción" });
  await expect(form).toBeVisible();
  // El buscador recibe el foco al abrir
  await expect(page.locator("#ag-search")).toBeFocused();
  return form;
}

async function setSlot(page: Page, date: string, time = "10:00") {
  await page.fill("#ag-date", date);
  await page.fill("#ag-time", time);
}

async function countWhere(
  table: "customers" | "vehicles",
  column: string,
  value: string,
): Promise<number> {
  const admin = createTestFixtureAdminClient();
  const { count } = await admin
    .from(table)
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", WS_A_ID)
    .eq(column, value);
  return count ?? 0;
}

test.describe("Alta rápida en el formulario de turnos", () => {
  test("cliente recurrente: la patente completa todo y el turno sale en menos de 20 segundos", async ({
    page,
  }) => {
    await login(page, "recep.a@test.local");
    const date = farDate(500);
    const started = Date.now();
    await openForm(page, date);

    await page.keyboard.type("ae456bc");
    const selected = page.getByTestId("intake-selected");
    await expect(selected).toContainText("Juan Pérez");
    await expect(selected).toContainText("Encontrado por patente");
    await expect(
      selected.getByRole("radio", { name: /AE 456 BC/ }),
    ).toHaveAttribute("aria-checked", "true");
    // Sin altas: no se muestran campos de registro
    await expect(page.locator("#ag-new-name")).toHaveCount(0);
    await expect(page.locator("#ag-new-plate")).toHaveCount(0);

    await setSlot(page, date, "09:00");
    await page.getByRole("button", { name: "Confirmar turno" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(Date.now() - started).toBeLessThan(20_000);
    await expect(page.getByText("09:00 –").first()).toBeVisible();
  });

  test("búsqueda por teléfono y vehículo nuevo para un cliente existente", async ({
    page,
  }) => {
    await login(page, "recep.a@test.local");
    const date = farDate(500);
    const plate = randomPlate();
    await openForm(page, date);

    await page.fill("#ag-search", "11 5588 1122");
    await page.getByRole("button", { name: /María Gómez/ }).click();
    const selected = page.getByTestId("intake-selected");
    await expect(
      selected.getByRole("radio", { name: /AD 123 XY/ }),
    ).toBeVisible();
    await selected
      .getByRole("radio", { name: "Registrar otro vehículo" })
      .click();
    // Solo los datos del vehículo: el cliente ya existe
    await expect(page.locator("#ag-new-name")).toHaveCount(0);
    await page.fill("#ag-new-plate", plate);
    await page.fill("#ag-new-brand", "Chevrolet");
    await page.fill("#ag-new-model", "Onix");
    await page.selectOption("#ag-new-type", "car");
    await setSlot(page, date, "11:00");

    const customersBefore = await countWhere(
      "customers",
      "full_name",
      "María Gómez",
    );
    await page
      .getByRole("button", { name: "Registrar vehículo y turno" })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const admin = createTestFixtureAdminClient();
    const { data } = await admin
      .from("vehicles")
      .select("customer_id, brand")
      .eq("workspace_id", WS_A_ID)
      .eq("plate_normalized", plate)
      .single();
    expect(data).toEqual({
      customer_id: "53000000-0000-4000-8000-000000000002",
      brand: "Chevrolet",
    });
    expect(await countWhere("customers", "full_name", "María Gómez")).toBe(
      customersBefore,
    );
  });

  test("celular: cliente y vehículo nuevos, sin patente, sin salir del formulario", async ({
    page,
  }) => {
    await login(page, "recep.a@test.local", true);
    const date = farDate(500);
    const name = `Nueva Clienta ${String(Date.now())}`;
    await openForm(page, date);

    await page.fill("#ag-search", name);
    await expect(
      page.getByText("No hay clientes ni vehículos con ese dato."),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Registrar nuevo cliente y vehículo" })
      .click();
    await expect(page.locator("#ag-new-name")).toHaveValue(name);
    await page.fill("#ag-new-phone", "11 6000 1234");
    await page.selectOption("#ag-new-plate-mode", "unplated");
    await expect(page.locator("#ag-new-plate")).toBeDisabled();
    await page.fill("#ag-new-brand", "Zanella");
    await page.fill("#ag-new-model", "Trailer");
    await page.selectOption("#ag-new-type", "other");
    await setSlot(page, date, "14:00");

    // Sin desplazamiento horizontal en 390 px
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: "test-results/intake-mobile.png" });

    await page
      .getByRole("button", { name: "Registrar cliente, vehículo y turno" })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const admin = createTestFixtureAdminClient();
    const { data } = await admin
      .from("customers")
      .select("id, phone_e164, vehicles(plate_format, plate_normalized, brand)")
      .eq("workspace_id", WS_A_ID)
      .eq("full_name", name)
      .single();
    expect(data?.phone_e164).toBe("+541160001234");
    expect(data?.vehicles).toEqual([
      { plate_format: "unplated", plate_normalized: null, brand: "Zanella" },
    ]);
  });

  test("cancelar no deja clientes ni vehículos", async ({ page }) => {
    await login(page, "recep.a@test.local");
    const name = `Cancelado ${String(Date.now())}`;
    const plate = randomPlate();
    await openForm(page, farDate(500));

    await page.fill("#ag-search", name);
    await page
      .getByRole("button", { name: "Registrar nuevo cliente y vehículo" })
      .click();
    await page.fill("#ag-new-plate", plate);
    await page.fill("#ag-new-brand", "Fiat");
    await page.fill("#ag-new-model", "Uno");
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    expect(await countWhere("customers", "full_name", name)).toBe(0);
    expect(await countWhere("vehicles", "plate_normalized", plate)).toBe(0);
  });

  test("conflicto de horario: no queda nada creado y el formulario conserva los datos", async ({
    page,
  }) => {
    const date = farDate(4000);
    // Ocupa el Box 1 a las 10:00 de ese día
    const { client: recepA } = await signInAs("recep.a@test.local");
    const [y, m, d] = date.split("-").map(Number);
    const slot = new Date(
      Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1, 13, 0),
    ).toISOString();
    const taken = await recepA.rpc("create_appointment", {
      p_workspace_id: WS_A_ID,
      p_customer_id: "53000000-0000-4000-8000-000000000003",
      p_vehicle_id: "54000000-0000-4000-8000-000000000003",
      p_box_id: "50000000-0000-4000-8000-000000000001",
      p_scheduled_start: slot,
      p_service_ids: ["52000000-0000-4000-8000-000000000001"],
    });
    expect(taken.error).toBeNull();

    await login(page, "recep.a@test.local");
    const name = `Choque ${String(Date.now())}`;
    const plate = randomPlate();
    const form = await openForm(page, date);
    await page.fill("#ag-search", name);
    await page
      .getByRole("button", { name: "Registrar nuevo cliente y vehículo" })
      .click();
    await page.fill("#ag-new-plate", plate);
    await page.fill("#ag-new-brand", "Fiat");
    await page.fill("#ag-new-model", "Uno");
    await page.selectOption("#ag-box", { label: "Box 1 · Express" });
    await setSlot(page, date, "10:00");
    await page
      .getByRole("button", { name: "Registrar cliente, vehículo y turno" })
      .click();

    await expect(
      page.getByText(/Ese box ya tiene un turno ocupado/),
    ).toBeVisible();
    await expect(form).toBeVisible();
    await expect(page.locator("#ag-new-name")).toHaveValue(name);
    await expect(page.locator("#ag-new-plate")).toHaveValue(plate);
    expect(await countWhere("customers", "full_name", name)).toBe(0);
    expect(await countWhere("vehicles", "plate_normalized", plate)).toBe(0);

    // Corrige el horario y confirma con los mismos datos
    await setSlot(page, date, "15:00");
    await page
      .getByRole("button", { name: "Registrar cliente, vehículo y turno" })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await countWhere("customers", "full_name", name)).toBe(1);
    expect(await countWhere("vehicles", "plate_normalized", plate)).toBe(1);

    if (typeof taken.data === "string") {
      await recepA.rpc("cancel_appointment", {
        p_appointment_id: taken.data,
        p_reason: "Limpieza test alta rápida",
      });
    }
  });

  test("patente de otro titular: avisa, no duplica y ofrece usar el titular registrado", async ({
    page,
  }) => {
    await login(page, "recep.a@test.local");
    await openForm(page, farDate(500));

    await page.fill("#ag-search", "María");
    await page.getByRole("button", { name: /María Gómez/ }).click();
    await page
      .getByTestId("intake-selected")
      .getByRole("radio", { name: "Registrar otro vehículo" })
      .click();
    await page.fill("#ag-new-plate", "AE 456 BC");
    await page.fill("#ag-new-brand", "Toyota");
    await page.fill("#ag-new-model", "Corolla");

    const warning = page.getByTestId("intake-plate-conflict");
    await expect(warning).toContainText("Juan Pérez");
    await expect(
      warning.getByRole("button", { name: /Transferir titularidad/ }),
    ).toBeVisible();
    await page.screenshot({ path: "test-results/intake-conflicto.png" });

    await warning
      .getByRole("button", { name: "Usar el titular registrado" })
      .click();
    await expect(page.getByTestId("intake-selected")).toContainText(
      "Juan Pérez",
    );
    expect(await countWhere("vehicles", "plate_normalized", "AE456BC")).toBe(1);
    await page.getByRole("button", { name: "Cancelar" }).click();
  });
});
