# Changelog — Boxik

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

## [Sin publicar]

### Fases 3 a 9 — Operación integral, finanzas, CRM, Dashboard, PWA y revisión local (2026-12-03)

#### Agregado
- **Fase 3 (`20261203000001`):** Sucursal por defecto automática (`locations`, `D-05`), `boxes`, `business_hours`, `schedule_exceptions`, `customers` (archivo y anonimización Ley 25.326), `vehicles` (patente AR normalizada + transferencia de titularidad), `service_categories`, `services` e historial inmutable `service_price_history`, catálogo `appointment_transitions`, `appointments` (exclusión GiST anti-superposición `23P01` + `version`), `appointment_services` (snapshots inmutables) y `appointment_status_events` append-only. Módulos UI `/clientes`, `/vehiculos`, `/servicios`, `/agenda` y pestañas de disponibilidad en `/configuracion`.
- **Fase 4 (`20261203000002`):** Tablas `employees` y `appointment_assignments`, refuerzo de `transition_appointment` + RPC acotada `get_my_assigned_jobs` (`D-08` sin PII comercial para `Operator`), asignación/desasignación con trazabilidad y cálculo equitativo de productividad (`productivity_by_employee`). Módulos UI `/personal` y `/trabajos`.
- **Fase 5 (`20261203000003`):** Tablas `payment_methods`, `cash_registers`, `cash_sessions` (sesión abierta única por caja), `income_categories`, `expense_categories`, `payments` (cobros/devoluciones idempotentes), `expenses` y `cash_movements` con inmutabilidad financiera (`prevent_financial_mutation`: sin `DELETE` y solo anulación con motivo), vistas `appointment_balances` y `customer_stats` (`security_invoker = true`), arqueo con cierre `FOR UPDATE` (`close_cash_session`) y reporte P&L `finance_report`. Módulo UI `/caja`.
- **Fase 6 (`20261203000004`):** Tablas `customer_followups` (índice único parcial de un seguimiento abierto por cliente), `followup_activities` append-only y `message_templates` (6 plantillas por defecto por workspace), segmentación CRM configurable (`crm_segmented_customers`), utilidades `src/shared/lib/whatsapp.ts` para enlaces `https://wa.me/...` validados y módulo UI `/crm` + editor de plantillas en `/configuracion`.
- **Fase 7 (`20261203000005`):** RPCs reales `dashboard_summary` (bloque financiero `null` si el actor carece de `dashboard.finance`), `revenue_series`, `platform_operational_summary` (`D-09`) y `export_suspended_workspace_data` ampliada con tablas operativas completas (`D-06`). Módulo UI `DashboardPage` con gráficos Recharts adaptados a modo claro/oscuro.
- **Fases 8 y 9:** Code-splitting por ruta (`React.lazy` + `Suspense`), seeds locales completos Org A y Org B en `supabase/seed.sql`, suites `03_phase3_to_7_rls_and_business.test.sql`, `operations-and-finance.test.ts`, `phase3-7-operations.spec.ts` y `whatsapp.test.ts`, reportes `PHASE_3_REPORT.md` a `PHASE_9_REPORT.md` y sincronización completa de `/docs`.

### Fase 2 — Multi-workspace, autenticación, RBAC y RLS (2026-12-02)

#### Agregado
- Migraciones versionadas de plataforma, identidad, catálogo RBAC/entitlements, RLS forzado, privilegios por columna, bucket privado `workspace-assets` y 25 RPCs seguras (`20261202000002` a `20261202000006`).
- Edge Function local `supabase/functions/invite-user` para invitar usuarios nuevos o vincular usuarios existentes a un nuevo espacio sin duplicar identidad, entregando correos a Mailpit.
- Script `scripts/bootstrap-superadmin.mjs` (`npm run bootstrap:superadmin`) para inicializar un SUPERADMIN sin credenciales hardcodeadas y seed local (`supabase/seed.sql`) con organizaciones/workspaces A, B, C (suspendido) y personas de prueba.
- Flujos Auth completos en SPA (`LoginPage`, `ForgotPasswordPage`, `ResetPasswordPage`, `AcceptInvitationPage`, `ProfilePage`), selector multi-workspace (`/espacios`), aislamiento de caché con `WorkspaceSessionGuard`, pantalla de espacio suspendido con exportación propia del Owner (`D-06`), gestión de equipo/invitaciones/roles personalizados (`/w/:slug/equipo`), configuración del espacio (`/w/:slug/configuracion`) y auditoría inmutable (`/w/:slug/auditoria`).
- Consola aislada SUPERADMIN en `/platform.html` (`PlatformConsoleApp`) con login propio, enrolamiento y verificación obligatoria de MFA TOTP (`aal2`, `D-07`), métricas agregadas (`D-09`), creación idempotente de empresas/workspaces, suspensión/reactivación, invitación de Owners y retención de auditoría (`D-10`), aislada del Service Worker PWA.
- Suites de verificación multi-tenant completas: pgTAP (`53/53` aserciones), Vitest unitarias (`26/26`), integración real contra Supabase local + Mailpit (`12/12`) y Playwright E2E PWA/responsive/flujos (`12/12`).

### Fase 1 — Fundación local y PWA (2026-12-02)

#### Agregado
- Proyecto limpio sobre **Vite `8.4.1` + React `19.3.1` + TypeScript `6.0.3` (`strict: true`) + Tailwind CSS `4.3.5`** con dependencias fijadas (`--save-exact`) y prototipo previo de Next.js archivado en Git (`archive/nextjs-prototype`).
- Dos entrypoints separados: `index.html` (app operativa PWA) y `platform.html` (base para panel SUPERADMIN, excluida de manifest y Service Worker mediante `stripPlatformManifestPlugin`).
- Sistema visual Boxik en `src/styles/tokens.css`, `src/styles/globals.css` (fuentes autoalojadas `Archivo` e `IBM Plex Mono`), primitivas UI (`src/shared/ui/*`), componentes de shell (`AppShell`, `BoxikIcons`, `ConnectivityBanner`, `PwaUpdateBanner`, `ConfirmDialog`, `EmptyState`, `ErrorState`, `LoadingSkeleton`, `StatusChip`).
- Utilidades base y seguridad cliente: `env.ts` + `scripts/check-env.mjs`, `supabase.ts`, `query-client.ts` (`workspaceQueryKey`, `resetWorkspaceCache`, `WorkspaceSessionGuard`), `money.ts`, `plate.ts`, `phone.ts`, `color.ts`, `errors.ts`.
- PWA con `vite-plugin-pwa` (`registerType: 'prompt'`, `NetworkOnly` para endpoints Supabase y `/platform/`, indicador offline y bloqueo de envíos sin red).
- Supabase CLI local (`supabase/config.toml` en rango `54420–54429`, `enable_signup = false`, `jwt_expiry = 900`, MFA TOTP habilitado), migración `20261202000001_foundation_extensions_and_private_schema.sql`, `seed.sql` base y suite pgTAP `supabase/tests/00_foundation.test.sql`.
- Suites iniciales en Vitest + RTL (`8` archivos), pgTAP (`12` aserciones base) y Playwright PWA/responsive (`6` pruebas en `1440x900`, `1024x768`, `390x844` claro/oscuro).
- Informe de cierre en `/docs/phases/PHASE_1_REPORT.md` y actualización de `/docs/LOCAL_DEVELOPMENT.md`.

### Fase 0 — Discovery y arquitectura (2026-12-02)

#### Agregado
- Documentación fundacional completa en `/docs`:
  - `README.md`, `PRODUCT_OVERVIEW.md`, `REQUIREMENTS.md`
  - `ARCHITECTURE.md`, `MULTI_TENANCY.md`, `DATABASE.md`, `ERD.md`
  - `RBAC.md`, `RLS_POLICIES.md`, `SECURITY.md`
  - `PWA.md`, `TESTING.md`, `LOCAL_DEVELOPMENT.md`, `ENVIRONMENT_VARIABLES.md`
  - `DEPLOYMENT.md`, `BACKUP_AND_RECOVERY.md`, `ROADMAP.md`, `CHANGELOG.md`
  - 13 registros de decisión de arquitectura en `/docs/ADR/` (`0001` a `0013`)
  - Informe de cierre de fase y criterios de aceptación de Fase 1 en `/docs/phases/PHASE_0_REPORT.md`

#### Relevado
- Se documentó la existencia de un prototipo previo en Next.js 16 en la raíz del directorio y su plan de archivo/reemplazo limpio al iniciar la Fase 1 ([ADR-0013](ADR/0013-prototype-handling.md)).
- Se identificaron contradicciones, riesgos técnicos y 10 decisiones pendientes para aprobación antes de avanzar a la Fase 1.
