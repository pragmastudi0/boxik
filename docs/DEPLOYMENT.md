# Despliegue (referencia futura) — Boxik

> **Importante:** Boxik corre **solo en local**. No hay deploys, proyecto Supabase remoto ni infraestructura de producción; los decide PRAGMA. Este documento define la arquitectura objetivo para cuando PRAGMA decida salir a staging y producción.

## 1. Entornos previstos

| Entorno | Base de datos | Frontend | Propósito |
|---|---|---|---|
| `local` | Supabase CLI en Docker | Vite dev / preview | Desarrollo y pruebas (Fases 1–9) |
| `staging` (futuro) | Proyecto Supabase dedicado | Hosting estático (Vercel / Cloudflare Pages) | Validación previa con datos de prueba |
| `production` (futuro) | Proyecto Supabase producción (separado) | Hosting estático + CDN | Clientes reales de PRAGMA |

## 2. Separación de entradas en producción

- **App operativa (`index.html`):** dominio principal del producto (ej. `app.boxik.com.ar` o `boxik.app`).
- **Panel SUPERADMIN (`platform.html`):** subdominio dedicado (ej. `admin.boxik.app`) con restricciones adicionales (MFA obligatorio, opcionalmente Cloudflare Access / lista de IPs de PRAGMA).

## 3. Cabeceras HTTP obligatorias en el hosting

Configurar en el proveedor de hosting estático:

- `Content-Security-Policy`: el build ya inyecta una como meta etiqueta, armada con `VITE_SUPABASE_URL`, así que hay que compilar con la URL de cada entorno. La cabecera del hosting debe sumar `frame-ancestors 'none'`, que no funciona en una meta. Política completa: sin `unsafe-inline` en scripts, `connect-src` acotado al dominio de Supabase del entorno, `frame-ancestors 'none'`.
- `Strict-Transport-Security: max-age=31536000; includeSubDomains`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy`: deshabilitar cámara, micrófono, geolocalización y pago salvo necesidad futura explícita.
- `Cache-Control`:
  - `/assets/*` (con hash de Vite): `public, max-age=31536000, immutable`
  - `/index.html`, `/sw.js`, `/manifest.webmanifest`: `no-cache`

## 4. Pipeline futuro de despliegue (cuando se habilite)

1. Validación en CI: `npm run lint`, `npm run typecheck`, `npm test`, `supabase db reset && npm run test:db`, `npm run test:integration`, `npm run test:e2e`, `npm run build`.
2. Migraciones de base de datos aplicadas primero sobre `staging` con respaldo previo (`supabase db push` desde CI, nunca manual desde una máquina local contra producción).
3. Verificación post-migración (smoke tests y pgTAP en staging).
4. Promoción a producción tras aprobación explícita, seguida del deploy del bundle estático.
5. **Nunca** ejecutar `supabase/seed.sql` en staging ni en producción.

## 5. Limpieza de auditoría (D-16)

**Desactivada y sin programar.** Para activarla hacen falta la aprobación de PRAGMA y las políticas de conservación definidas. Pasos, en orden:

1. Revisar la clasificación en `private.audit_action_policies` y cargar las retenciones por incidentes (`platform_set_audit_hold`).
2. Revisar la simulación en la consola SUPERADMIN (`platform_audit_retention_preview`). No borra nada.
3. Hacer un backup verificado.
4. Activar con `platform_set_audit_purge_enabled(true)` (SUPERADMIN con MFA).
5. Programarla con `pg_cron`, en horario de baja carga:

```sql
create extension if not exists pg_cron;
select cron.schedule('boxik-audit-retention', '*/10 3-4 * * *',
  $$select private.run_audit_retention('schedule', 1000)$$);
```

Cada llamada borra un lote (máximo 5000) y registra fecha, resultado y cantidad en `private.audit_retention_runs`. Para frenarla: `platform_set_audit_purge_enabled(false)`.
