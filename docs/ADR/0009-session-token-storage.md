# ADR-0009: Almacenamiento de tokens de sesión en SPA (`supabase-js` vs BFF)

- **Estado:** Aceptado (**D-04 aprobada**)
- **Fecha:** 2026-12-02

## Contexto

Existe una tensión directa entre dos requisitos del proyecto:
- El stack especificado es una **SPA pura en Vite + React** que consume **Supabase** directamente.
- La regla 15 establece: *"No almacenar información sensible en localStorage."*

Por defecto, `@supabase/supabase-js` en una SPA almacena la sesión de Supabase Auth (`access_token` JWT y `refresh_token`) en `localStorage` para mantener la sesión tras recargar la página y en modo PWA standalone. En una arquitectura puramente estática sin servidor propio no es posible fijar cookies `httpOnly` para PostgREST/Supabase directamente desde el navegador.

## Decisión propuesta

1. **Prohibir estrictamente** almacenar cualquier dato de negocio (clientes, vehículos, turnos, caja, permisos o caché de TanStack Query) en `localStorage`, `sessionStorage` o IndexedDB.
2. **Mantener el almacenamiento de sesión de `@supabase/supabase-js`** (como única excepción explícita y documentada, sujeta a aprobación en **D-04**) acompañado de mitigaciones estrictas contra XSS y robo de sesión:
   - CSP estricta sin `unsafe-inline` en scripts ni scripts de terceros.
   - Prohibición de `dangerouslySetInnerHTML` en reglas de ESLint/revisión.
   - JWT de vida corta (15 minutos) y rotación de refresh token con detección de reutilización.
   - Limpieza total de sesión y cachés al cerrar sesión + función "Cerrar sesión en todos los dispositivos".

## Alternativas evaluadas

1. **`localStorage` con mitigaciones (propuesta):** mantiene la arquitectura SPA pura con Vite + Supabase directo, sin infraestructura de servidor adicional.
2. **Proxy BFF (Backend-for-Frontend) con cookies `httpOnly`:** elimina los tokens de `localStorage`, pero introduce un backend intermedio (Node/Edge Proxy) fuera del stack Vite + Supabase directo y añade latencia y costo operativo.
3. **Solo memoria (`persistSession: false`):** cumple literalmente la regla, pero destruye la experiencia en PWA (pide login cada vez que se recarga o reabre la app en el celular).

## Consecuencias

- **Positivas:** mantiene arquitectura limpia SPA + Supabase, experiencia PWA fluida y cero datos de negocio en disco.
- **Negativas / riesgos (riesgo residual documentado):** en una SPA sin cookies `httpOnly`, si llegara a existir una vulnerabilidad XSS exitosa, el script atacante podría leer tokens de sesión vigentes en `localStorage` hasta su expiración/rotación. Este riesgo residual queda explícitamente aceptado bajo las mitigaciones obligatorias anteriores y la ausencia de información de negocio en almacenamiento persistente; ante una necesidad futura de eliminar incluso este riesgo residual, el camino documentado es agregar un BFF con cookies `httpOnly`.
