# Estrategia de testing y calidad — Boxik

Ninguna fase se declara terminada si alguna suite falla o si `npm run lint`, `npm run typecheck`, `npm test` o `npm run build` devuelven error.

## 1. Pirámide de pruebas

| Capa | Herramienta | Qué valida | Cuándo corre |
|---|---|---|---|
| **Estático** | TypeScript (`strict`), ESLint | Tipos, reglas de hooks, seguridad básica | Cada cambio / CI local |
| **Unitarias** | Vitest + React Testing Library | Dominio puro (dinero, patentes, teléfonos E.164, fechas/TZ, plantillas WhatsApp, validaciones Zod, hooks, componentes) | `npm test` |
| **Base de datos y RLS** | **pgTAP** (`supabase test db`) | Esquema, constraints, triggers, exclusión de superposiciones, permisos RBAC, **aislamiento multi-workspace**, inmutabilidad financiera | `npm run test:db` |
| **Integración API** | Vitest + `@supabase/supabase-js` contra Supabase local | Flujos reales con dos organizaciones (A y B) usando clientes autenticados (JWT), RPC, Storage, concurrencia e idempotencia | `npm run test:integration` |
| **E2E y Responsive** | Playwright contra Vite + Supabase local | Flujos completos de usuario, permisos en UI, desktop/tablet/mobile sin scroll horizontal, PWA y offline | `npm run test:e2e` |

## 2. Escenario base multi-workspace (fixtures)

Todas las pruebas de base de datos, integración y E2E usan como mínimo **dos organizaciones independientes** definidas en `supabase/seed.sql`:

- **Organización A — Lavadero Del Parque (`del-parque`)**:
  - `owner.a@test.local` (Workspace Owner)
  - `admin.a@test.local` (Workspace Admin)
  - `recep.a@test.local` (Receptionist)
  - `oper.a@test.local` (Operator)
  - `fin.a@test.local` (Finance)
- **Organización B — AutoSpa Norte (`autospa-norte`)**:
  - `owner.b@test.local` (Workspace Owner)
  - `oper.b@test.local` (Operator)
- **Usuarios especiales:**
  - `multi@test.local`: Owner en A y Operator en B (valida que permisos no se mezclen).
  - `revoked@test.local`: membresía revocada en A (valida corte inmediato).
  - `superadmin@pragma.test.local`: SUPERADMIN de plataforma.

**Bienvenida del onboarding en E2E:** los usuarios del seed no tienen progreso guardado, así que ven la bienvenida al entrar. Las specs de flujos importan `test` desde `tests/e2e/fixtures.ts`, que la descarta con "Explorar por mi cuenta" si aparece (`page.addLocatorHandler`). `onboarding.spec.ts` no usa ese fixture: crea un usuario nuevo por prueba con `auth.admin.createUser` y lo suma a A o B, para medir el primer ingreso real sin tocar a los del seed. Esos usuarios (Dueños incluidos) quedan en el stack: **después de correr E2E, `npm run test:db` necesita un stack recién reseteado**, porque pgTAP verifica, por ejemplo, que A tenga un único Owner.

## 3. Cobertura obligatoria por categoría

1. **Autenticación:** login válido/inválido, usuario no verificado, aceptación de invitación válida/vencida/ya usada/email distinto, revocación de sesión.
2. **Autorización (RBAC):** matriz positiva y negativa por rol, intentos de escalamiento (Admin → Owner, Owner → SUPERADMIN, eliminar último Owner, modificar rol de sistema).
3. **Aislamiento RLS (SQL + supabase-js):** para cada tabla y bucket de Storage, usuario A no puede leer, insertar, actualizar ni eliminar filas de B ni cruzar FKs usando UUIDs de B. Prueba de catálogo que falla si cualquier tabla de `public` no tiene RLS activado.
4. **Operaciones financieras:** apertura/cierre de caja, cálculo de efectivo esperado y diferencia, pagos parciales y multimedio, devoluciones ≤ pago neto, anulación con motivo, imposibilidad de `DELETE`/`UPDATE` silencioso, separación de movimientos internos vs. P&L.
5. **Concurrencia:**
   - Dos inserciones simultáneas en el mismo box y franja horaria → una tiene éxito, la otra recibe `23P01`.
   - Dos cobros simultáneos con la misma `idempotency_key` → un único pago confirmado.
   - Dos cierres simultáneos de la misma sesión de caja → solo uno cierra.
   - Dos aperturas simultáneas de seguimiento CRM para el mismo cliente → una sola abierta.
6. **Migraciones:** `supabase db reset` limpio sin errores + ejecución completa de pgTAP.
7. **PWA:** manifest válido, registro del Service Worker, indicador offline, bloqueo de escrituras sin red y verificación de que Cache Storage no contiene respuestas de API.
8. **Responsive:** Playwright en viewports `1440x900` (desktop), `1024x768` (tablet) y `390x844` (mobile) verificando `document.documentElement.scrollWidth <= window.innerWidth` en todas las rutas.
9. **Regresión:** todo bug encontrado en cualquier fase incorpora un test que falla antes del fix y pasa después.

> **Las suites de integración y E2E escriben datos** en el stack al que apunta `.env.local`, y `supabase db reset` borra todo. Usalos solo contra un stack local descartable (ver [LOCAL_DEVELOPMENT.md](LOCAL_DEVELOPMENT.md#stack-descartable)).

> **`05_decisions_d11_d16.test.sql` activa y ejecuta la limpieza de auditoría dentro de una transacción que se revierte.** Corré `npm run test:db` solo en un stack descartable.

## 4. Comandos estándar

| Comando | Descripción |
|---|---|
| `npm test` | Pruebas unitarias (Vitest) |
| `npm run test:db` | Pruebas SQL/RLS con pgTAP (`supabase test db`) |
| `npm run test:integration` | Pruebas de integración contra Supabase local |
| `npm run test:e2e` | Pruebas E2E, PWA y responsive (Playwright) |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` en modo estricto |
| `npm run build` | Verificación de variables de entorno + build de producción Vite + PWA |

## 5. Trazabilidad {#trazabilidad}

A medida que cada fase se completa, se vincula cada requisito obligatorio (`REQUIREMENTS.md`) con su archivo de prueba:

| Fase | Requisitos cubiertos | Suites asociadas | Estado |
|---|---|---|---|
| 1 | C-01..18, NFR-PWA-*, NFR-OPS-* | `src/shared/lib/__tests__/*`, `src/shared/components/__tests__/*`, `supabase/tests/00_foundation.test.sql`, `tests/e2e/pwa.spec.ts`, `tests/e2e/responsive.spec.ts` | ✅ En verde |
| 2 | NFR-SEC-01..12, FR-PLT-01..09 | `supabase/tests/01_rls_catalog_and_privileges.test.sql`, `supabase/tests/02_multitenancy_rbac_rls.test.sql`, `tests/integration/tenancy-isolation.test.ts`, `tests/integration/auth-and-invitations.test.ts`, `tests/e2e/phase2-flows.spec.ts` | ✅ En verde |
| 3 | FR-CLI-*, FR-VEH-*, FR-SRV-*, FR-AGD-* | `supabase/tests/03_phase3_to_7_rls_and_business.test.sql`, `tests/integration/operations-and-finance.test.ts`, `tests/e2e/phase3-7-operations.spec.ts` | ✅ En verde |
| 4 | FR-EMP-01..05, D-08 | `supabase/tests/03_phase3_to_7_rls_and_business.test.sql`, `tests/integration/operations-and-finance.test.ts`, `tests/e2e/phase3-7-operations.spec.ts` | ✅ En verde |
| 5 | FR-FIN-01..10 | `supabase/tests/03_phase3_to_7_rls_and_business.test.sql`, `tests/integration/operations-and-finance.test.ts`, `tests/e2e/phase3-7-operations.spec.ts` | ✅ En verde |
| 6 | FR-CRM-*, FR-WA-* | `src/shared/lib/__tests__/whatsapp.test.ts`, `supabase/tests/03_phase3_to_7_rls_and_business.test.sql`, `tests/e2e/phase3-7-operations.spec.ts` | ✅ En verde |
| 7 | FR-DSH-01..04, D-06, D-09 | `supabase/tests/03_phase3_to_7_rls_and_business.test.sql`, `tests/integration/operations-and-finance.test.ts`, `tests/e2e/phase3-7-operations.spec.ts` | ✅ En verde |
| 8 | NFR-UX-01..06, NFR-PWA-01..04 | `tests/e2e/responsive.spec.ts`, `tests/e2e/pwa.spec.ts`, `tests/e2e/phase3-7-operations.spec.ts` | ✅ En verde |

| Cierre v1 | FR-AGD-02/06, FR-FIN-04, FR-CRM-01/02, FR-PLT-08, FR-PLT-10, FR-VEH-05, CSP (ADR-0009) | `supabase/tests/04_v1_functional_closure.test.sql`, `tests/e2e/v1-closure.spec.ts`, `tests/e2e/pwa.spec.ts`, `tests/integration/operations-and-finance.test.ts` (8 reservas simultáneas), `src/shared/lib/__tests__/{workspace-time,fetch-all,search}.test.ts` | ✅ En verde ([resultados](PROJECT_STATUS.md)) |

| Decisiones D-11 a D-16 | FR-AGD-03, FR-FIN-02/04/07/08, FR-CLI-05, FR-DSH-01, retención | `supabase/tests/05_decisions_d11_d16.test.sql`, `tests/integration/operations-and-finance.test.ts` (cobros simultáneos), `tests/e2e/v1-closure.spec.ts` | ✅ En verde ([resultados](PROJECT_STATUS.md)) |

| Onboarding | Bienvenida, recorridos por rol y módulo, puesta en marcha, ayuda, persistencia y aislamiento | `supabase/tests/06_onboarding.test.sql`, `src/features/onboarding/__tests__/*`, `tests/e2e/onboarding.spec.ts` | ✅ En verde ([resultados](PROJECT_STATUS.md)) |

| Alta rápida en el turno | Búsqueda por patente, teléfono o nombre; alta de cliente y vehículo atómica e idempotente; patentes duplicadas y de otro titular; permisos separados; aislamiento | `supabase/tests/07_appointment_intake.test.sql`, `tests/integration/appointment-intake.test.ts` (mismas claves, misma patente y mismo box en paralelo), `src/features/agenda/__tests__/*`, `tests/e2e/appointment-intake.spec.ts` | ✅ En verde ([resultados](PROJECT_STATUS.md)) |
| Equipo: puesto = rol | Ficha con rol del mismo workspace o de sistema; rol impuesto por la cuenta vinculada y arrastrado por `change_member_role`; Propietario solo por Owner; Recepción sin escritura; aislamiento; invitación asociada a la ficha y vínculo auditado al aceptar | `supabase/tests/08_team_role_as_position.test.sql`, `tests/integration/auth-and-invitations.test.ts` (Dar acceso por la Edge Function), `src/features/team/__tests__/*`, `tests/e2e/team.spec.ts` | ✅ En verde ([resultados](PROJECT_STATUS.md)) |

La cobertura es por suite y grupo de requisitos; no hay una prueba individual por cada ID.

## 6. Limitaciones conocidas del entorno de testing

- **Instalación nativa en iOS Safari y Android real:** Playwright valida el manifest, Service Worker, comportamiento offline y responsive en Chromium/WebKit, pero la instalación real en pantalla de inicio de iOS/Android requiere verificación manual en dispositivo físico (documentada en Fase 8).
- **WhatsApp externo (`wa.me`):** las pruebas verifican la normalización del número, la composición de la URL y la apertura segura (`noopener,noreferrer`), sin enviar mensajes reales a WhatsApp.
- **Docker y Supabase CLI en el entorno local:** ver relevamiento de Fase 0 en [LOCAL_DEVELOPMENT.md](LOCAL_DEVELOPMENT.md#estado-del-entorno-detectado) — se requiere Docker Desktop en ejecución y permisos de escritura para el socket de Docker y `~/.supabase`.
