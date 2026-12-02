# ADR-0001: Stack frontend con Vite + React SPA y TypeScript estricto

- **Estado:** Aceptado
- **Fecha:** 2026-12-02

## Contexto

El repositorio contiene un prototipo inicial construido con Next.js 16, React 19 y almacenamiento demo en `localStorage`, mientras que la especificación definitiva del producto SaaS comercial requiere explícitamente: React, Vite, TypeScript en modo estricto, Tailwind CSS, shadcn/ui, React Router, TanStack Query, React Hook Form, Zod, Recharts, Vitest, React Testing Library, Playwright y Vite PWA / Workbox, comunicándose directamente con Supabase local y PostgreSQL con RLS.

## Decisión

Adoptar **Vite + React + TypeScript (`strict: true`)** como aplicación SPA pura con dos puntos de entrada (`index.html` para workspaces y `platform.html` para SUPERADMIN), desplegable como assets estáticos y empaquetada como PWA con `vite-plugin-pwa`.

## Alternativas evaluadas

1. **Mantener Next.js (App Router):** ofrece SSR y Server Actions, pero contradice explícitamente el stack solicitado (Vite, React Router, Vite PWA / Workbox) y agrega un servidor Node en producción innecesario cuando la lógica vive en PostgreSQL/Supabase.
2. **Vite + React SPA (elegida):** cumple exactamente el stack exigido, simplifica la integración con `vite-plugin-pwa`, produce bundles estáticos auditables con CSP estricta y fuerza a que toda seguridad viva en la base de datos.

## Consecuencias

- **Positivas:** alineación total con el stack requerido; tiempos de build y test rápidos; arquitectura sin servidor intermedio que mantener; clara separación entre UI y autoridad de datos (PostgreSQL).
- **Negativas / riesgos:** no hay cookies `httpOnly` nativas sin un BFF (tratado en [ADR-0009](0009-session-token-storage.md)); requiere manejar el prototipo Next.js existente antes de Fase 1 ([ADR-0013](0013-prototype-handling.md)).
