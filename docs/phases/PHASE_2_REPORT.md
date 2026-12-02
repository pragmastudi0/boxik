# Informe de Fase 2 — Multi-workspace, autenticación, RBAC y RLS (`PHASE_2_REPORT`)

- **Proyecto:** Boxik (PRAGMA Studio)
- **Fase:** 2 — Multi-workspace, autenticación, RBAC y RLS
- **Fecha:** 2026-12-02
- **Estado:** ✅ Completada — lista para revisión y aprobación explícita antes de iniciar la Fase 3

---

## 1. Resumen de implementación

Se implementó y verificó en local el núcleo completo de identidad, autenticación, administración multi-tenant, control de acceso basado en permisos (RBAC) y aislamiento estricto mediante Row Level Security (RLS) en PostgreSQL + Supabase:

1. **Esquema multi-workspace e identidad en PostgreSQL:** 17 tablas en `public` con RLS habilitado y forzado (`FORCE ROW LEVEL SECURITY`), privilegios revocados a `anon`/`PUBLIC`, protección por columnas sensibles (exclusión de `workspace_invitations.token_hash`), triggers de inmutabilidad (`workspace_id`, roles de sistema, `audit_logs` append-only) y bucket privado de Storage (`workspace-assets/{workspace_id}/...`).
2. **Autorización resuelta en base de datos y RPCs seguras:** funciones auxiliares `SECURITY DEFINER` con `set search_path = ''` en esquema privado (`private`, no expuesto en PostgREST) y 25 RPCs públicas que validan identidad, membresía activa, estado del espacio y de la organización, permisos granulares y nivel MFA (`aal2`) antes de producir cualquier efecto.
3. **Autenticación e invitaciones (`D-03`):** registro público deshabilitado (`[auth] enable_signup = false` manteniendo `[auth.email] enable_signup = true` para logins por contraseña); Edge Function local `supabase/functions/invite-user` que valida permisos en PostgreSQL con el JWT del actor antes de usar `service_role` exclusivamente en servidor para invitar usuarios nuevos o vincular usuarios existentes a un segundo espacio sin duplicar cuentas, con entrega de correos en Mailpit.
4. **Experiencia completa de Auth y Workspaces:** pantallas `/login`, `/recuperar-clave`, `/restablecer-clave`, `/invitacion/:token`, `/perfil`, `/espacios`, `/sin-espacio`, vista de espacio suspendido con exportación propia del Owner (`D-06`), `/w/:slug`, `/w/:slug/equipo`, `/w/:slug/configuracion` y `/w/:slug/auditoria`, manteniendo `/sistema`, `/componentes` y `/pwa` operativos junto a la PWA y el sistema visual de Fase 1.
5. **Consola aislada SUPERADMIN (`D-07` / `D-09` / `D-10`):** superficie independiente en `platform.html` (`PlatformConsoleApp`) excluida de manifest y Service Worker (`NetworkOnly` + `navigateFallbackDenylist`), con login propio, enrolamiento y verificación obligatoria TOTP (`aal2` exigida también en PostgreSQL), métricas agregadas globales, alta idempotente de empresas y workspaces, suspensión/reactivación, invitación de Owners, auditoría de plataforma y configuración de retención de logs.

---

## 2. Migraciones incorporadas (sin modificar la Fase 1)

La migración de Fase 1 (`20261202000001_foundation_extensions_and_private_schema.sql`) permaneció intacta. Se incorporaron 5 migraciones incrementales versionadas:

| Archivo | Alcance principal |
|---|---|
| `20261202000002_phase2_platform_identity_schema.sql` | Tablas `user_profiles`, `platform_admins`, `platform_settings`, `features`, `plans`, `plan_features`, `organizations`, `organization_subscriptions`, `workspaces`, `workspace_settings`, `workspace_feature_overrides`, `permissions`, `roles`, `role_permissions`, `workspace_members`, `workspace_invitations`, `audit_logs`; trigger `private.handle_new_user()`; inmutabilidad de roles de sistema y auditoría; bucket privado `workspace-assets`. |
| `20261202000003_phase2_reference_catalog_seed.sql` | Datos de referencia del producto: catálogo `features` (`core`..`max_boxes`), `Plan Base` (`is_active = true`, sin precios ni límites comerciales hardcodeados), `audit_retention` (`365` días), catálogo completo de 45 permisos granulares y los 5 roles de sistema (`owner`, `admin`, `receptionist`, `operator`, `finance`) con su matriz de permisos (`D-08` aplicado). |
| `20261202000004_phase2_authorization_rls_and_rpcs.sql` | Funciones `private.*` (`workspaces_with_permission`, `has_permission`, `assert_permission`, `feature_enabled`, `is_platform_admin` con `aal2`, `write_audit_log` con redacción de claves sensibles), activación y forzado de RLS en todas las tablas de `public`, grants mínimos por columna, políticas de Storage y 25 RPCs públicas. |
| `20261202000005_phase2_fix_lock_active_owners.sql` | Reemplazo de `array_agg(...) FOR UPDATE` en `private.lock_active_owners()` por bloqueo secuencial con `PERFORM ... FOR UPDATE OF wm` seguido de `COUNT(*)` compatible con PostgreSQL 17. |
| `20261202000006_phase2_fixes.sql` | Ajuste de `private.role_permissions_subset_of_actor()` (`Owner` y `Admin` con `agenda.read` dominan `Operator` con `jobs.read_assigned` sin habilitar escalamiento), serialización determinística de bloqueos en `revoke_member` / `change_member_role`, corrección del `SELECT INTO` idempotente en `create_organization_with_workspace`, y restauración de privilegios `service_role` sobre `public`. |

---

## 3. Modelo de autorización implementado

1. **Dos niveles independientes (`D-09`):**
   - **Plataforma (`public.platform_admins`):** `private.is_platform_admin()` exige fila activa (`revoked_at is null`) **y** `auth.jwt() ->> 'aal' = 'aal2'` (`D-07`). SUPERADMIN no obtiene membresías ni permisos operativos sobre workspaces de clientes y las consultas de plataforma devuelven solo datos administrativos y conteos agregados (`platform_metrics`, `platform_list_workspaces`).
   - **Workspace (`public.workspace_members` → `roles` → `role_permissions`):** cada operación consulta la membresía actual en PostgreSQL (`private.workspaces_with_permission`), verificando `wm.status = 'active'`, `w.status = 'active'`, `o.status = 'active'` y módulo habilitado (`private.feature_enabled`).
2. **Estado del cliente (`WorkspaceSessionGuard` + TanStack Query):**
   - Query keys aisladas por `["ws", workspaceId, ...]` y `["auth", userId, "workspaces"]`.
   - Cambio de workspace y cierre de sesión abortan solicitudes pendientes, limpian caché previa y descartan respuestas tardías con época vencida (`WorkspaceContext.tsx`).
   - Cero datos privados o permisos persistidos en `localStorage`, `sessionStorage` o Cache Storage.

---

## 4. Flujos disponibles

- **Autenticación SPA:** inicio de sesión (`/login`), recuperación de contraseña (`/recuperar-clave`), restablecimiento (`/restablecer-clave`), activación/aceptación de invitaciones (`/invitacion/:token` para usuarios nuevos y existentes), cierre de sesión local o global (`Cerrar sesión en todos los dispositivos`) y perfil personal (`/perfil`).
- **Multi-workspace:** selector `/espacios` (auto-ingreso cuando existe un único espacio), pantalla sin membresías `/sin-espacio`, espacio suspendido con descarga JSON autónoma del Owner (`/w/:slug`, `D-06`).
- **Administración del espacio:** resumen RBAC (`/w/:slug`), integrantes e invitaciones + roles personalizados + transferencia de propiedad + abandonar espacio (`/w/:slug/equipo`), configuración de identidad/parámetros (`/w/:slug/configuracion`) y auditoría inmutable (`/w/:slug/auditoria`).
- **Consola SUPERADMIN (`/platform.html`):** login separado, enrolamiento y desafío TOTP obligatorio (`aal2`), alta idempotente de empresas y workspaces con invitación de Owner, suspensión/reactivación, métricas agregadas, log de plataforma y configuración de retención de auditoría (`D-10`).

---

## 5. Matriz efectiva de permisos implementada (`roles` de sistema)

| Grupo de permisos | Owner | Admin | Receptionist | Operator | Finance |
|---|---|---|---|---|---|
| `workspace.read` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `workspace.settings.manage` | ✅ | ✅ | — | — | — |
| `workspace.ownership.transfer` | ✅ | — | — | — | — |
| `members.read`, `members.invite`, `members.manage` | ✅ | ✅ | — | — | — |
| `roles.manage` | ✅ | — | — | — | — |
| `audit.read` | ✅ | ✅ | — | — | — |
| `dashboard.read` | ✅ | ✅ | ✅ | — | ✅ |
| `customers.*` / `vehicles.*` (read, write, archive) | ✅ | ✅ (salvo anonymize) | ✅ (read/write) | — *(D-08)* | ✅ (solo read) |
| `customers.anonymize` | ✅ | — | — | — | — |
| `services.read` / `services.manage` | ✅ / ✅ | ✅ / ✅ | ✅ / — | ✅ / — | ✅ / — |
| `agenda.read`, `appointments.*`, `availability.manage` | ✅ | ✅ | ✅ (sin availability) | ✅ solo `appointments.work` | ✅ (solo `agenda.read`) |
| `employees.*`, `assignments.manage`, `productivity.read` | ✅ | ✅ | ✅ (`read` + `assignments`) | — | ✅ (solo `employees.read`) |
| `jobs.read_assigned` *(scope `assigned`)* | — | — | — | ✅ | — |
| `payments.create` / `cash.read` | ✅ / ✅ | ✅ / ✅ | ✅ / — | — | ✅ / ✅ |
| `cash.operate`, `payments.void`, `refunds.create`, `expenses.manage`, `finance.reports`, `dashboard.finance`, `payment_methods.manage` | ✅ | — | — | — | ✅ |
| `crm.*`, `whatsapp.*` | ✅ | ✅ | ✅ (`crm.read/manage`, `whatsapp.use`) | — | — |

---

## 6. Resultados reales de verificación

Todas las puertas ejecutadas tras los últimos cambios de código devolvieron código de salida `0`:

| Capa / Suite | Comando | Resultado real observado |
|---|---|---|
| Base desde cero + tipos | `supabase db reset && npm run db:types` | 6 migraciones aplicadas limpio + seed; `src/shared/types/database.ts` regenerado |
| Formato Prettier | `npm run format:check` | `All matched files use Prettier code style!` (exit `0`) |
| Análisis estático ESLint | `npm run lint` | `eslint .` — **0 errores, 0 advertencias** |
| Tipos estrictos TS | `npm run typecheck` | `tsc -b --noEmit` (`tsconfig.app.json` + `tsconfig.node.json`) — exit `0` |
| Unitarias y componentes | `npm test` | **10/10 archivos, 26/26 pruebas en verde** (2.60s) |
| Base de datos pgTAP | `npm run test:db` | **3/3 archivos (`00_foundation`, `01_rls_catalog_and_privileges`, `02_multitenancy_rbac_rls`), 53/53 aserciones PASS** |
| Integración real Supabase + Edge + Mailpit | `npm run test:integration` | **2/2 archivos (`tenancy-isolation`, `auth-and-invitations`), 12/12 pruebas en verde** (5.61s) |
| Build producción + check-env + PWA | `npm run build` | `check-env` OK, 436 módulos compilados, `dist/sw.js` precacheando assets sin `platform*` (288ms) |
| Playwright E2E (PWA + Responsive + Flujos Fase 2) | `npm run test:e2e` | **12/12 pruebas Playwright en verde** (4.6s): `pwa.spec.ts` (3/3), `responsive.spec.ts` (3/3 en `1440x900`, `1024x768`, `390x844` claro/oscuro), `phase2-flows.spec.ts` (6/6) |

---

## 7. Matriz de pruebas de aislamiento multi-workspace

| Escenario verificado | Capa de prueba | Resultado |
|---|---|---|
| `anon` sin acceso a tablas ni RPC privadas | pgTAP (`01`) + Integración | ✅ 0 privilegios en `public`; consultas vacías y RPC rechazadas |
| Aislamiento horizontal A ↔ B (`SELECT`, `UPDATE`, `RPC`) | pgTAP (`02`) + Integración | ✅ 0 filas cruzadas; `42501` en RPCs cruzadas; `slot_minutes` de B inalterado |
| Aislamiento de Storage (`workspace-assets/{wsId}/...`) | Integración | ✅ `owner.a` opera solo bajo `WS_A/`; lectura/subida cruzada rechazada |
| Inmutabilidad de `workspace_id`, roles de sistema y `audit_logs` | pgTAP (`01`, `02`) | ✅ `UPDATE`/`DELETE` rechazados con `42501`; privilegio por columna sobre `token_hash` |
| Aislamiento vertical y anti-escalamiento | pgTAP (`02`) + Integración | ✅ `Admin` no invita/revoca `Owner` ni usa consola plataforma; `Operator`/`Receptionist`/`Finance` bloqueados |
| Protección concurrente del último Owner | pgTAP (`02`) + Integración (`Promise.allSettled`) | ✅ Bloqueo serializado `lock_active_owners` conserva siempre ≥ 1 Owner activo |
| Revocación y cambio de rol en vivo (con JWT vigente) | Integración | ✅ Pérdida inmediata de acceso y permisos sin renovar token |
| Usuario multi-workspace (`Owner` en A, `Operator` en B) | pgTAP (`02`) + Integración + E2E | ✅ Permisos y menú estrictamente separados sin mezcla en el mismo navegador |
| Workspace suspendido y exportación propia del Owner (`D-06`) | pgTAP (`02`) + Integración + E2E | ✅ Bloqueo operativo total; solo `Owner` descarga JSON y queda auditado |
| Usuario revocado / sin membresía | pgTAP (`02`) + Integración + E2E | ✅ 0 workspaces, 0 permisos y pantalla `/sin-espacio` |
| Registro público bloqueado (`D-03`) e invitaciones | Integración (Edge `invite-user` + Mailpit) | ✅ `signUp` bloqueado; mail en Mailpit; usuario existente no se duplica y token usado/revocado falla |
| SUPERADMIN MFA `aal1` → `aal2` (`D-07`) e idempotencia | pgTAP (`02`) + Integración + E2E | ✅ `aal1` recibe `mfa_required`; TOTP real habilita `aal2`; retry con `idempotency_key` no duplica empresa |
| Aislamiento de `platform.html` respecto del Service Worker PWA | E2E (`pwa.spec.ts` + `phase2-flows.spec.ts`) | ✅ Sin manifest, sin caché `platform*` y `NetworkOnly` real incluso tras visitar `/` |
| Ausencia de `SERVICE_ROLE_KEY`, `SECRET_KEY` y `JWT_SECRET` en `dist/` | Integración | ✅ 0 ocurrencias en todos los bundles emitidos |

---

## 8. Riesgos residuales y limitaciones pendientes

1. **Riesgo residual de sesión SPA (`D-04`):** `@supabase/supabase-js` mantiene el JWT y refresh token en `localStorage` para soportar recargas PWA, mitigado con `jwt_expiry = 900` s, rotación de refresh tokens, CSP en `index.html`, cero uso de `dangerouslySetInnerHTML` y ausencia total de datos de negocio en almacenamiento del navegador.
2. **Alcance reservado a fases siguientes:** todavía no existen tablas ni pantallas de sucursales/boxes, clientes, vehículos, servicios, agenda (Fase 3), empleados/trabajos (Fase 4), caja/finanzas (Fase 5), CRM/WhatsApp (Fase 6) ni dashboard operativo real (Fase 7).
3. **Bootstrap / envío real de emails:** en local todos los correos pasan por Mailpit; el SMTP transaccional productivo y la política definitiva de días de retención de `audit_logs` (`D-10`) quedan para configuración previa a despliegue.
4. **Instalación nativa PWA en dispositivo físico (iOS Safari / Android):** pendiente de prueba manual final en la Fase 8.

---

## 9. Instrucciones para iniciar sesión y probar localmente

```bash
# 1. Reconstruir la base local con migraciones + fixtures (*.test.local)
supabase db reset && npm run db:types

# 2. Correr todas las validaciones
npm run format:check && npm run lint && npm run typecheck
npm test && npm run test:db && npm run test:integration
npm run build && npm run test:e2e

# 3. Levantar la app en local
npm run dev
```

- **App operativa (`http://127.0.0.1:5173/login`):** usar cualquiera de los usuarios documentados en [LOCAL_DEVELOPMENT.md](../LOCAL_DEVELOPMENT.md#5-usuarios-de-prueba-seed-de-desarrollo--fase-2) con contraseña local `BoxikLocal#2026` (p. ej. `owner.a@test.local`, `multi@test.local`, `owner.suspended@test.local`, `nomember@test.local`).
- **Consola SUPERADMIN (`http://127.0.0.1:5173/platform.html`):** iniciar sesión con `superadmin@pragma.test.local` / `BoxikLocal#2026` (o crear un usuario propio vía `npm run bootstrap:superadmin`) y completar el enrolamiento + código TOTP de 6 dígitos con cualquier app autenticadora.
- **Bandeja local de correos (Mailpit):** `http://127.0.0.1:54424`.

---

## 10. Criterios de aceptación y preparación para Fase 3

- **Criterios de cierre de Fase 2 (`ROADMAP.md` / pedido de fase):** ✅ Todos cumplidos (aislamiento horizontal y vertical verificado en SQL + cliente + UI, anti-escalamiento probado, flujo completo de Auth/invitaciones/Mailpit/suspensión/exportación `D-06`, consola SUPERADMIN con `aal2` obligatoria `D-07`, PWA y responsive de Fase 1 preservados sin regresiones).
- **Estado para Fase 3 — Clientes, vehículos, servicios y agenda:** la base, migraciones, permisos del catálogo (`customers.*`, `vehicles.*`, `services.*`, `agenda.*`, `appointments.*`, `availability.manage`), estructura modular (`src/features/*`) y suites de prueba están listos para iniciar la **Fase 3** en cuanto otorgues tu aprobación explícita.
