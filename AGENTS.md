# Boxik — guía para agentes y desarrolladores

Fuente central de instrucciones del repositorio. Los detalles viven en `docs/`; acá van las reglas y dónde buscar.

## Propósito y contexto comercial

SaaS multi-workspace de **PRAGMA Studio** para lavaderos de vehículos en Argentina: agenda por box, clientes, vehículos, trabajos, caja, CRM y WhatsApp manual. PRAGMA vende el mismo producto a muchas empresas sobre una sola infraestructura, así que **una fuga de datos entre workspaces es el peor error posible**. Estado real: [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md).

## Stack

React 19, Vite 8, TypeScript estricto, Tailwind 4, TanStack Query 5, React Hook Form + Zod 4, react-router 7, Recharts, vite-plugin-pwa. Supabase (PostgreSQL 17, Auth, Storage, Edge Functions). Vitest, pgTAP y Playwright. No cambies el stack ni sumes dependencias sin justificación.

## Arquitectura y carpetas

La base decide y la interfaz muestra ([ARCHITECTURE](docs/ARCHITECTURE.md), [ADR](docs/ADR/README.md)).

| Carpeta | Contenido |
|---|---|
| `src/app/` | Entrada `index.html`; rutas y navegación en `router.tsx` |
| `src/platform/` | Entrada `platform.html` (SUPERADMIN, sin Service Worker) |
| `src/features/<modulo>/` | Páginas, secciones, esquemas y pruebas del módulo |
| `src/shared/` | `ui/`, `components/`, `lib/`, `hooks/`, `types/database.ts` (generado) |
| `supabase/` | Migraciones, Edge Function `boxik-invite-user`, seed local y pgTAP |
| `tests/` | `integration/` y `e2e/` |
| `brand/` | Identidad visual |

`shared/` nunca importa de `features/`, `app/` ni `platform/`.

## Reglas de desarrollo

- Interfaz en español rioplatense con voseo; código, tablas y permisos en inglés.
- Nada simulado, sin botones sin acción ni datos de negocio hardcodeados.
- Query keys con `workspaceQueryKey(workspaceId, ...)`.
- Permisos y workspace pueden llegar después del primer render: no los uses para inicializar `useState`; derivá el valor.
- Fechas visibles y cortes de día siempre en la zona horaria del workspace: `shared/lib/workspace-time.ts`.
- PostgREST corta en 1000 filas: paginá o usá `fetchAllPages`. Buscá en el servidor con `toIlikeTerm`.
- Errores al usuario mediante `shared/lib/errors.ts`; cada código nuevo de una RPC suma su mensaje.
- Las escrituras se deshabilitan sin conexión (`useOnlineStatus`).
- ESLint es `strict-type-checked`: no lo silencies.
- Los atributos `data-tour` anclan los recorridos guiados: si movés o renombrás uno, actualizá `src/features/onboarding/tours.ts` ([cómo](docs/ARCHITECTURE.md#10-onboarding-y-recorridos-guiados)).

## Seguridad, aislamiento y autorización

Detalle: [MULTI_TENANCY](docs/MULTI_TENANCY.md), [RBAC](docs/RBAC.md), [RLS_POLICIES](docs/RLS_POLICIES.md), [SECURITY](docs/SECURITY.md).

- Toda tabla de negocio lleva `workspace_id`, RLS habilitado **y forzado**, FK compuestas `(workspace_id, x_id)` y el trigger de inmutabilidad.
- RPC que escribe: `security definer`, `set search_path = ''`, workspace tomado de la fila bloqueada, `boxik_private.assert_permission(...)` antes de cualquier efecto, validación de cada id recibido, auditoría y `revoke execute` a `public, anon`.
- `usePermission` es solo experiencia. Módulos y límites del plan se aplican en la base.
- El Operador no accede a datos de contacto del cliente (D-08). SUPERADMIN exige MFA `aal2` y solo ve agregados (D-07, D-09).
- Nunca `service_role` ni secretos en `src/` ni en variables `VITE_*`. Nada de negocio en `localStorage`. Sin scripts externos: la CSP del build los bloquea.

## Migraciones

- Esquemas: `boxik` (API) y `boxik_private` (interno). **Nunca crees objetos en `public`** ni cambies sus permisos: la base de producción es compartida ([ADR-0014](docs/ADR/0014-dedicated-schemas-shared-project.md)).
- Solo hacia adelante: **nunca edites una migración aplicada**. Creá otra con `supabase migration new`.
- Aplicá con `supabase migration up --local` y regenerá tipos con `npm run db:types`.
- Datos de referencia en migraciones; datos de prueba en `seed.sql`, que nunca se usa fuera de local.

## Datos financieros

- Dinero en `bigint` de centavos (`*_minor`, `shared/lib/money.ts`), nunca flotantes.
- Cobros, egresos, movimientos y sesiones no se borran ni se editan: se anulan con motivo mediante RPC.
- Toda escritura financiera lleva `idempotency_key`. Los movimientos internos no son ingresos ni egresos.
- Los precios se congelan en el turno.

## Sistema de diseño

`src/shared/ui`, variables de `src/styles/tokens.css` y [brand-guidelines](brand/identity/brand-guidelines.md). Modo claro y oscuro, sin scroll horizontal desde 320 px, WCAG AA. No rediseñes la interfaz general.

## Comandos

```bash
npm run dev            # desarrollo
npm run format:check   # Prettier
npm run lint
npm run typecheck
npm test               # unitarias
npm run test:db        # pgTAP; solo en un stack descartable
npm run test:integration   # ESCRIBE en la base de .env.local
npm run test:e2e           # ESCRIBE; requiere npm run build previo
npm run build
```

## Restricciones críticas

- **No ejecutes `supabase db reset`, `supabase stop --no-backup` ni las suites que escriben contra una base con datos que importen.** Usá un [stack descartable](docs/LOCAL_DEVELOPMENT.md#stack-descartable).
- No debilites RLS ni permisos, ni cambies una prueba para ocultar un error.
- No hagas push, deploys ni recursos remotos sin pedido explícito de PRAGMA.
- Fuera de la v1: WhatsApp Business API, facturación electrónica, cobro de suscripciones, reservas públicas y escritura offline.
- Cambios de reglas de negocio o de arquitectura: documentalos como decisión pendiente en PROJECT_STATUS.

## Procedimiento para una funcionalidad nueva

1. Ubicá el requisito en [REQUIREMENTS](docs/REQUIREMENTS.md); si no existe, pedí aprobación.
2. Migración con RLS, permisos, RPC y auditoría ([DATABASE](docs/DATABASE.md)).
3. pgTAP: aislamiento entre workspaces y permiso negativo. Integración si hay concurrencia.
4. `npm run db:types`, interfaz en `src/features/`, ruta y navegación condicionadas al permiso.
5. Prueba unitaria o E2E del flujo y todos los comandos de arriba en verde.
6. Actualizá el doc afectado, [CHANGELOG](docs/CHANGELOG.md), [PROJECT_STATUS](docs/PROJECT_STATUS.md) y el [manual](docs/MANUAL_DE_USUARIO.md).

Los informes de `docs/phases/` y los ADR son históricos: no los reescribas. Índice completo: [docs/README.md](docs/README.md).
