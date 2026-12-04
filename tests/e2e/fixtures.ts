import { expect, test as base } from "@playwright/test";

/**
 * Las pruebas de flujos existentes ingresan con usuarios del seed, que todavía no
 * vieron la bienvenida del onboarding. Si aparece, se descarta como lo haría una
 * persona ("Explorar por mi cuenta") y la prueba sigue con su flujo.
 * Las pruebas del onboarding usan `@playwright/test` directo.
 */
export const test = base.extend({
  page: async ({ page }, provide) => {
    await page.addLocatorHandler(
      page.getByTestId("onboarding-welcome"),
      async () => {
        await page
          .getByRole("button", { name: "Explorar por mi cuenta" })
          .click();
      },
    );
    await provide(page);
  },
});

export { expect };
