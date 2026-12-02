import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 1024, height: 768 },
  { name: "mobile", width: 390, height: 844 },
] as const;

for (const vp of VIEWPORTS) {
  test(`sin scroll horizontal y layout legible en ${vp.name} (${String(vp.width)}x${String(vp.height)})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto("/login");

    await page.fill("#login-email", "owner.a@test.local");
    await page.fill("#login-password", "BoxikLocal#2026");
    await page.getByRole("button", { name: "Entrar a Boxik" }).click();

    await expect(
      page.getByRole("heading", { name: "Lavadero Del Parque" }),
    ).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);

    await page.screenshot({
      path: `test-results/phase2-${vp.name}.png`,
      fullPage: true,
    });

    const themeBtn = page.getByRole("button", { name: /modo oscuro/i }).first();
    await themeBtn.click();
    await expect(page.locator("html")).toHaveAttribute("data-tema", "oscuro");

    if (vp.name !== "mobile") {
      await expect(page.getByLabel("Navegación principal")).toHaveCSS(
        "background-color",
        "rgb(16, 20, 24)",
      );
    }

    await page.screenshot({
      path: `test-results/phase2-${vp.name}-dark.png`,
      fullPage: true,
      animations: "disabled",
    });
  });
}
