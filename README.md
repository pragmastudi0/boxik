# Boxik — SaaS multi-workspace para lavaderos de vehículos

**Tu lavadero, box por box.** Plataforma de PRAGMA Studio diseñada para administrar múltiples organizaciones y lavaderos de forma aislada sobre una infraestructura compartida.

> **Estado:** FASES 0 a 9 completadas en entorno local (pendiente Fase 10: repositorio privado GitHub tras confirmación explícita del nombre). Documentación técnica completa en [`/docs`](docs/README.md).

## Stack tecnológico

- **Frontend:** React + Vite + TypeScript estricto + Tailwind CSS + `shadcn/ui` + Recharts
- **Datos y estado:** Supabase (`@supabase/supabase-js`) + TanStack Query + React Hook Form + Zod
- **PWA:** `vite-plugin-pwa` (Workbox, `NetworkOnly` para endpoints de API, entrypoints aislados `index.html` y `platform.html`)
- **Testing:** Vitest + React Testing Library + pgTAP (`supabase test db`) + Integración real + Playwright

## Desarrollo local

Seguí la guía paso a paso en [docs/LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md):

```bash
npm ci
supabase start
cp .env.example .env.local
supabase db reset
npm run dev
```

## Scripts principales

| Comando | Descripción |
|---|---|
| `npm run dev` | Servidor de desarrollo Vite |
| `npm run format:check` | Verificación Prettier |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript (`tsc -b --noEmit`) |
| `npm test` | Pruebas unitarias (Vitest) |
| `npm run test:db` | Pruebas SQL/RLS con pgTAP (`supabase test db`) |
| `npm run test:integration` | Pruebas de integración contra Supabase local |
| `npm run test:e2e` | Pruebas E2E, PWA y responsive (Playwright) |
| `npm run build` | Verificación de env + build de producción |
