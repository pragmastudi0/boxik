# Variables de entorno — Boxik

## 1. Reglas estrictas

1. **Nunca commitear archivos con valores reales** (`.env.local`, `.env.test.local`, `.env.production`). Solo `.env.example` (con valores vacíos o placeholders de local) se versiona en Git.
2. **Solo las variables con prefijo `VITE_` llegan al navegador.** Toda variable `VITE_*` debe considerarse pública.
3. **Prohibido exponer `SUPABASE_SERVICE_ROLE_KEY` o `SUPABASE_SECRET_KEY` en el frontend** o con prefijo `VITE_`. Un script de verificación en el build (`scripts/check-env.mjs`) aborta la compilación si detecta una clave privilegiada en variables públicas.
4. La aplicación valida sus variables al arrancar mediante Zod (`src/shared/lib/env.ts`) y falla con un mensaje claro si falta alguna obligatoria.

## 2. Catálogo de variables

### Frontend (`.env.local`)

| Variable | Obligatoria | Pública (`VITE_`) | Ejemplo local | Descripción |
|---|---|---|---|---|
| `VITE_SUPABASE_URL` | Sí | Sí | `http://127.0.0.1:54421` | URL del API Gateway de Supabase |
| `VITE_SUPABASE_ANON_KEY` | Sí | Sí | *(salida de `supabase status`)* | Clave pública (anon/publishable) usada por el cliente del navegador |
| `VITE_APP_NAME` | No | Sí | `Boxik` | Nombre visible de la aplicación |
| `VITE_APP_ENV` | Sí | Sí | `local` | Entorno (`local`, `staging`, `production`) |
| `VITE_DEFAULT_COUNTRY_CODE` | No | Sí | `AR` | País por defecto para normalización telefónica y patentes |
| `VITE_DEFAULT_TIMEZONE` | No | Sí | `America/Argentina/Buenos_Aires` | Zona horaria por defecto al crear workspaces |

### Pruebas de integración locales

No usan un archivo propio: `tests/integration/helpers/supabase.ts` toma la URL y la clave pública de `.env.local`, y el resto (incluida la clave `service_role` local) de `supabase status`. `SUPABASE_SERVICE_ROLE_KEY` en el entorno tiene prioridad, si está definida. La clave privilegiada nunca se importa desde `src/`.

### Edge Functions (runtime Deno en `supabase/functions/`)

| Variable | Inyectada por | Uso |
|---|---|---|
| `SUPABASE_URL` | Runtime de Supabase | Comunicación interna |
| `SUPABASE_ANON_KEY` | Runtime de Supabase | Validación del JWT del llamador |
| `SUPABASE_SERVICE_ROLE_KEY` | Runtime de Supabase | Operaciones administrativas de Auth (ej. envío de invitaciones) tras validar permisos del usuario |

## 3. Verificación antes de cualquier commit

- Confirmar que `.gitignore` incluye `.env`, `.env.local`, `.env.*.local`, `.env.production`.
- Ejecutar búsqueda de secretos (`git grep` / escaneo de patrones `eyJ`, `service_role`, `sb_secret_`) antes de cada push.
