# Boxik · Presentación comercial

- `BOXIK_PRESENTACION_COMERCIAL.html`: fuente editable (5 páginas A4).
- `BOXIK_PRESENTACION_COMERCIAL.pdf`: versión para enviar.
- `assets/`: tipografías (Archivo, IBM Plex Mono; licencia OFL), logos de Boxik y PRAGMA Studio, capturas y generador de QR (`qrcode-generator`, MIT). No hay recursos remotos.

## Regenerar el PDF

Desde la raíz del repo:

```bash
npx playwright install chromium   # solo la primera vez
node docs/commercial/build-pdf.mjs
# o con un Chrome instalado:
CHROME_PATH=/ruta/a/chrome node docs/commercial/build-pdf.mjs
```

## Datos de contacto

Se editan en el objeto `CONTACTO` al final del HTML. De ahí salen el enlace de WhatsApp, el QR, el correo y la web.
Si un campo queda vacío, no se muestra; si no hay WhatsApp, se oculta el QR.
Los datos actuales provienen del sitio publicado de PRAGMA Studio.

## Capturas

Son capturas reales de Boxik, tomadas en un entorno local descartable con datos de demostración (workspace "Lavadero Demo").
No contienen información de clientes reales.
