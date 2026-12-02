# Arquitectura — Boxik

## 1. Resumen

Boxik es una **SPA React (Vite + TypeScript estricto)** instalable como **PWA**, que habla directamente con **Supabase** (PostgreSQL + PostgREST + Auth + Storage + Edge Functions). La **base de datos es la autoridad**: el aislamiento entre empresas, los permisos y las reglas de negocio críticas viven en PostgreSQL (RLS, constraints, triggers y funciones RPC). La interfaz valida para dar buena experiencia, nunca para dar seguridad.

```mermaid
flowchart LR
  subgraph Cliente["Navegador / PWA instalada"]
    APP["SPA Boxik<br/>React + Vite"]
    PLAT["Panel SUPERADMIN<br/>(entrada separada)"]
    SW["Service Worker<br/>(solo shell estática)"]
  end

  subgraph Supabase["Supabase (local en Docker durante Fases 1–9)"]
    AUTH["Auth (GoTrue)"]
    REST["PostgREST<br/>tablas + RPC"]
    STO["Storage"]
    EDGE["Edge Functions<br/>(invitaciones por correo)"]
    PG[("PostgreSQL<br/>RLS · constraints · triggers")]
    MAIL["Mailpit (solo local)"]
  end

  APP -- "JWT de usuario" --> REST
  APP --> AUTH
  APP --> STO
  APP --> EDGE
  PLAT -- "JWT + MFA" --> REST
  REST --> PG
  STO --> PG
  EDGE -- "service role (solo servidor)" --> AUTH
  AUTH --> MAIL
  SW -. "precache de assets" .- APP
```

## 2. Decisiones principales

| Tema | Decisión | ADR |
|---|---|---|
| Stack de interfaz | Vite + React SPA (reemplaza al prototipo Next.js) | [ADR-0001](ADR/0001-vite-react-spa.md) |
| Multi-tenancy | Esquema compartido, `workspace_id` en cada tabla de negocio, RLS | [ADR-0002](ADR/0002-shared-schema-multitenancy.md) |
| Autorización | Membresía y permisos resueltos en la base en cada consulta, no en claims del JWT | [ADR-0003](ADR/0003-db-resolved-authorization.md) |
| Dinero | Enteros en unidades menores (centavos) | [ADR-0004](ADR/0004-money-minor-units.md) |
| Integridad entre tenants | FK compuestas `(workspace_id, id)` | [ADR-0005](ADR/0005-composite-tenant-foreign-keys.md) |
| Finanzas | Registros de solo inserción con anulación, nunca borrado | [ADR-0006](ADR/0006-append-only-finance.md) |
| PWA offline | Solo lectura de la shell; sin datos sensibles en caché persistente | [ADR-0007](ADR/0007-pwa-offline-scope.md) |
| SUPERADMIN | Tabla propia `platform_admins`, independiente de los workspaces | [ADR-0008](ADR/0008-platform-admin-separation.md) |
| Tokens de sesión | Almacenamiento por defecto de supabase-js con mitigaciones (decisión pendiente) | [ADR-0009](ADR/0009-session-token-storage.md) |
| Patentes y teléfonos | Normalización + validación en cliente y en base | [ADR-0010](ADR/0010-plate-phone-normalization.md) |
| Agenda | Exclusión de superposiciones con `EXCLUDE USING gist` | [ADR-0011](ADR/0011-appointment-overlap-exclusion.md) |
| Lógica de negocio | RPC en PostgreSQL para operaciones multi-paso y financieras | [ADR-0012](ADR/0012-business-logic-placement.md) |
| Prototipo previo | Se archiva fuera del build | [ADR-0013](ADR/0013-prototype-handling.md) |

## 3. Dónde vive cada responsabilidad

| Capa | Responsabilidad | No hace |
|---|---|---|
| **PostgreSQL** | Aislamiento (RLS), permisos, integridad (FK, checks, exclusiones), transiciones de estado, cálculos financieros, auditoría | Renderizar, formatear para la UI |
| **RPC (funciones SQL)** | Operaciones multi-paso y atómicas: invitaciones, roles, crear/reprogramar/transicionar turnos, cobros, anulaciones, cierre de caja, seguimientos CRM | Confiar en parámetros como `workspace_id` sin verificar permiso |
| **PostgREST directo** | CRUD simple con RLS: clientes, vehículos, servicios, plantillas, configuración | Operaciones financieras o de permisos |
| **Edge Functions** | Lo que necesita secretos o servicios externos: enviar invitaciones con la API de administración de Auth | Lógica que puede vivir en SQL |
| **SPA** | Experiencia, validación de formularios (Zod compartido), caché en memoria (TanStack Query), formato es-AR | Decidir quién puede ver o hacer qué |
| **Service Worker** | Precache de la shell y assets estáticos, aviso de actualización | Cachear respuestas de la API |

## 4. Estructura de carpetas (objetivo a partir de la Fase 1)

```
boxik/
├── brand/                     Identidad visual (fuente de verdad de marca)
├── docs/                      Esta documentación
├── public/                    Íconos PWA, favicon, robots.txt
├── src/
│   ├── app/                   Arranque de la app de workspaces
│   │   ├── main.tsx
│   │   ├── router.tsx         Rutas y guards
│   │   ├── providers.tsx      QueryClient, Auth, Theme, Toaster
│   │   └── layouts/           AuthLayout, WorkspaceLayout, ErrorLayout
│   ├── platform/              Arranque del panel SUPERADMIN (entrada separada)
│   │   ├── main.tsx
│   │   └── router.tsx
│   ├── features/              Un directorio por módulo, autocontenido
│   │   ├── auth/
│   │   ├── workspaces/        Selector de espacio, contexto activo
│   │   ├── members/           Usuarios, invitaciones, roles
│   │   ├── dashboard/
│   │   ├── agenda/
│   │   ├── customers/
│   │   ├── vehicles/
│   │   ├── services/
│   │   ├── employees/
│   │   ├── jobs/
│   │   ├── finance/
│   │   ├── crm/
│   │   ├── whatsapp/
│   │   ├── settings/
│   │   └── platform-admin/
│   │       └── (cada módulo)  api/ · components/ · hooks/ · schemas/ · routes.tsx · types.ts · __tests__/
│   ├── shared/
│   │   ├── ui/                Componentes shadcn/ui (generados y adaptados a la marca)
│   │   ├── components/        AppShell, DataTable, EmptyState, StatusChip, ConfirmDialog…
│   │   ├── lib/               supabase.ts, query-client.ts, env.ts, money.ts, dates.ts, plate.ts, phone.ts, permissions.ts
│   │   ├── hooks/
│   │   └── types/database.ts  Tipos generados por `supabase gen types`
│   └── styles/                tokens.css (desde brand/assets/tokens.css), globals.css
├── supabase/
│   ├── config.toml
│   ├── migrations/            AAAAMMDDHHMMSS_descripcion.sql (solo hacia adelante)
│   ├── functions/             Edge Functions (Deno)
│   ├── seed.sql               Datos de desarrollo (nunca en producción)
│   └── tests/                 Pruebas pgTAP (*.test.sql)
├── tests/
│   ├── integration/           Vitest + supabase-js contra Supabase local
│   ├── e2e/                   Playwright
│   └── fixtures/              Usuarios y datos de las organizaciones de prueba
├── index.html                 Entrada de la app
├── platform.html              Entrada del panel SUPERADMIN
└── vite.config.ts
```

**Reglas de dependencia:** `features/*` puede importar de `shared/*`; un feature no importa internals de otro feature (solo su API pública `index.ts`); `shared/*` nunca importa de `features/*`.

## 5. Rutas y contexto de workspace

- App de workspaces: `/login`, `/invitacion/:token`, `/espacios` (selector), `/w/:workspaceSlug/hoy`, `/w/:workspaceSlug/agenda`, etc.
- Panel SUPERADMIN: entrada separada (`platform.html`), rutas `/platform/...`. En producción podrá servirse desde un subdominio con controles de red adicionales.
- El workspace activo **está en la URL**: permite enlaces directos, varias pestañas con espacios distintos sin mezclar datos y una fuente de verdad única.
- Todas las claves de TanStack Query empiezan con `['ws', workspaceId, ...]`. Cambiar de workspace no comparte caché entre espacios; cerrar sesión limpia todo el `QueryClient`.
- Los guards de rutas mejoran la experiencia (no mostrar lo que no se puede usar). **No son seguridad**: si alguien fuerza la URL, la base devuelve vacío o error.

## 6. Estado y datos en la interfaz

| Tipo de estado | Herramienta |
|---|---|
| Datos del servidor | TanStack Query (caché en memoria, sin persistencia en disco) |
| Formularios | React Hook Form + Zod (esquemas compartidos con validaciones de dominio) |
| Estado de UI local | `useState` / `useReducer` |
| Preferencias no sensibles (tema, barra lateral) | `localStorage` (permitido: no es información de negocio) |
| Sesión | supabase-js (ver ADR-0009) |

No se usa un store global adicional (Redux, Zustand) salvo necesidad demostrada.

## 7. Errores y feedback

- Los errores de PostgreSQL/PostgREST se traducen a mensajes del rubro en un único mapeador (`shared/lib/errors.ts`), por código (`23505` duplicado, `23P01` superposición de turno, `42501` sin permiso, `P0001` regla de negocio).
- Las RPC de negocio lanzan errores con código propio en `HINT`/`DETAIL` para mostrar el mensaje correcto.
- Feedback inmediato con toasts (máximo tres, "Deshacer" cuando la operación lo permite) y estados de carga sin saltos de layout.

## 8. Dependencias previstas

Versiones exactas se fijan en la Fase 1 con `npm install --save-exact` tras verificar la última estable compatible (ver [ADR-0001](ADR/0001-vite-react-spa.md)). Se registran en `package.json`, `package-lock.json` y en la tabla de [LOCAL_DEVELOPMENT.md](LOCAL_DEVELOPMENT.md#versiones).

| Paquete | Para qué | Justificación |
|---|---|---|
| react, react-dom | UI | Requerido |
| vite, @vitejs/plugin-react | Build y dev server | Requerido |
| typescript | Tipado estricto | Requerido |
| tailwindcss + plugin de Vite | Estilos | Requerido |
| shadcn/ui (copiado al repo) + radix-ui | Componentes accesibles | Requerido; el código queda en `shared/ui` |
| @supabase/supabase-js | Cliente de Supabase | Requerido |
| react-router | Ruteo | Requerido |
| @tanstack/react-query | Datos del servidor | Requerido |
| react-hook-form, zod, @hookform/resolvers | Formularios y validación | Requerido |
| recharts | Gráficos | Requerido |
| vite-plugin-pwa (Workbox) | PWA | Requerido |
| libphonenumber-js | Normalizar y validar teléfonos internacionales (E.164) | Validar teléfonos a mano es fuente segura de errores |
| date-fns + @date-fns/tz | Fechas en zona horaria del workspace | Evita errores de zona horaria en reportes y agenda |
| @fontsource-variable/archivo, @fontsource/ibm-plex-mono | Fuentes de marca autoalojadas | Funciona offline, sin CDN de terceros (privacidad y CSP) |
| sonner | Toasts (recomendado por shadcn/ui) | Evita implementar una cola de avisos propia |
| vitest, @testing-library/react, @testing-library/user-event, jsdom | Unit e integración | Requerido |
| @playwright/test | E2E | Requerido |
| eslint, typescript-eslint, eslint-plugin-react-hooks, prettier | Calidad | Estándar |

Toda dependencia nueva fuera de esta tabla requiere justificación en el informe de fase.

## 9. Extensibilidad: cómo se agrega un módulo nuevo

1. Registrar el módulo en `features` (catálogo de entitlements) y sus permisos en `permissions` mediante una migración.
2. Crear tablas con `workspace_id`, FK compuestas, triggers estándar y políticas RLS del template (ver [RLS_POLICIES.md](RLS_POLICIES.md)).
3. Agregar pruebas pgTAP de aislamiento usando los helpers comunes.
4. Crear `src/features/<modulo>/` con su `routes.tsx`, registrar las rutas y el ítem de navegación condicionado al permiso y al entitlement.
5. Actualizar RBAC.md, DATABASE.md, ERD.md y CHANGELOG.md.

No se necesita tocar la infraestructura ni crear instalaciones por cliente.
