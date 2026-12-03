# Boxik — SaaS multi-workspace para lavaderos de vehículos

**Tu lavadero, box por box.** Plataforma de PRAGMA Studio para administrar muchos lavaderos, aislados entre sí, sobre una misma infraestructura.

> **Estado:** versión 1 implementada y probada en local; sin despliegue. Detalle, pendientes y decisiones abiertas en [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md).

## Documentación

| Para | Leé |
|---|---|
| Saber qué está hecho y qué falta | [PROJECT_STATUS](docs/PROJECT_STATUS.md) |
| Usar Boxik | [Manual de usuario](docs/MANUAL_DE_USUARIO.md) |
| Trabajar en el código | [AGENTS.md](AGENTS.md) (Claude: [CLAUDE.md](CLAUDE.md)) |
| Producto y requisitos | [PRODUCT_OVERVIEW](docs/PRODUCT_OVERVIEW.md) · [REQUIREMENTS](docs/REQUIREMENTS.md) · [ROADMAP](docs/ROADMAP.md) · [CHANGELOG](docs/CHANGELOG.md) |
| Arquitectura y datos | [ARCHITECTURE](docs/ARCHITECTURE.md) · [DATABASE](docs/DATABASE.md) · [ERD](docs/ERD.md) · [ADR](docs/ADR/README.md) |
| Seguridad | [MULTI_TENANCY](docs/MULTI_TENANCY.md) · [RBAC](docs/RBAC.md) · [RLS_POLICIES](docs/RLS_POLICIES.md) · [SECURITY](docs/SECURITY.md) |
| Operación técnica | [LOCAL_DEVELOPMENT](docs/LOCAL_DEVELOPMENT.md) · [ENVIRONMENT_VARIABLES](docs/ENVIRONMENT_VARIABLES.md) · [TESTING](docs/TESTING.md) · [PWA](docs/PWA.md) · [DEPLOYMENT](docs/DEPLOYMENT.md) · [BACKUP_AND_RECOVERY](docs/BACKUP_AND_RECOVERY.md) |
| Marca | [brand/](brand/README.md) |
| Historia | [Informes de fase](docs/phases/) |

## Stack

- **Frontend:** React 19, Vite 8, TypeScript 6 estricto, Tailwind CSS 4, `shadcn/ui`, Recharts 3
- **Datos:** Supabase (PostgreSQL 17 con RLS forzado), TanStack Query 5, React Hook Form, Zod 4
- **PWA:** `vite-plugin-pwa`, sin caché de datos de la API
- **Pruebas:** Vitest, pgTAP, integración contra Supabase local y Playwright

## Desarrollo local

Guía completa en [LOCAL_DEVELOPMENT](docs/LOCAL_DEVELOPMENT.md). Primera instalación:

```bash
npm ci
supabase start          # aplica migraciones y seed si la base es nueva
cp .env.example .env.local   # completar con `supabase status`
npm run dev
```

Con una base existente, aplicá lo nuevo sin perder datos con `supabase migration up --local`. `supabase db reset` **borra la base local**.

## Scripts

| Comando | Descripción |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run format:check` · `lint` · `typecheck` | Calidad estática |
| `npm test` | Unitarias y de componentes |
| `npm run test:db` | SQL y RLS con pgTAP |
| `npm run test:integration` | Integración (**escribe** en la base local) |
| `npm run test:e2e` | E2E, PWA y responsive (**escribe**; requiere `npm run build`) |
| `npm run db:types` | Regenera `src/shared/types/database.ts` |
| `npm run bootstrap:superadmin` | Crea o reactiva un SUPERADMIN |
| `npm run build` | Verifica variables y compila con PWA y CSP |
