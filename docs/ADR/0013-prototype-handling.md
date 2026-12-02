# ADR-0013: Manejo del prototipo Next.js previo al iniciar la Fase 1

- **Estado:** Propuesto (pendiente de aprobación en **D-01**)
- **Fecha:** 2026-12-02

## Contexto

Antes de establecer la especificación definitiva de Boxik SaaS multi-workspace (Fase 0), se creó en `/Users/gaspar/boxik` un prototipo inicial en **Next.js 16.4.6** (`src/app/*`, `next.config.ts`, `package.json`, `supabase/migrations/20261201000000_init_boxik.sql`) con almacenamiento demo en `localStorage` y un único commit inicial (`5166e31`).

Dicho prototipo:
- Utiliza Next.js en lugar del stack definitivo requerido (**Vite + React + TypeScript estricto + React Router + TanStack Query + shadcn/ui + Vite PWA**).
- Almacena datos operativos ficticios en `localStorage` y carece de aislamiento multi-organization, RBAC granular, panel SUPERADMIN, finanzas append-only y suites pgTAP/Vitest/Playwright.
- Mezcla una migración preliminar incompatible con el modelo multi-tenant definitivo.

## Decisión propuesta

Al aprobarse la Fase 0 e iniciar la **Fase 1**:
1. **Conservar intactos** `/Users/gaspar/boxik/brand/`, `/Users/gaspar/boxik/PRAGMA_Propuesta_Gestion_Lavadero.pdf` y `/Users/gaspar/boxik/docs/`.
2. **Mover o eliminar limpiamente** el prototipo Next.js previo (la opción recomendada es archivarlo temporalmente o reemplazar `src/`, `next.config.ts`, `package.json` y la migración preliminar `20261201000000_init_boxik.sql` — documentado aquí como cambio destructivo de reemplazo de prototipo — para construir desde cero una base limpia en **Vite + React + TypeScript estricto** sin arrastrar deuda técnica ni dependencias de Next.js).

## Alternativas evaluadas

1. **Conservar Next.js e intentar adaptarlo:** incumple explícitamente la sección 3 (Vite, React Router, Vite PWA / Workbox) y la sección 12 (construir por fases verificadas desde base limpia).
2. **Dejar ambos stacks conviviendo en el mismo `package.json`:** genera confusión, conflictos de dependencias y deuda técnica prohibida por la regla 12.
3. **Reemplazar el prototipo previo por base limpia Vite al iniciar Fase 1 (propuesta):** cumple el stack, evita deuda técnica y reutiliza únicamente los activos de marca (`/brand`) como referencia visual y tokens CSS.

## Consecuencias

- **Positivas:** proyecto limpio en Vite sin restos de Next.js; cumplimiento estricto de versiones, PWA y reglas de seguridad desde la primera línea.
- **Negativas / riesgos:** requiere ejecutar el reemplazo de archivos del prototipo en la Fase 1 (por eso se solicita confirmación explícita en **D-01** y se documenta su impacto según la regla 13).
