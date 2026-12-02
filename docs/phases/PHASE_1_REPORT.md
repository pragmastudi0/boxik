# Informe de Fase 1 — Fundación local y PWA (`PHASE_1_REPORT`)

- **Proyecto:** Boxik (PRAGMA Studio)
- **Fase:** 1 — Fundación local y PWA
- **Fecha:** 2026-12-02
- **Estado:** ✅ Completada — lista para revisión y aprobación explícita antes de iniciar la Fase 2

---

## 1. Resumen de lo implementado

Se ejecutó la fundación técnica completa de **Boxik** siguiendo la documentación de `/docs` y las decisiones aprobadas `D-01` a `D-10`:

1. **Archivo del prototipo previo y reemplazo limpio (`D-01` / `D-02`):**
   - El prototipo previo en Next.js fue respaldado íntegramente en Git (commit `4d4fad1`, tag `archive/nextjs-prototype`) y los documentos de Fase 0 fueron actualizados con las decisiones `D-01`..`D-10` (commit `e626c47`).
   - Se removieron las dependencias y código fuente del prototipo Next.js, preservando `/brand`, `/docs`, `PRAGMA_Propuesta_Gestion_Lavadero.pdf` y los activos de marca.
2. **Base Vite + React + TypeScript estricto:**
   - Inicialización con **Vite `8.4.1`**, **React `19.3.1`**, **TypeScript `6.0.3`** (`strict: true`, `noUncheckedIndexedAccess: true`), **Tailwind CSS `4.3.5`**, **React Router `7.18.7`**, **TanStack Query `5.108.4`**, **React Hook Form `7.92.0` + Zod `4.6.7`** y sistema visual basado en los tokens de marca (`/brand/assets/tokens.css`) con fuentes autoalojadas `Archivo` e `IBM Plex Mono` y soporte modo claro/oscuro.
3. **Dos entrypoints aislados:**
   - `index.html` → aplicación operativa PWA de workspaces (`src/app/*`).
   - `platform.html` → base aislada para la consola `SUPERADMIN` (`src/platform/*`), excluida de `manifest.webmanifest`, precache y control del Service Worker.
4. **PWA segura con Workbox (`vite-plugin-pwa` `2.0.0`):**
   - `registerType: 'prompt'` con registro manual desde `src/app/main.tsx` y componente `PwaUpdateBanner`.
   - Políticas explícitas `NetworkOnly` para `/rest/v1/*`, `/auth/v1/*`, `/storage/v1/*`, `/functions/v1/*` y `/platform/`, además de bloqueo preventivo de mutaciones en UI cuando el navegador está offline (`ConnectivityBanner` + `useOnlineStatus`).
5. **Seguridad cliente y utilidades de dominio:**
   - Guard de sesión y aislamiento de caché multi-workspace en TanStack Query (`WorkspaceSessionGuard`, `workspaceQueryKey`, `resetWorkspaceCache`).
   - Validación estricta de variables `VITE_*` en runtime (`src/shared/lib/env.ts`) y en build (`scripts/check-env.mjs`, bloqueando claves `service_role` o `secret`).
   - Utilidades puras testeadas: `money.ts` (centavos enteros ARS), `plate.ts` (patentes argentinas Mercosur y anteriores), `phone.ts` (normalización E.164 con `libphonenumber-js`), `color.ts` y `errors.ts`.
6. **Supabase local en Docker + pgTAP:**
   - Instancia local levantada con `supabase start` sobre Postgres `17` y Supabase CLI `2.113.0`, con registro público deshabilitado (`enable_signup = false`), JWT de corta duración (`jwt_expiry = 900` s) y MFA TOTP habilitado.
   - Migración base `supabase/migrations/20261202000001_foundation_extensions_and_private_schema.sql` (extensiones `pgcrypto`, `btree_gist`, `pg_trgm`, `citext`, esquema `private` sin acceso a `anon`/`authenticated`/`PUBLIC` y función inmutable `private.current_utc_now()`).
   - Tipos generados en `src/shared/types/database.ts` y suite pgTAP `supabase/tests/00_foundation.test.sql`.

---

## 2. Decisiones técnicas aplicadas

| Decisión | Aplicación concreta en Fase 1 |
|---|---|
| `D-01` (Vite + React) | Prototipo Next.js preservado en tag `archive/nextjs-prototype`; stack nuevo 100% Vite SPA + PWA. |
| `D-02` (Marca Boxik) | Identidad Boxik aplicada en `index.html`, `manifest.webmanifest`, tokens, íconos y títulos. |
| `D-03` (Registro por invitación) | `enable_signup = false` en `supabase/config.toml`; preparación de flujo exclusivo por invitación en Fase 2. |
| `D-04` (Tokens y CSP) | `jwt_expiry = 900`, cero datos de negocio en `localStorage`, caché de TanStack Query volátil y limpia al cambiar sesión/workspace mediante `WorkspaceSessionGuard`. |
| `D-07` (MFA SUPERADMIN) | `auth.mfa.totp.enroll_enabled = true` y `verify_enabled = true` en `supabase/config.toml`; superficie aislada `platform.html`. |
| Aislamiento de superficies | Plugin Vite `stripPlatformManifestPlugin` que remueve `<link rel="manifest">` de `dist/platform.html` porque `vite-plugin-pwa` lo inyecta en todos los entrypoints HTML por defecto. |
| Puertos locales dedicados | Rango `54420–54429` en `supabase/config.toml` para convivir sin colisiones con otros stacks Docker locales en `5432x` y `5452x`. |
| Límite estático entre capas | Regla ESLint (`no-restricted-imports`) que impide que `src/shared/*` importe módulos de `src/app/*`, `src/platform/*` o futuros `src/features/*`, más prohibición de `dangerouslySetInnerHTML`. |

---

## 3. Estructura del proyecto creada

```text
boxik/
├── index.html                        # Entrypoint PWA operativa (workspaces)
├── platform.html                     # Entrypoint aislado SUPERADMIN (sin manifest/SW)
├── vite.config.ts                    # Config Vite + Tailwind v4 + vite-plugin-pwa + stripPlatformManifestPlugin
├── tsconfig.json / tsconfig.app.json / tsconfig.node.json
├── eslint.config.js / vitest.config.ts / playwright.config.ts / components.json
├── package.json / package-lock.json
├── .env.example / .env.local (ignorado por Git)
├── scripts/
│   └── check-env.mjs                 # Guard de secretos VITE_* ejecutado en build
├── public/                           # Íconos Boxik (PWA 192/512/maskable, apple-touch-icon, favicon)
├── src/
│   ├── styles/                       # tokens.css y globals.css (Archivo + IBM Plex Mono)
│   ├── shared/
│   │   ├── ui/                       # alert, badge, button, card, dialog, form, input, label, separator, skeleton
│   │   ├── components/               # AppShell, BoxikIcons, ConnectivityBanner, PwaUpdateBanner, ConfirmDialog, EmptyState, ErrorState, LoadingSkeleton, StatusChip + __tests__
│   │   ├── hooks/                    # useOnlineStatus, useTheme
│   │   ├── lib/                      # env, supabase, query-client, cn, color, errors, money, phone, plate + __tests__
│   │   └── types/                    # database.ts (generado por `supabase gen types`)
│   ├── app/                          # main.tsx (registro manual SW), RootApp, providers, theme-context, router (vistas de verificación técnica Fase 1)
│   └── platform/                     # main.tsx y PlatformRoot (cascarón base Fase 1 sin datos ficticios)
├── supabase/
│   ├── config.toml                   # Configuración local (Postgres 17, puertos 54420–54429, Auth + MFA)
│   ├── seed.sql                      # Base lista para fixtures multi-workspace en Fase 2
│   ├── migrations/
│   │   └── 20261202000001_foundation_extensions_and_private_schema.sql
│   └── tests/
│       └── 00_foundation.test.sql    # Suite pgTAP base (12 aserciones)
└── tests/
    ├── setup.ts
    └── e2e/
        ├── pwa.spec.ts               # Validación PWA, offline y aislamiento de platform.html
        └── responsive.spec.ts        # Validación sin scroll horizontal y modo claro/oscuro (desktop/tablet/mobile)
```

---

## 4. Dependencias instaladas (versiones exactas y justificación)

Todas instaladas con `--save-exact` (sin dependencias de Next.js ni librerías innecesarias):

### Producción (`dependencies`)

| Paquete | Versión | Justificación |
|---|---|---|
| `react` / `react-dom` | `19.3.1` | Core UI definido para Boxik |
| `react-router` | `7.18.7` | Enrutamiento SPA del shell operativo |
| `@tanstack/react-query` | `5.108.4` | Estado servidor, caché aislada por workspace y limpieza en cambio de sesión |
| `@supabase/supabase-js` | `2.120.0` | Cliente oficial Auth, PostgREST y Storage |
| `react-hook-form` / `@hookform/resolvers` | `7.92.0` / `7.0.10` | Manejo de formularios validados |
| `zod` | `4.6.7` | Esquemas de validación cliente y entorno (`env.ts`) |
| `recharts` | `3.11.3` | Requisito base del stack para indicadores (a utilizar en Fase 7) |
| `date-fns` / `@date-fns/tz` | `4.4.0` / `1.5.0` | Manejo de fechas con zona horaria por workspace |
| `libphonenumber-js` | `1.13.17` | Validación y normalización E.164 de teléfonos (`phone.ts`) |
| `sonner` | `2.0.8` | Notificaciones toast accesibles del sistema |
| `@radix-ui/react-dialog` / `@radix-ui/react-slot` | `1.3.1` / `1.5.0` | Primitivas accesibles para diálogos y composición (`shadcn/ui`) |
| `class-variance-authority` / `clsx` / `tailwind-merge` | `0.7.1` / `2.1.1` / `3.7.3` | Variantes y fusión determinística de clases Tailwind |
| `@fontsource-variable/archivo` / `@fontsource/ibm-plex-mono` | `5.3.0` / `5.3.0` | Fuentes tipográficas autoalojadas sin dependencia de CDN externo |

### Desarrollo (`devDependencies`)

| Paquete | Versión | Justificación |
|---|---|---|
| `vite` / `@vitejs/plugin-react` | `8.4.1` / `6.3.1` | Bundler y servidor de desarrollo |
| `typescript` | `6.0.3` | Chequeo estricto de tipos (`strict: true`) |
| `tailwindcss` / `@tailwindcss/vite` | `4.3.5` / `4.3.5` | Sistema de estilos utility-first v4 |
| `vite-plugin-pwa` / `workbox-window` | `2.0.0` / `7.4.1` | Generación y control del Service Worker con actualización por prompt |
| `vitest` / `jsdom` / `@testing-library/react` / `@testing-library/jest-dom` / `@testing-library/user-event` | `5.1.2` / `29.1.1` / `16.3.3` / `8.0.0` / `14.6.14` | Pruebas unitarias y de componentes |
| `@playwright/test` | `1.65.2` | Pruebas E2E de PWA, offline, aislamiento de rutas y responsive |
| `eslint` / `@eslint/js` / `typescript-eslint` / `eslint-plugin-react-hooks` / `eslint-plugin-react-refresh` / `globals` | `10.16.0` / `10.0.1` / `8.74.0` / `7.1.1` / `0.5.8` / `17.15.0` | Análisis estático de código y arquitectura |
| `prettier` | `3.10.1` | Formato consistente |
| `@types/node` / `@types/react` / `@types/react-dom` | `26.6.11` / `19.3.3` / `19.3.0` | Tipado de entorno Node y React |

---

## 5. Evidencia real de verificación

Todos los comandos se ejecutaron **después de las últimas modificaciones de código** y cerraron con código de salida `0`:

| Verificación | Comando | Resultado real observado |
|---|---|---|
| Formato | `npm run format:check` | `All matched files use Prettier code style!` (exit `0`) |
| Lint | `npm run lint` | `eslint .` limpio, 0 errores, 0 warnings (exit `0`) |
| Tipos estrictos | `npm run typecheck` | `tsc --noEmit` limpio (exit `0`) |
| Pruebas unitarias y componentes | `npm test` | **8 archivos / 20 pruebas en verde** (`errors`, `plate`, `money`, `query-client`, `phone`, `color`, `ConnectivityBanner`, `ConfirmDialog`), 2.88s |
| Reconstrucción limpia BD + tipos | `supabase db reset && npm run db:types` | Migración `20261202000001` y `seed.sql` aplicados sin errores; `src/shared/types/database.ts` regenerado |
| Pruebas pgTAP en Postgres local | `npm run test:db` | `00_foundation.test.sql .. ok` — **12/12 pruebas en verde**, `Result: PASS` |
| Build producción + check-env + PWA | `npm run build` | `check-env: sin secretos expuestos en variables VITE_*`; `vite build` 369 módulos; `dist/sw.js` con **36 entradas precacheadas** (`940.20 KiB`) excluyendo `platform.html` y `platform-*` |
| Pruebas E2E PWA y responsive | `npm run test:e2e` | **6/6 pruebas Playwright en verde** (3.4s): aislamiento de `platform.html`, manifest + SW solo en app operativa, bloqueo offline sin envío, y `scrollWidth <= innerWidth` en `1440x900`, `1024x768` y `390x844` |
| Inspección visual | Capturas en `test-results/phase1-{desktop,tablet,mobile}{,-dark}.png` | Desktop, tablet y móvil verificados visualmente en modo claro y oscuro, sin superposiciones, con contraste legible y etiquetas móviles completas |

---

## 6. Problemas encontrados y resolución

1. **Colisión de puertos Docker de Supabase local:**
   - *Problema:* El rango por defecto `5432x` estaba ocupado por otro stack local en Docker (`comercio`), y `5452x` por otro proyecto.
   - *Solución:* Se asignó el rango dedicado `54420–54429` en `supabase/config.toml` y se actualizó `.env.local` y `docs/LOCAL_DEVELOPMENT.md`. No se tocaron contenedores ajenos.
2. **Inyección de `manifest.webmanifest` en `platform.html`:**
   - *Problema:* `vite-plugin-pwa` inyecta `<link rel="manifest">` en todos los entrypoints HTML durante `vite build`, lo cual violaba el aislamiento del panel `SUPERADMIN`.
   - *Solución:* Se agregó `stripPlatformManifestPlugin()` en `vite.config.ts`, verificada por el test Playwright que falla si `platform.html` incluye `manifest` o registra un Service Worker.
3. **Resolución `localhost` IPv6 en `vite preview` con Playwright:**
   - *Problema:* `vite preview` sin `--host 127.0.0.1` enlazaba IPv6 mientras el healthcheck de Playwright consultaba `127.0.0.1:4173`.
   - *Solución:* Se fijó `"preview": "vite preview --host 127.0.0.1 --port 4173 --strictPort"` en `package.json`.
4. **Artefactos de transición al cambiar de tema y truncado de etiquetas en móvil:**
   - *Problema:* En las capturas iniciales de modo oscuro, la transición CSS de color en `<aside>` capturaba tonos intermedios al cambiar de tema y las etiquetas largas de la barra inferior móvil mostraban puntos suspensivos (`Estado del...`).
   - *Solución:* Se limitó la transición del `<aside>` a `transition-[width]` en `AppShell.tsx` (cambio de tema instantáneo junto al documento), se validó CSS computado en Playwright y se incorporó `shortLabel` en `ShellNavItem` para mostrar etiquetas compactas en móvil (`Estado`, `Validar`, `Visual`, `PWA`) manteniendo los títulos completos en escritorio y cajón móvil.

---

## 7. Alcance pendiente (explicitamente reservado para Fases 2+)

Durante la Fase 1 **no** se implementaron módulos ni lógica de negocio fuera de alcance:
- Sin tablas multi-tenant, políticas RLS de negocio ni flujo de login/invitación real (Fase 2).
- Sin ABM de clientes, vehículos, servicios, boxes ni agenda de turnos (Fase 3).
- Sin empleados, trabajos ni caja/finanzas (Fases 4–5).
- Sin CRM WhatsApp ni dashboard operativo con datos (Fases 6–7).
- Las pantallas actualmente visibles en `/` (`/sistema`, `/componentes`, `/pwa`) son exclusivamente diagnósticos técnicos de entorno, validadores puros y componentes del sistema visual para verificar la fundación.

---

## 8. Cómo iniciar en local

```bash
# 1. Instalar dependencias exactas (si aún no están instaladas)
npm ci

# 2. Iniciar Supabase local en Docker (puertos 54420–54429)
supabase start

# 3. Configurar .env.local (si no existe) con valores de `supabase status`
cp .env.example .env.local

# 4. Aplicar migración base y regenerar tipos
supabase db reset && npm run db:types

# 5. Correr pruebas y servidor de desarrollo
npm run format:check && npm run lint && npm run typecheck
npm test && npm run test:db && npm run build && npm run test:e2e
npm run dev
```

---

## 9. Checklist de criterios de aceptación (Fase 0 §6)

| # | Criterio | Estado |
|---|---|---|
| 1 | Decisión `D-01` aplicada (Vite + React + TS estricto, sin restos Next.js, marca y `/docs` preservados) | ✅ Cumplido |
| 2 | Versiones exactas fijadas con `--save-exact` en `package.json`, `package-lock.json` y `LOCAL_DEVELOPMENT.md#versiones` | ✅ Cumplido |
| 3 | Sistema visual operativo con tokens `/brand`, `Archivo` + `IBM Plex Mono`, modo claro/oscuro y shell responsive sin scroll horizontal | ✅ Cumplido |
| 4 | Dos entrypoints configurados (`index.html` y `platform.html`), Router, TanStack Query y RHF + Zod | ✅ Cumplido |
| 5 | Supabase local en Docker (`supabase/config.toml`, `supabase start`, `supabase db reset`, migración base `private` sin tablas de negocio) | ✅ Cumplido |
| 6 | Seguridad de entorno (`.env.example`, Zod `env.ts`, `scripts/check-env.mjs` bloqueando `service_role`/`secret` en `VITE_*`) | ✅ Cumplido |
| 7 | PWA funcional y segura (`manifest.webmanifest`, íconos, Workbox `prompt`, `NetworkOnly` en APIs, offline banner, `platform.html` excluida) | ✅ Cumplido |
| 8 | Suites Vitest + RTL, pgTAP (`supabase test db`) y Playwright (PWA + responsive) operativas desde el día 1 | ✅ Cumplido |
| 9 | Puertas de calidad en verde (`format:check`, `lint`, `typecheck`, `test`, `test:db`, `test:e2e`, `build` con exit `0`) | ✅ Cumplido |
| 10 | Sin alcance prohibido (sin proyecto Supabase remoto, sin repo GitHub, sin deploy, sin módulos de Fases 2–7) | ✅ Cumplido |

---

## 10. Preparación para Fase 2

La fundación queda estable, limpia en Git local y verificada en todas las capas para iniciar la **Fase 2 — Multi-workspace, autenticación, RBAC y RLS** en cuanto otorgues tu aprobación explícita.
