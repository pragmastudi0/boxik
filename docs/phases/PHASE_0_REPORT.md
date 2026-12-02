# Informe de Fase 0 — Discovery y arquitectura (Boxik)

- **Fecha:** 2026-12-02
- **Estado:** Completada — **a la espera de aprobación explícita para iniciar la FASE 1**
- **Alcance ejecutado:** exclusivamente análisis, diseño de arquitectura, modelo de datos, estrategia multi-workspace, RBAC/RLS, seguridad, estrategia PWA, plan de testing y documentación inicial en `/docs`. **No se escribió código de módulos funcionales, no se modificó el prototipo previo, no se crearon repositorios ni proyectos Supabase remotos y no se realizaron deploys.**

---

## 1. Relevamiento del entorno y estado actual del repositorio

| Elemento | Hallazgo real observado |
|---|---|
| **Herramientas locales** | Node.js `v22.21.1`, npm `11.9.0`, Docker CLI `29.8.1`, Supabase CLI instalada. |
| **Limitación de sandbox detectada** | El acceso al socket `/var/run/docker.sock` y al directorio `/Users/gaspar/.supabase` devolvió `permission denied` / `EEXIST` dentro del sandbox automatizado. Para ejecutar `supabase start`, `supabase db reset` y `supabase test db` en Fase 1 será necesario que Docker Desktop esté activo y autorizar la ejecución fuera del sandbox para los comandos de Docker/Supabase CLI. |
| **Activos de marca (`/brand`)** | Sistema completo v2.0 (1/12/2026): logotipo, isotipo, 20 íconos SVG, `tokens.css`, paleta (`#101418`, `#FF5A1F`, `#3A5263`, `#F5F6F6`), tipografías `Archivo` + `IBM Plex Mono` (OFL 1.1) y `brand-guidelines.md`. |
| **Propuesta comercial** | `PRAGMA_Propuesta_Gestion_Lavadero.pdf` (11 páginas) alineada con los 9 módulos operativos. |
| **Prototipo previo en raíz** | Existe un prototipo en Next.js 16.4.6 (`commit 5166e31`) con datos demo en `localStorage` y una migración preliminar en `supabase/migrations/20261201000000_init_boxik.sql`. No cumple el stack Vite ni el aislamiento multi-tenant definitivo. |

---

## 2. Contradicciones y ambigüedades detectadas en los requisitos

| # | Contradicción / Ambigüedad | Impacto | Resolución propuesta |
|---|---|---|---|
| **1** | **Prototipo Next.js existente vs. Stack Vite obligatorio (§3):** el directorio actual tiene Next.js 16.4.6 mientras la especificación exige Vite + React + React Router + TanStack Query + shadcn/ui + Vite PWA / Workbox. | Bloqueante para Fase 1 si no se define cómo proceder con los archivos actuales. | Archivar o reemplazar limpiamente el prototipo Next.js al iniciar Fase 1, conservando `/brand`, PDF y `/docs` ([ADR-0013](../ADR/0013-prototype-handling.md), **D-01**). |
| **2** | **Nombre del producto ("Boxik" vs "LAVORA" vs título vacío):** el título dice `# PROYECTO: — SaaS MULTI-WORKSPACE...`, §1 dice `BOXIK`, y §8 PWA dice `LAVORA`. | Afecta manifest PWA, textos visibles y nombre del repo. | Adoptar **Boxik** en todo el producto siguiendo `/brand/brand-decision.md` (**D-02**). |
| **3** | **Regla "No almacenar información sensible en `localStorage`" (§2.15) vs SPA + Supabase (§3):** en una SPA pura sin BFF, `@supabase/supabase-js` guarda el access y refresh token en `localStorage`. | Tensión de seguridad XSS vs arquitectura sin servidor propio. | Prohibir todo dato de negocio en `localStorage`/IndexedDB; mantener sesión estándar de `supabase-js` con CSP estricta, JWT corto (15 min) y rotación de refresh token, salvo que se prefiera agregar un BFF ([ADR-0009](../ADR/0009-session-token-storage.md), **D-04**). |
| **4** | **Título "Roles globales" (§4) para roles de workspace:** el apartado lista `SUPERADMIN`, `WORKSPACE OWNER`, `WORKSPACE ADMIN`, `RECEPTIONIST`, `OPERATOR` y `FINANCE` bajo "Roles globales", pero indica que un usuario puede tener distintos roles en distintos workspaces. | Si fueran globales en la base, un Owner en A sería Owner en B. | Separar `SUPERADMIN` en `platform_admins` (nivel plataforma) y los 5 roles operativos como roles **por workspace** en `workspace_members` ([RBAC.md](../RBAC.md), [ADR-0008](../ADR/0008-platform-admin-separation.md)). |
| **5** | **Operación de caja entre `RECEPTIONIST`, `ADMIN` y `FINANCE`:** el negocio suele requerir que recepción cobre un servicio en mostrador aunque el cierre/control corresponda a Finanzas. | Puede trabar la operación diaria si solo `FINANCE` cobra, o debilitar control si `RECEPTIONIST` cierra caja. | Permitir `payments.create` a `RECEPTIONIST` (solo si hay sesión de caja abierta por `FINANCE`/`OWNER`), reservando apertura, cierre, anulaciones, devoluciones y reportes financieros a `OWNER` y `FINANCE` (personalizable por workspace). |
| **6** | **Regla 15/PWA vs indicadores offline:** §8 pide decidir qué consultar offline y no guardar datos sensibles de clientes/finanzas en caché persistente. | Si se cachean APIs en Workbox se filtran datos sensibles. | Cachear solo la shell estática en Workbox (`NetworkOnly` para toda API Supabase), mostrar indicador de conectividad y deshabilitar escrituras offline ([ADR-0007](../ADR/0007-pwa-offline-scope.md)). |
| **7** | **Anonimización vs "no borrar historial":** las visitas y pagos no se borran, pero la Ley 25.326 exige derecho de supresión del titular. | Conflicto legal si no se puede suprimir datos personales. | Permitir `archive_customer` (reversible) y `anonymize_customer` (solo Owner, reemplaza PII manteniendo ID y registros contables intactos). |
| **8** | **Acceso de `SUPERADMIN` a datos de lavaderos:** el panel SUPERADMIN pide métricas globales y soporte de plataforma sin comprometer privacidad de cada cliente. | Exposición innecesaria de datos comerciales/personales entre empresas. | `SUPERADMIN` no consulta tablas de negocio individuales; lee métricas agregadas vía RPC (`platform_metrics`) (**D-09**). |

---

## 3. Registro de riesgos principales

| Riesgo | Probabilidad | Impacto | Mitigación arquitectónica |
|---|---|---|---|
| **Fuga de datos entre workspaces (cross-tenant)** | Media | Crítico | RLS forzado en 100% de tablas `public`, FK compuestas `(workspace_id, id)` ([ADR-0005](../ADR/0005-composite-tenant-foreign-keys.md)), `workspace_id` inmutable y suite pgTAP + supabase-js entre Org A y Org B en cada fase. |
| **Escalamiento de privilegios o bypass en RPC `SECURITY DEFINER`** | Media | Crítico | `set search_path = ''`, plantilla única de RPC (bloqueo de fila → `assert_permission` sobre `workspace_id` real de la fila → validación → efecto), sin políticas de escritura directa en tablas RBAC. |
| **Acceso persistente tras revocar miembro o suspender workspace** | Alta si usara JWT claims | Alto | Autorización resuelta en PostgreSQL en cada consulta ([ADR-0003](../ADR/0003-db-resolved-authorization.md)) verificando `wm.status = 'active'` y `w.status = 'active'`. |
| **Descuadres o borrado silencioso en caja** | Media | Alto | Dinero en `bigint` centavos ([ADR-0004](../ADR/0004-money-minor-units.md)), tablas financieras append-only con anulación controlada (`void_*`), `idempotency_key` único y bloqueo `FOR UPDATE` al cerrar caja. |
| **Superposición concurrente de turnos en el mismo box** | Alta sin constraint | Medio | Constraint `EXCLUDE USING gist` en PostgreSQL ([ADR-0011](../ADR/0011-appointment-overlap-exclusion.md)) y versionado optimista (`version`). |
| **Exposición accidental de `service_role` o datos en Cache Storage** | Baja/Media | Crítico | Script `scripts/check-env.mjs` bloqueante en build, Zod en `env.ts` y regla Workbox `NetworkOnly` en `/rest/v1/*`, `/auth/v1/*`, `/storage/v1/*`, `/functions/v1/*`. |
| **Bloqueo del entorno local con Docker / Supabase CLI** | Alta en sandbox | Medio | Documentado en [LOCAL_DEVELOPMENT.md](../LOCAL_DEVELOPMENT.md#estado-del-entorno-detectado); verificar daemon Docker antes de iniciar Fase 1. |

---

## 4. Decisiones pendientes para tu aprobación (antes de Fase 1)

| ID | Tema | Opciones | Recomendación |
|---|---|---|---|
| **D-01** | **Prototipo Next.js previo** ([ADR-0013](../ADR/0013-prototype-handling.md)) | **A)** Reemplazar limpiamente en raíz por base Vite + React (conservando `brand/`, `docs/` y PDF) · **B)** Mover el prototipo a una carpeta de archivo temporal antes de crear Vite | **Opción A** (reemplazar limpiamente sobre commit previo existente en Git local, sin arrastrar deuda ni Next.js). |
| **D-02** | **Nombre definitivo** | **A)** `Boxik` · **B)** `Lavora` | **Opción A (`Boxik`)**, coherente con `/brand` y la propuesta comercial. |
| **D-03** | **Registro de usuarios** | **A)** Solo por invitación (SUPERADMIN invita Owner; Owner/Admin invitan equipo) · **B)** Registro público abierto | **Opción A** (control comercial B2B y menor superficie de abuso). |
| **D-04** | **Almacenamiento de tokens de sesión** ([ADR-0009](../ADR/0009-session-token-storage.md)) | **A)** `supabase-js` por defecto + CSP estricta, JWT 15 min, rotación y cero datos de negocio en `localStorage` · **B)** Incorporar proxy BFF con cookies `httpOnly` | **Opción A** para mantener arquitectura SPA pura sin servidor extra. |
| **D-05** | **Preparación de sucursales** | **A)** Crear tabla `locations` desde Fase 3 con 1 sucursal por defecto oculta en UI · **B)** Postergar `locations` a v2 | **Opción A** (evita migrar `boxes` y `cash_registers` en el futuro). |
| **D-06** | **Acceso al suspender workspace** | **A)** Bloqueo total de datos para miembros (pantalla informativa) · **B)** Owner conserva solo exportación | **Opción A** (con exportación bajo solicitud a SUPERADMIN). |
| **D-07** | **MFA para SUPERADMIN** | **A)** MFA (TOTP) obligatorio validado en `private.is_platform_admin()` (`aal2`) · **B)** MFA opcional en v1 | **Opción A** (protección crítica del acceso de plataforma). |
| **D-08** | **Teléfono del cliente para rol `Operator`** | **A)** `Operator` ve nombre, vehículo, patente y observaciones del vehículo, sin teléfono ni historial · **B)** También ve teléfono | **Opción A** (principio de mínimo privilegio; avisos WhatsApp los opera Recepción/Admin). |
| **D-09** | **Acceso de soporte SUPERADMIN a un workspace** | **A)** Solo métricas agregadas (`platform_metrics`), sin lectura de datos de clientes/caja · **B)** Impersonación con consentimiento en v1 | **Opción A** en v1; soporte con consentimiento como mejora futura. |
| **D-10** | **Retención de `audit_logs`** | **A)** Conservación indefinida en v1 con particionado futuro · **B)** Retención acotada (ej. 24 meses) | **Opción A** en v1, definiendo política formal antes de producción. |

---

## 5. Entregables producidos en Fase 0

- Documentación central en [`/docs`](../README.md): `README.md`, `PRODUCT_OVERVIEW.md`, `REQUIREMENTS.md`, `ARCHITECTURE.md`, `MULTI_TENANCY.md`, `DATABASE.md`, `ERD.md`, `RBAC.md`, `RLS_POLICIES.md`, `SECURITY.md`, `PWA.md`, `TESTING.md`, `LOCAL_DEVELOPMENT.md`, `ENVIRONMENT_VARIABLES.md`, `DEPLOYMENT.md`, `BACKUP_AND_RECOVERY.md`, `ROADMAP.md`, `CHANGELOG.md`.
- 13 ADRs en [`/docs/ADR/`](../ADR/README.md) (`0001` a `0013`).
- Este informe en `docs/phases/PHASE_0_REPORT.md`.

---

## 6. Criterios de aceptación para iniciar y cerrar la FASE 1 (Fundación local y PWA)

Para aprobar el cierre de la **Fase 1** cuando comience su ejecución, deberán cumplirse **todos** estos criterios verificables:

1. **Decisión D-01 aplicada:** proyecto inicializado limpiamente en **Vite + React + TypeScript (`strict: true`)**, sin dependencias ni restos activos de Next.js; `/brand`, PDF y `/docs` preservados.
2. **Versiones exactas fijadas:** dependencias instaladas con `--save-exact` y versiones exactas registradas en `package.json`, `package-lock.json` y `docs/LOCAL_DEVELOPMENT.md#versiones`.
3. **Sistema de diseño base operativo:** Tailwind CSS + `shadcn/ui` configurados con los tokens de `brand/assets/tokens.css`, fuentes autoalojadas `Archivo` e `IBM Plex Mono`, modo claro/oscuro y shell base responsive (escritorio, tablet y celular) sin scroll horizontal accidental.
4. **Dos entrypoints configurados:** `index.html` (app de workspaces) y `platform.html` (base para panel SUPERADMIN), con React Router, TanStack Query y React Hook Form + Zod inicializados.
5. **Supabase local en Docker:** `supabase/config.toml` configurado, `supabase start` levantando Postgres, Auth, Storage y Mailpit localmente, y `supabase db reset` ejecutando limpio desde cero (incluyendo migración base de extensiones y esquema `private` sin tablas de negocio aún).
6. **Seguridad de entorno:** `.env.example` actualizado, validación Zod en `src/shared/lib/env.ts` y script `scripts/check-env.mjs` integrado en `npm run build` bloqueando cualquier clave `service_role` o `secret` en variables `VITE_*`.
7. **PWA funcional y segura:** `manifest.webmanifest` de Boxik válido, íconos copiados desde `/brand/assets/logo`, Service Worker Workbox (`vite-plugin-pwa`, `registerType: 'prompt'`) con **`NetworkOnly`** para `/rest/v1/*`, `/auth/v1/*`, `/storage/v1/*`, `/functions/v1/*`, banner de actualización controlada, indicador de conectividad offline y `platform.html` excluida del SW.
8. **Suites de prueba funcionando desde el día 1:**
   - Vitest + React Testing Library corriendo pruebas unitarias (ej. `money`, `plate`, `phone`, `env`, indicador offline).
   - `supabase test db` (pgTAP) ejecutando al menos una prueba base de salud/extensiones.
   - Playwright corriendo prueba base de PWA (manifest, registro de SW, modo offline, ausencia de caché de APIs) y verificación de cero scroll horizontal en `1440x900`, `1024x768` y `390x844`.
9. **Puertas de calidad en verde:** `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:db`, `npm run test:e2e` y `npm run build` terminando con código de salida `0`.
10. **Sin alcance prohibido:** ningún proyecto Supabase remoto creado, ningún repositorio GitHub creado, ningún deploy realizado y ninguna funcionalidad de módulos de negocio (Fases 2–7) adelantada.
