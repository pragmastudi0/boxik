import { expect, test } from "@playwright/test";

test.describe("PWA y aislamiento de superficie platform", () => {
  test("manifest válido y Service Worker registrado solo en la app operativa", async ({
    page,
  }) => {
    await page.goto("/");

    const manifestHref = await page
      .locator('link[rel="manifest"]')
      .getAttribute("href");
    expect(manifestHref).toBeTruthy();
    if (!manifestHref) {
      throw new Error("Falta link rel=manifest en index.html");
    }

    const manifestRes = await page.request.get(manifestHref);
    expect(manifestRes.ok()).toBe(true);
    const manifest = (await manifestRes.json()) as {
      name: string;
      short_name: string;
      display: string;
      theme_color: string;
      icons: Array<{ src: string }>;
    };

    expect(manifest.name).toBe("Boxik");
    expect(manifest.short_name).toBe("Boxik");
    expect(manifest.display).toBe("standalone");
    expect(manifest.theme_color).toBe("#101418");

    for (const icon of manifest.icons) {
      const iconRes = await page.request.get(icon.src);
      expect(iconRes.ok()).toBe(true);
    }

    const swRegistered = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg.active);
    });
    expect(swRegistered).toBe(true);

    const cacheEntries = await page.evaluate(async () => {
      const names = await caches.keys();
      const urls: string[] = [];
      for (const name of names) {
        const cache = await caches.open(name);
        const reqs = await cache.keys();
        for (const req of reqs) {
          urls.push(req.url);
        }
      }
      return urls;
    });

    expect(cacheEntries.some((u) => u.includes("platform"))).toBe(false);
    expect(
      cacheEntries.some((u) => /\/(rest|auth|storage|functions)\/v1\//.test(u)),
    ).toBe(false);

    // Navegar a /platform.html en el mismo contexto y verificar que carga la consola aislada
    await page.goto("/platform.html");
    await expect(
      page.getByText("Panel SUPERADMIN de plataforma"),
    ).toBeVisible();
  });

  test("platform.html no incluye manifest ni registra Service Worker en un contexto limpio", async ({
    page,
  }) => {
    await page.goto("/platform.html");

    await expect(
      page.getByText("Panel SUPERADMIN de plataforma"),
    ).toBeVisible();
    const manifestCount = await page.locator('link[rel="manifest"]').count();
    expect(manifestCount).toBe(0);

    const hasController = await page.evaluate(
      () =>
        "serviceWorker" in navigator &&
        Boolean(navigator.serviceWorker.controller),
    );
    expect(hasController).toBe(false);
  });

  test("muestra indicador de conectividad al perder red y bloquea envío en Validadores", async ({
    page,
    context,
  }) => {
    await page.goto("/sistema");
    await context.setOffline(true);
    await page.evaluate(() => {
      window.dispatchEvent(new Event("offline"));
    });

    await expect(page.getByTestId("connectivity-banner")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Validar formato" }),
    ).toBeDisabled();

    await context.setOffline(false);
    await page.evaluate(() => {
      window.dispatchEvent(new Event("online"));
    });
    await expect(page.getByTestId("connectivity-banner")).toBeHidden();
  });

  test("CSP estricta sin violaciones en la app y en la consola PRAGMA", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem("boxik-tema", "oscuro");
      document.addEventListener("securitypolicyviolation", (event) => {
        const list = JSON.parse(
          sessionStorage.getItem("csp") ?? "[]",
        ) as string[];
        // Zod prueba `new Function` una vez y sigue sin JIT si está bloqueado.
        if (event.blockedURI !== "eval") {
          list.push(`${event.violatedDirective} ${event.blockedURI}`);
        }
        sessionStorage.setItem("csp", JSON.stringify(list));
      });
    });

    for (const url of ["/login", "/platform.html"]) {
      await page.goto(url);
      await expect(page.locator("input[type=email]").first()).toBeVisible();
      const policy = await page
        .locator('meta[http-equiv="Content-Security-Policy"]')
        .getAttribute("content");
      const scripts = policy
        ?.split("; ")
        .find((d) => d.startsWith("script-src"));
      expect(scripts).toContain("'self'");
      expect(scripts).not.toContain("unsafe");
      expect(
        await page.evaluate(() => sessionStorage.getItem("csp") ?? "[]"),
      ).toBe("[]");
    }

    await page.goto("/login");
    await expect(page.locator("html")).toHaveAttribute("data-tema", "oscuro");
  });
});
