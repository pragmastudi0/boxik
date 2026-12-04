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

/** Cliente y vehículo del seed, buscados por patente en el formulario. */
async function pickSeedVehicle(page: Page) {
  await page.fill("#ag-search", "AE 456 BC");
  await expect(page.getByTestId("intake-selected")).toContainText("Juan Pérez");
}

// PNG de 1x1 válido
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

test.describe("Cierre funcional V1", () => {
  test("agenda: alta, edición, reprogramación, recepción e historial", async ({
    page,
  }) => {
    await login(page, "owner.a@test.local");
    await page.goto("/w/del-parque/agenda");

    // Fecha lejana al azar para no chocar con otras corridas
    const day = new Date(
      Date.now() + (400 + Math.floor(Math.random() * 3000)) * 86_400_000,
    );
    while (day.getUTCDay() === 0) day.setUTCDate(day.getUTCDate() + 1);
    const date = day.toISOString().slice(0, 10);

    await page.getByLabel("Fecha de la agenda").fill(date);
    await page.getByRole("button", { name: "Nuevo turno" }).first().click();
    await pickSeedVehicle(page);
    await page.fill("#ag-date", date);
    await page.fill("#ag-time", "10:00");
    const create = page.getByRole("dialog");
    if ((await create.locator("input[type=checkbox]:checked").count()) === 0) {
      await create.locator("input[type=checkbox]").first().check();
    }
    await page.fill("#ag-notes", "Cuidar llantas");
    await page.screenshot({ path: "test-results/v1-turno-alta.png" });
    await page.getByRole("button", { name: "Confirmar turno" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByText("10:00 –").first().click();
    const detail = page.getByRole("dialog");
    await expect(detail.getByText("Cuidar llantas")).toBeVisible();

    await detail
      .getByRole("button", { name: "Editar servicios y notas" })
      .click();
    await detail.locator("#ag-edit-notes").fill("Cuidar llantas y tapizado");
    await detail.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(
      detail.getByText("Servicios u observaciones modificados"),
    ).toBeVisible();

    await detail.getByRole("button", { name: "Reprogramar" }).click();
    await detail.locator("#ag-re-time").fill("12:00");
    await detail
      .getByRole("button", { name: "Confirmar reprogramación" })
      .click();
    // El diálogo se cierra: el turno puede quedar fuera del día a la vista
    await expect(detail).toHaveCount(0);
    await page.getByText("12:00 –").first().click();
    await expect(detail.getByText(/Reprogramado para .* 12:00/)).toBeVisible();

    await detail.getByRole("button", { name: "Recibir vehículo" }).click();
    await expect(detail).toHaveCount(0);
    await page.getByText("12:00 –").first().click();
    await expect(
      detail.getByRole("button", { name: "Iniciar lavado" }),
    ).toBeVisible();
    await page.screenshot({ path: "test-results/v1-turno-detalle.png" });

    // Libera el horario
    await detail.locator("#ag-reason").fill("Fin de prueba");
    await detail.getByRole("button", { name: "Cancelar turno" }).click();
    await page.getByRole("button", { name: "Sí, confirmar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByText("12:00 –").first().click();
    await expect(detail.getByText(/Cancelado · Fin de prueba/)).toBeVisible();
  });

  test("D-11: turno fuera de horario con aviso, motivo y marca; Recepción no puede", async ({
    page,
  }) => {
    const day = new Date(
      Date.now() + (3500 + Math.floor(Math.random() * 3000)) * 86_400_000,
    );
    while (day.getUTCDay() === 0) day.setUTCDate(day.getUTCDate() + 1);
    const date = day.toISOString().slice(0, 10);
    const fillForm = async () => {
      await page.goto("/w/del-parque/agenda");
      await page.getByLabel("Fecha de la agenda").fill(date);
      await page.getByRole("button", { name: "Nuevo turno" }).first().click();
      await pickSeedVehicle(page);
      await page.fill("#ag-date", date);
      await page.fill("#ag-time", "22:00");
      await expect(
        page.getByText(/fuera de la atención/).first(),
      ).toBeVisible();
    };

    await login(page, "recep.a@test.local");
    await fillForm();
    await expect(page.locator("#ag-off-hours")).toHaveCount(0);
    await page.getByRole("button", { name: "Confirmar turno" }).click();
    await expect(page.getByText(/Solo un usuario autorizado/)).toBeVisible();

    await page.context().clearCookies();
    await page.evaluate(() => {
      localStorage.clear();
    });
    await login(page, "owner.a@test.local");
    await fillForm();
    await page.getByRole("button", { name: "Confirmar turno" }).click();
    await expect(
      page.getByText(/Ingresá el motivo de la excepción/),
    ).toBeVisible();
    await page.fill("#ag-off-hours", "Cliente de flota");
    await page.getByRole("button", { name: "Confirmar turno" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("Fuera de horario").first()).toBeVisible();

    await page.getByText("22:00 –").first().click();
    const detail = page.getByRole("dialog");
    await expect(
      detail.getByText(/Fuera de horario autorizado · Cliente de flota/),
    ).toBeVisible();
    await page.screenshot({ path: "test-results/d11-detalle.png" });
    await detail.locator("#ag-reason").fill("Fin de prueba");
    await detail.getByRole("button", { name: "Cancelar turno" }).click();
    await page.getByRole("button", { name: "Sí, confirmar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("D-13: tras el cierre se corrige con un registro vinculado", async ({
    page,
  }) => {
    await login(page, "owner.a@test.local");
    await page.goto("/w/del-parque/caja");
    const openButton = page.getByRole("button", { name: "Abrir caja" });
    const closeButton = page.getByRole("button", {
      name: "Cerrar y arquear caja",
    });
    await expect(openButton.or(closeButton)).toBeVisible();
    if (await openButton.isVisible()) await openButton.click();
    await expect(closeButton).toBeVisible();

    await page.getByRole("button", { name: "Registrar cobro" }).click();
    await page.selectOption("#pay-method", { label: "Efectivo" });
    await page.fill("#pay-amt", "7.431");
    await page.getByRole("button", { name: "Confirmar", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await closeButton.click();
    await page.fill("#close-cash", "10000");
    await page.getByRole("button", { name: "Confirmar cierre" }).click();
    await expect(openButton).toBeVisible();

    await page.getByRole("button", { name: /^Cobros/ }).click();
    const row = page.getByRole("row", { name: /7\.431/ }).first();
    await expect(row.getByRole("button", { name: "Anular" })).toHaveCount(0);
    await row.getByRole("button", { name: "Corregir registro" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator("#correction-amt")).toHaveValue("7431");
    await dialog.locator("#correction-reason").fill("Se cargó dos veces");
    await page.screenshot({ path: "test-results/d13-correccion.png" });
    await dialog.getByRole("button", { name: "Registrar corrección" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
      page.getByRole("row", { name: /Corrección.*7\.431/ }).first(),
    ).toBeVisible();

    // Deja una caja abierta para el resto de las pruebas
    await page.getByRole("button", { name: "Caja y arqueo" }).click();
    await openButton.click();
    await expect(closeButton).toBeVisible();
  });

  test("D-14 y D-15: anonimizar exige confirmación escrita y el panel separa saldos", async ({
    page,
  }) => {
    await login(page, "owner.a@test.local");
    await page.goto("/w/del-parque");
    await expect(page.getByText("Pendiente de cobro")).toBeVisible();
    await expect(page.getByText("Saldo de servicios en curso")).toBeVisible();
    await expect(
      page.getByText("Ingresos potenciales por reservas"),
    ).toBeVisible();
    await page.screenshot({
      path: "test-results/d15-panel.png",
      fullPage: true,
    });

    await page.goto("/w/del-parque/clientes");
    await page.getByRole("button", { name: "Ficha" }).first().click();
    const open = page.getByRole("button", { name: /Anonimizar/ }).first();
    await open.click();
    const confirm = page
      .getByRole("dialog")
      .last()
      .getByRole("button", { name: "Anonimizar", exact: true });
    await expect(page.getByText(/IRREVERSIBLE/)).toBeVisible();
    await expect(confirm).toBeDisabled();
    await page.fill("#confirm-phrase", "ANONIMIZAR");
    await expect(confirm).toBeEnabled();
    await page.screenshot({ path: "test-results/d14-confirmacion.png" });
    await page.getByRole("button", { name: "Volver" }).last().click();
  });

  test("recepción entra directo a cobros aunque no vea la caja", async ({
    page,
  }) => {
    await login(page, "recep.a@test.local");
    await page.goto("/w/del-parque/caja");
    await expect(
      page.getByRole("columnheader", { name: "Cliente" }),
    ).toBeVisible();
    await page.screenshot({ path: "test-results/v1-caja-recepcion.png" });
  });

  test("finanzas: cobro, devolución vinculada y medios de pago configurables", async ({
    page,
  }) => {
    await login(page, "owner.a@test.local");
    await page.goto("/w/del-parque/caja");
    await expect(page.getByText("Efectivo esperado en caja")).toBeVisible();
    await page.screenshot({ path: "test-results/v1-caja.png", fullPage: true });

    await page.getByRole("button", { name: "Medios y categorías" }).click();
    const methodName = `Billetera ${String(Date.now()).slice(-6)}`;
    await page.getByLabel("Agregar en Medios de pago").fill(methodName);
    await page
      .getByLabel("Agregar en Medios de pago")
      .locator("xpath=..")
      .getByRole("button", { name: "Agregar" })
      .click();
    await expect(page.getByText(methodName, { exact: true })).toBeVisible();
    await page.screenshot({
      path: "test-results/v1-medios.png",
      fullPage: true,
    });

    await page
      .getByRole("button", { name: /Registrar cobro/i })
      .first()
      .click();
    await page.getByRole("dialog").locator("#pay-amt").fill("12.500");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Registrar|Confirmar|Cobrar/ })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: /^Cobros/ }).click();
    await page
      .getByRole("row", { name: /12\.500.*Devolver/ })
      .first()
      .getByRole("button", { name: "Devolver" })
      .click();
    const refund = page.getByRole("dialog");
    await expect(refund.locator("#pay-amt")).toHaveValue("12500");
    await expect(refund.locator("#pay-original")).not.toHaveValue("");
    await page.screenshot({ path: "test-results/v1-devolucion.png" });
    await refund
      .getByRole("button", { name: /Registrar|Confirmar|Devolver/ })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: "Resultados" }).click();
    await page.getByLabel("Fecha del reporte").fill("2026-01-15");
    await expect(page.getByText("Resultado neto")).toBeVisible();
  });

  test("configuración: horario, fecha especial, logo y color de marca", async ({
    page,
  }) => {
    await login(page, "owner.a@test.local");
    await page.goto("/w/del-parque/configuracion");

    const reason = `Feriado ${String(Date.now()).slice(-6)}`;
    const date = new Date(
      Date.now() + (400 + Math.floor(Math.random() * 3000)) * 86_400_000,
    )
      .toISOString()
      .slice(0, 10);
    await page.fill("#exc-date", date);
    await page.fill("#exc-reason", reason);
    await page.getByRole("button", { name: "Agregar fecha" }).click();
    const row = page.locator("div", { hasText: reason }).last();
    await expect(row).toBeVisible();
    await row
      .locator("xpath=ancestor-or-self::div[.//button][1]")
      .getByRole("button", { name: "Quitar" })
      .click();
    await expect(page.getByText(reason)).toHaveCount(0);

    await page
      .getByLabel("Archivo del logo")
      .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
    await expect(page.getByAltText("Logo del lavadero")).toBeVisible();
    await page.screenshot({
      path: "test-results/v1-configuracion.png",
      fullPage: true,
    });
    await page.getByRole("button", { name: "Quitar", exact: true }).click();
    await expect(page.getByAltText("Logo del lavadero")).toHaveCount(0);

    const color = page.locator("#ws-color");
    const original = await color.inputValue();
    await color.fill("#FAFAFA");
    await page.getByRole("button", { name: "Guardar configuración" }).click();
    await expect(page.locator("#ws-color")).toHaveValue("#FAFAFA");
    await expect(
      page.getByText("Configuración del espacio guardada."),
    ).toHaveCount(0);
    await color.fill(original);
  });

  test("CRM, clientes, vehículos y roles personalizados", async ({ page }) => {
    await login(page, "owner.a@test.local");
    await page.goto("/w/del-parque/crm");
    await expect(page.getByText("Tasa de retorno")).toBeVisible();
    await page.getByRole("button", { name: "Gestionar" }).first().click();
    const nextDate = new Date(
      Date.now() + (30 + Math.floor(Math.random() * 3000)) * 86_400_000,
    )
      .toISOString()
      .slice(0, 10);
    await page.fill("#fu-next", nextDate);
    await page.getByRole("button", { name: "Guardar fecha" }).click();
    await expect(page.getByText("Próximo seguimiento guardado.")).toBeVisible();
    await page.screenshot({ path: "test-results/v1-crm-seguimiento.png" });
    await page.getByRole("button", { name: "Cerrar" }).last().click();
    await expect(
      page.getByText(`Próximo: ${nextDate.split("-").reverse().join("/")}`),
    ).toBeVisible();
    await page.screenshot({ path: "test-results/v1-crm.png", fullPage: true });

    await page.goto("/w/del-parque/vehiculos");
    await page.getByPlaceholder(/Buscar por patente/).fill("AD 123 XY");
    await expect(page.getByRole("button", { name: "Historial" })).toHaveCount(
      1,
    );
    await page.getByRole("button", { name: "Historial" }).click();
    await expect(
      page.getByRole("dialog").getByText(/Historial ·/),
    ).toBeVisible();
    await page.screenshot({ path: "test-results/v1-vehiculo.png" });

    await page.goto("/w/del-parque/equipo");
    const key = `rol_${String(Date.now()).slice(-7)}`;
    await page.getByRole("button", { name: "Nuevo rol personalizado" }).click();
    await page.fill("#cr-key", key);
    await page.fill("#cr-name", key);
    await page.getByRole("button", { name: "Crear rol" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page
      .locator("div.py-2\\.5", { hasText: key })
      .getByRole("button", { name: "Editar permisos" })
      .click();
    await page
      .getByRole("dialog")
      .getByText("customers.read", { exact: true })
      .click();
    await page.getByRole("button", { name: "Guardar permisos" }).click();
    await expect(
      page.getByText("Permisos del rol actualizados."),
    ).toBeVisible();
  });
});
