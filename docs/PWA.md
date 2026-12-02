# Estrategia PWA — Boxik

Boxik se diseña e implementa como **Progressive Web App (PWA)** desde la Fase 1, utilizando **Vite PWA (`vite-plugin-pwa`) + Workbox**.

> Ver [ADR-0007](ADR/0007-pwa-offline-scope.md) para el fundamento del alcance offline.

## 1. Principios de seguridad y caché

1. **Shell offline, datos nunca en caché persistente sensible.** Solo se precachean los activos estáticos de la aplicación (HTML, JS, CSS, fuentes autoalojadas, íconos y SVG propios).
2. **Prohibido cachear datos de negocio o sesión en Workbox:** toda petición a `/rest/v1/*`, `/auth/v1/*`, `/storage/v1/*` y `/functions/v1/*` usa estrategia **`NetworkOnly`**.
3. **Sin escritura offline en v1:** si se pierde la conectividad, el indicador de red informa el estado y se deshabilitan las acciones de mutación para evitar conflictos, cobros duplicados o datos desactualizados.
4. **Limpieza al cerrar sesión:** `logout()` limpia la caché en memoria de TanStack Query y cualquier caché temporal del navegador que pudiera contener recursos autenticados (como URLs firmadas de Storage).

## 2. Manifest (`manifest.webmanifest`)

Configurado desde `vite-plugin-pwa` siguiendo [`brand/identity/brand-guidelines.md`](../brand/identity/brand-guidelines.md) (§3.18):

| Propiedad | Valor |
|---|---|
| `name` | `Boxik` |
| `short_name` | `Boxik` |
| `description` | `Tu lavadero, box por box. Gestión integral para lavaderos de vehículos.` |
| `start_url` | `/` |
| `scope` | `/` |
| `display` | `standalone` |
| `theme_color` | `#101418` (Asfalto) |
| `background_color` | `#101418` (Asfalto) |
| `orientation` | `any` (escritorio, tablet y móvil) |
| `icons` | `192x192` (`any`), `512x512` (`any`), `512x512` (`maskable`), más `apple-touch-icon` `180x180` |

> Nota sobre el nombre: en el documento de requerimientos aparece "LAVORA" en la sección 8; en la documentación de marca (`/brand`) y el resto del proyecto el producto es **Boxik**. Queda registrado como decisión pendiente **D-02** en [PHASE_0_REPORT.md](phases/PHASE_0_REPORT.md).

### Panel SUPERADMIN

La entrada `platform.html` (panel SUPERADMIN) **no** se registra como PWA instalable para clientes finales; el Service Worker atiende únicamente la aplicación operativa (`index.html`).

## 3. Estrategia de Service Worker (Workbox)

- **Modo:** `registerType: 'prompt'` (actualización controlada por el usuario, nunca recarga inesperada en medio de un cobro o turno).
- **Precache:** `globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}']` excluyendo `platform.html` y sourcemaps.
- **Runtime caching:**
  - Endpoints de Supabase (`/rest/v1/`, `/auth/v1/`, `/storage/v1/`, `/functions/v1/`): **`NetworkOnly`**.
  - Imágenes estáticas públicas de marca (`/icons/`, `/logo/`): `CacheFirst` con expiración acotada.
  - Navegación SPA: `navigateFallback: '/index.html'` con `navigateFallbackDenylist: [/^\/platform/, /^\/rest/, /^\/auth/, /^\/storage/, /^\/functions/]`.

## 4. Ciclo de actualización controlada

```mermaid
flowchart LR
  SW["Nueva versión detectada<br/>(waiting)"] --> BANNER["Aviso no intrusivo en pantalla:<br/>'Hay una versión nueva de Boxik'"]
  BANNER -- "Usuario hace clic en 'Actualizar'" --> SKIP["skipWaiting() + clients.claim()"]
  SKIP --> RELOAD["Recarga limpia de la app"]
  BANNER -- "Usuario pospone" --> WAIT["Sigue operando sin interrupciones"]
```

## 5. Conectividad y experiencia offline

- **Hook `useOnlineStatus()`:** escucha eventos `online` y `offline` + estado de red de TanStack Query.
- **Indicador de conectividad:** franja superior discreta cuando no hay conexión ("Sin conexión. Podés consultar lo que ya está en pantalla, pero no guardar cambios hasta reconectar.").
- **Qué puede verse sin conexión:** la shell de navegación y lo que permanezca en memoria de la sesión actual (nunca persistido en disco). Al recargar sin red se muestra una pantalla offline clara con botón "Reintentar".
- **Acciones bloqueadas offline:** botones de alta, edición, transición de estado, cobro, cierre de caja e invitación quedan deshabilitados con mensaje claro.

## 6. Compatibilidad de instalación

| Plataforma | Soporte esperado |
|---|---|
| Android (Chrome / Edge) | Instalación nativa vía `beforeinstallprompt` + ícono maskable + splash screen automático |
| Escritorio (Chrome / Edge) | Instalación en ventana standalone desde barra de direcciones o botón interno "Instalar app" |
| iOS / iPadOS (Safari) | Instalación manual ("Agregar a pantalla de inicio"); meta tags `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style`, `apple-touch-icon` `180x180` |

## 7. Pruebas de PWA

- **Build:** verificar generación de `manifest.webmanifest`, `sw.js` y workbox precache manifest sin rutas de API.
- **Playwright (Fase 1 y Fase 8):**
  - Manifest accesible y válido (`display: standalone`, íconos cargan con HTTP 200).
  - Service Worker registrado y activo.
  - Simulación de modo offline (`context.setOffline(true)`): aparece el indicador de conectividad, se bloquean formularios de escritura y no existen entradas de `/rest/v1/` ni `/auth/v1/` en Cache Storage.
- **Lighthouse (Fase 8):** auditoría PWA y accesibilidad documentada en el informe de fase.
