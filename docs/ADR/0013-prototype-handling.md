# ADR-0013: Manejo del prototipo Next.js previo al iniciar la Fase 1

- **Estado:** Aceptado (**D-01 aprobada**)
- **Fecha:** 2026-12-02

## Contexto

Antes de establecer la especificación definitiva de Boxik SaaS multi-workspace (Fase 0), se creó en `/Users/gaspar/boxik` un prototipo inicial en **Next.js 16.4.6** (`src/app/*`, `next.config.ts`, `package.json`, `supabase/migrations/20261201000000_init_boxik.sql`) con almacenamiento demo en `localStorage` y un único commit inicial (`5166e31`).

Dicho prototipo:
- Utiliza Next.js en lugar del stack definitivo requerido (**Vite + React + TypeScript estricto + React Router + TanStack Query + shadcn/ui + Vite PWA**).
- Almacena datos operativos ficticios en `localStorage` y carece de aislamiento multi-organization, RBAC granular, panel SUPERADMIN, finanzas append-only y suites pgTAP/Vitest/Playwright.
- Mezcla una migración preliminar incompatible con el modelo multi-tenant definitivo.

## Decisión aplicada

1. Se resguardó íntegramente el prototipo Next.js previo en Git mediante el commit `4d4fad1` y la etiqueta `archive/nextjs-prototype` para recuperación garantizada.
2. Se conservan intactos `/Users/gaspar/boxik/brand/`, `/Users/gaspar/boxik/PRAGMA_Propuesta_Gestion_Lavadero.pdf` y `/Users/gaspar/boxik/docs/`.
3. Se reemplazan en la raíz los archivos del prototipo Next.js (`src/`, `next.config.ts`, `package.json`, `supabase/migrations/20261201000000_init_boxik.sql`) por una base limpia en **Vite + React + TypeScript estricto**, evitando arrastrar deuda técnica o mezclar migraciones preliminares en la cadena productiva.

## Alternativas evaluadas

1. **Conservar Next.js e intentar adaptarlo:** incumple explícitamente la sección 3 (Vite, React Router, Vite PWA / Workbox) y la sección 12 (construir por fases verificadas desde base limpia).
2. **Dejar ambos stacks conviviendo en el mismo `package.json`:** genera confusión, conflictos de dependencias y deuda técnica prohibida por la regla 12.
3. **Reemplazar el prototipo previo por base limpia Vite al iniciar Fase 1 (propuesta):** cumple el stack, evita deuda técnica y reutiliza únicamente los activos de marca (`/brand`) como referencia visual y tokens CSS.

## Consecuencias

- **Positivas:** proyecto limpio en Vite sin restos de Next.js; cumplimiento estricto de versiones, PWA y reglas de seguridad desde la primera línea.
- **Negativas / riesgos:** requiere ejecutar el reemplazo de archivos del prototipo en la Fase 1 (por eso se solicita confirmación explícita en **D-01** y se documenta su impacto según la regla 13).
