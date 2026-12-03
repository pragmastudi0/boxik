// Genera BOXIK_PRESENTACION_COMERCIAL.pdf a partir del HTML de esta carpeta.
// Uso (desde la raíz del repo):  node docs/commercial/build-pdf.mjs
// Requiere el Chromium de Playwright (npx playwright install chromium) o la variable
// CHROME_PATH apuntando a un Chrome/Chromium instalado.
import { chromium } from "playwright";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));
const html = path.join(dir, "BOXIK_PRESENTACION_COMERCIAL.html");
const pdf = path.join(dir, "BOXIK_PRESENTACION_COMERCIAL.pdf");

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
);
const page = await browser.newPage();
await page.goto(pathToFileURL(html).href, { waitUntil: "networkidle" });
await page.waitForSelector("html[data-listo='1']");
await page.evaluate(() => document.fonts.ready);
await page.pdf({
  path: pdf,
  format: "A4",
  printBackground: true,
  preferCSSPageSize: true,
  margin: { top: "0", right: "0", bottom: "0", left: "0" },
});
await browser.close();
console.log("PDF generado:", path.relative(process.cwd(), pdf));
