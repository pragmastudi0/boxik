# Changelog — Boxik

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

## [Sin publicar]

### Sin pantallas de Auditoría ni de PWA y red (2026-12-08)

#### Quitado
- **Auditoría** (`/w/:slug/auditoria`) y su enlace en el resumen del espacio. La auditoría se sigue registrando en `audit_logs` y el permiso `audit.read` sigue vigente en la base.
- **PWA y red**: la pantalla de diagnóstico, tanto en el espacio (`/w/:slug/pwa`) como en las rutas públicas (`/pwa`). La PWA, el aviso de nueva versión y el indicador sin conexión siguen igual.
- El grupo del rol en el menú se oculta cuando queda vacío.

### Equipo unificado: el puesto es el rol (2026-12-08)

#### Cambiado
- **Equipo y roles** y **Personal** pasan a ser una sola pantalla, **Equipo** (`/w/:slug/equipo`), con una fila por persona: ficha de personal, cuenta, invitación y puesto juntos. `/personal` redirige.
- **El puesto es el rol.** Se quita el puesto de texto libre:
  - si la persona tiene cuenta, su puesto es el rol de la cuenta y **Cambiar rol** cambia ambos;
  - sin cuenta, se elige un rol del catálogo y se propone al darle acceso.
- **Dar acceso** desde la fila invita con la ficha asociada. Al aceptar, la cuenta queda vinculada sola. **Invitar** puede crear la ficha y la invitación juntas, y **Sumar al personal** crea la ficha de una cuenta existente.
- Una sola entrada de menú, **Equipo**, en Gestión, visible con `employees.read` o `members.read`. La guía de Equipo pasa a la versión 2.

#### Agregado
- Migración `20261203000016`:
  - `employees.role_id`, con backfill desde la cuenta vinculada u Operador;
  - triggers que imponen el rol de la membresía a la ficha vinculada, validan el workspace del rol y reservan el puesto Propietario a un Owner;
  - `workspace_invitations.employee_id`;
  - `create_invitation` con `p_employee_id` opcional;
  - vinculación auditada al aceptar.
- `employees.position` queda como columna heredada, sin escritura.
- Pruebas: `supabase/tests/08_team_role_as_position.test.sql`, `src/features/team/__tests__/team-model.test.ts` y `tests/e2e/team.spec.ts`.

### Alta rápida de cliente y vehículo en el turno (2026-12-04)

#### Agregado
- **Búsqueda única** en *Nuevo turno o recepción*, por patente, teléfono o nombre. Corre en el servidor (`boxik.search_intake`, con RLS de quien busca), con espera de 300 ms y sin descargar la cartera.
- **Alta en el mismo formulario**: cliente y vehículo nuevos, u otro vehículo para un cliente existente. Usa las reglas de Clientes y Vehículos: patente normalizada, extranjera o sin patente, y teléfono E.164.
- **Aviso de patente de otro titular**: no duplica ni transfiere solo. Ofrece usar el titular registrado o transferir con motivo mediante `transfer_vehicle_owner`.
- Migración `20261203000015`:
  - RPC `create_appointment_with_intake`, que crea cliente, vehículo y turno en una sola transacción reutilizando `create_appointment`;
  - permisos `customers.write` y `vehicles.write` exigidos aparte;
  - idempotencia por clave en `boxik.appointment_intake_requests`, una tabla sin acceso directo;
  - auditoría `customer.created` y `vehicle.created` sin datos personales.
- Pruebas:
  - `supabase/tests/07_appointment_intake.test.sql`;
  - `tests/integration/appointment-intake.test.ts`, que cubre concurrencia;
  - `src/features/agenda/__tests__/`;
  - `tests/e2e/appointment-intake.spec.ts`.

#### Cambiado
- El botón principal del formulario indica qué se guarda. La recepción directa ahora dice **Confirmar recepción**.
- La agenda deja de descargar todos los clientes y vehículos.
- La guía de Agenda (versión 2) y el recorrido general (versión 2) enseñan el circuito nuevo y ya no piden cargar clientes y vehículos antes.
- Las opciones de patente y tipo de vehículo, y la regla de nombre del cliente, pasan a `vehicles/vehicle-options.ts` y `customers/customer-rules.ts`. Las comparten las pantallas y el formulario.

### Onboarding interactivo y ayuda (2026-12-03)

#### Agregado
- **Bienvenida** en el primer ingreso a cada espacio, una sola vez y sincronizada entre dispositivos. Se muestra recién cuando sesión, membresía, permisos y progreso están resueltos.
- **Recorridos guiados** sobre la interfaz real, con un motor propio sin dependencias nuevas. Hay uno de bienvenida por rol (Dueño, Administrador, Recepción, Operador corto y para celular, Finanzas, roles personalizados) y guías de Panel, Agenda, Clientes y vehículos, Servicios, Trabajos, Caja, CRM y WhatsApp, Equipo y Configuración. Cada paso se filtra por permiso. Los recorridos navegan entre pantallas, esperan los datos, saltean lo ausente, se pausan con Esc y se retoman desde el último paso.
- Guía de la **consola SUPERADMIN**, después del MFA.
- **"Preparemos tu lavadero."** en el Panel: diez tareas (indispensables, recomendadas y opcionales) calculadas con datos reales. Se puede minimizar u ocultar.
- **Ayuda**: menú contextual en la barra lateral y en el encabezado del celular, y página `/w/:slug/ayuda` con las guías del rol, su estado y el manual.
- Migración `20261203000014`: tabla `boxik.onboarding_progress` (RLS forzado, solo lectura propia), RPC `save_onboarding_progress` y `get_workspace_setup_status`.
- Pruebas: `supabase/tests/06_onboarding.test.sql`, `src/features/onboarding/__tests__/` y `tests/e2e/onboarding.spec.ts`.
- Atributos `data-tour` en las pantallas existentes, sin cambios de comportamiento.

#### Cambiado
- `DialogContent` ignora los clics en la capa del recorrido, así la guía puede acompañar un formulario abierto.
- Las E2E existentes usan `tests/e2e/fixtures.ts`, que descarta la bienvenida si aparece.

### Correos con la marca e invitaciones (2026-12-03)

#### Corregido
- Los enlaces de invitación no iniciaban sesión: el cliente PKCE rechazaba la sesión que devuelve Supabase. Ahora se acepta solo en `/invitacion/`.

#### Agregado
- Plantillas de invitación, enlace de acceso y recupero de clave en `supabase/templates/`.
- E2E que recorre la invitación desde el correo, con cuenta nueva y existente.

### Esquemas propios y configuración de Vercel (2026-12-03)

#### Cambiado
- `public` pasa a `boxik` y `private` a `boxik_private` (`20261203000013`, ADR-0014). Bucket, trigger de Auth y Edge Function llevan prefijo `boxik`.

#### Agregado
- `supabase/shared-project/boxik_baseline.sql` y `scripts/build-shared-baseline.mjs`, para instalar en un proyecto compartido.
- `vercel.json` con rutas y cabeceras. Sin probar en Vercel.

### Decisiones D-11 a D-16 (2026-12-03)

#### Agregado
- **D-11 (`20261203000008`):** permiso `appointments.schedule_exception`, motivo, auditoría y marca en turnos fuera de horario.
- **D-13 (`20261203000009`):** `register_correction` para registros de cajas cerradas y `finance_inconsistencies`.
- **D-16 (`20261203000012`):** limpieza de auditoría por lotes con simulación, retenciones y registro de ejecuciones. Desactivada.

#### Cambiado
- **D-11:** reservar fuera de horario sin permiso o sin motivo se rechaza; antes solo avisaba.
- **D-12 (`20261203000009`):** un cobro no puede superar el saldo del turno.
- **D-13:** los registros de una caja cerrada ya no se anulan.
- **D-14 (`20261203000010`):** la anonimización alcanza patentes, textos de turnos, cobros y CRM, y auditoría. Exige rol Owner y confirmación escrita.
- **D-15 (`20261203000011`):** el panel separa pendiente de cobro, saldo en curso y reservas.
- **D-16:** retención inicial de 731 días; límites de 180 a 3650. `service_role` pierde `UPDATE`, `DELETE` y `TRUNCATE` sobre `audit_logs`.

### Cierre funcional de la v1 (2026-12-03)

#### Agregado
- **Base (`20261203000006`):** edición de turnos (`update_appointment_details`), devoluciones vinculadas al cobro original, segmento CRM "Sin actividad", próximo seguimiento, indicadores de fidelización, límites de plan y gestión de planes.
- **Agenda:** horarios libres, edición de servicios y notas, historial, quién recibió, trabajó y entregó, y WhatsApp desde el turno.
- **Caja:** efectivo esperado a la vista, anulación de movimientos internos, medios de pago y categorías administrables.
- **Otros:** feriados, logo y color aplicados al espacio, edición de roles personalizados, historial por vehículo, búsqueda y duplicados en el servidor, filtros por fecha en el panel, planes en la consola SUPERADMIN.
- **Seguridad:** CSP estricta inyectada en el build (ADR-0009), que estaba documentada y no existía.
- `AGENTS.md`, `CLAUDE.md`, `docs/MANUAL_DE_USUARIO.md` y `docs/PROJECT_STATUS.md`.

#### Corregido
- Deadlock (`40P01`) en reservas simultáneas del mismo box (`20261203000007`).
- `customer_stats` contaba como visitas turnos que no lo eran.
- Se podía anular un cobro que ya tenía devoluciones.
- Fechas visibles en la zona horaria del navegador en lugar de la del workspace.
- Listados truncados a 1000 filas por el límite de PostgREST.
- Documentación que no coincidía con el código (modelo de datos, RPC, variables, comandos).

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
