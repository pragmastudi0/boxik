# ADR-0007: Alcance offline de la PWA limitado a la shell estática

- **Estado:** Aceptado
- **Fecha:** 2026-12-02

## Contexto

La PWA debe poder instalarse en Android, iOS y escritorio, ofrecer experiencia standalone, mostrar estado de conectividad y controlar sus actualizaciones, sin guardar indiscriminadamente información de clientes, datos financieros ni sesiones sensibles en caché persistente, y sin implementar escritura offline sin sincronización segura.

## Decisión

Limitar la caché del Service Worker (`vite-plugin-pwa` + Workbox) exclusivamente a la **shell estática de la aplicación** (`JS`, `CSS`, `HTML`, fuentes autoalojadas, íconos y SVG). Configurar **todas las rutas de API de Supabase (`/rest/v1/*`, `/auth/v1/*`, `/storage/v1/*`, `/functions/v1/*`) con estrategia `NetworkOnly`**. Usar `registerType: 'prompt'` y bloquear mutaciones en la UI cuando `navigator.onLine` sea falso.

## Alternativas evaluadas

1. **Cachear respuestas GET en Workbox (`StaleWhileRevalidate`) o persistir TanStack Query en IndexedDB:** mejora la lectura offline, pero viola la restricción de seguridad al dejar datos personales (Ley 25.326) y financieros en almacenamiento persistente compartido del dispositivo.
2. **Cola de escritura offline con Background Sync:** introduce conflictos de concurrencia graves en un sistema multiusuario (ej. turnos superpuestos en un box o cierres de caja ya realizados).
3. **Shell estática + `NetworkOnly` para datos + bloqueo offline de escritura (elegida):** cumple 100% los requisitos de seguridad y PWA sin riesgo de filtración ni conflictos.

## Consecuencias

- **Positivas:** cero datos sensibles persistidos en Cache Storage o IndexedDB; sin conflictos de sincronización en turnos ni en caja; actualización controlada sin interrumpir cobros en curso.
- **Negativas / riesgos:** sin conexión el usuario no puede navegar a datos no cargados en memoria ni registrar cobros o turnos nuevos hasta recuperar señal.
