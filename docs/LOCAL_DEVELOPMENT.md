# Desarrollo local — Boxik

Guía para levantar y operar Boxik completamente en local (Fases 1 a 9). **Nunca** se conecta a bases de datos ni proyectos remotos durante el desarrollo.

## 1. Requisitos previos

| Herramienta | Versión mínima recomendada | Propósito |
|---|---|---|
| Node.js | 22 LTS (detectado: `v22.21.1`) | Runtime JS y tooling |
| npm | 10+ (detectado: `11.9.0`) | Gestor de paquetes y lockfile |
| Docker Desktop / OrbStack | 24+ (detectado: `29.8.1`) | Contenedores de Supabase local |
| Supabase CLI | 2.x estable | PostgreSQL, Auth, Storage, Studio, Mailpit y pgTAP locales |
| Git | 2.40+ | Control de versiones local |

### Estado del entorno local {#estado-del-entorno-detectado}

El desarrollo corre 100% en local sobre macOS con Docker Desktop (`29.8.1`), Node.js `v22.21.1`, npm `11.9.0` y Supabase CLI `2.113.0`. En entornos con sandbox restringido, los comandos que acceden al daemon Docker (`/var/run/docker.sock`), `~/.supabase`, compiladores/runners de Vite/Vitest o servidores HTTP locales (`vite preview` / Playwright) requieren permisos elevados fuera del sandbox.

## 2. Versiones exactas del proyecto {#versiones}

Versiones exactas fijadas con `--save-exact` en `package.json`, `package-lock.json` y `supabase/config.toml`:

| Componente | Versión exacta |
|---|---|
| React / React DOM | `19.3.1` |
| Vite / `@vitejs/plugin-react` | `8.4.1` / `6.3.1` |
| TypeScript | `6.0.3` (`strict: true`) |
| Tailwind CSS / `@tailwindcss/vite` | `4.3.5` |
| `@supabase/supabase-js` | `2.120.0` |
| `@tanstack/react-query` | `5.108.4` |
| `react-router` | `7.18.7` |
| `react-hook-form` / `@hookform/resolvers` | `7.92.0` / `7.0.10` |
| `zod` | `4.6.7` |
| `recharts` | `3.11.3` |
| `date-fns` / `@date-fns/tz` | `4.4.0` / `1.5.0` |
| `libphonenumber-js` | `1.13.17` |
| `sonner` | `2.0.8` |
| `vite-plugin-pwa` / `workbox-window` | `2.0.0` / `7.4.1` |
| Vitest / `@testing-library/react` | `5.1.2` / `16.3.3` |
| `@playwright/test` | `1.65.2` |
| ESLint / Prettier | `10.16.0` / `3.10.1` |
| PostgreSQL (imagen Supabase local) | `17` (`supabase` CLI `2.113.0`) |

## 3. Puesta en marcha (a partir de Fase 1)

```bash
# 1. Instalar dependencias exactas del lockfile
npm ci

# 2. Iniciar la pila local de Supabase en Docker
supabase start

# 3. Copiar variables locales y completar con la salida de `supabase status`
cp .env.example .env.local

# 4. Solo la primera vez, o para empezar de cero: BORRA la base local
#    y aplica migraciones + seed
supabase db reset

# 5. Generar tipos TypeScript desde la base local
npm run db:types

# 6. Iniciar el servidor de desarrollo Vite
npm run dev
```

### Servicios locales de Supabase

Para evitar colisiones de puertos con otros stacks locales de Docker/Supabase en la máquina (p. ej. rangos `5432x` y `5452x`), `supabase/config.toml` asigna a Boxik el rango dedicado `54420–54429`:

| Servicio | URL / Puerto en Boxik | Uso |
|---|---|---|
| API Gateway (PostgREST / Auth / Storage) | `http://127.0.0.1:54421` | `VITE_SUPABASE_URL` |
| PostgreSQL | `postgresql://postgres:postgres@127.0.0.1:54422/postgres` | Migraciones y pgTAP (shadow: `54420`, pooler: `54429`) |
| Supabase Studio | `http://127.0.0.1:54423` | Inspección visual de tablas y políticas |
| Mailpit (Inbucket) | `http://127.0.0.1:54424` | Correos locales de confirmación e invitación |
| Analytics / Edge Inspector | `54427` / `8084` | Telemetría local e inspector Edge |

## 4. Flujo de migraciones y seed

```bash
# Crear una migración nueva
supabase migration new descripcion_del_cambio

# Aplicar solo las migraciones pendientes, conservando los datos
supabase migration up --local

# Reconstruir desde cero: BORRA todos los datos locales
supabase db reset

# Regenerar tipos TypeScript
npm run db:types

# Correr pruebas de base de datos (pgTAP)
npm run test:db
```

- Nunca editar una migración ya aplicada en una fase cerrada.
- `supabase/seed.sql` contiene únicamente datos de desarrollo y las organizaciones de prueba A y B.

### Stack descartable {#stack-descartable}

Para correr integración, E2E o `db reset` sin tocar tu base de trabajo:

1. Copiá el repo a otra carpeta, sin `node_modules`, y corré `npm ci`.
2. En `supabase/config.toml` de la copia cambiá `project_id` y **todos** los puertos (por ejemplo, `5442x` → `5542x` e inspector `8084` → `8094`).
3. `supabase start`, y completá el `.env.local` de la copia con los valores de `supabase status`.
4. Corré `supabase db reset`, `npm run build` y las suites **desde la copia**. Las E2E usan el puerto 4173: no dejes abierto otro `npm run preview`.
5. Al terminar, desde la copia: `supabase stop --no-backup`.

## 5. Usuarios de prueba

Todos los usuarios de prueba usan correos `*.test.local` capturados por Mailpit y credenciales documentadas solo para entorno local en `supabase/seed.sql`:

| Correo | Organización / Workspace | Rol |
|---|---|---|
| `superadmin@pragma.test.local` | Plataforma PRAGMA | SUPERADMIN |
| `owner.a@test.local` | Lavadero Del Parque (A) | Workspace Owner |
| `admin.a@test.local` | Lavadero Del Parque (A) | Workspace Admin |
| `recep.a@test.local` | Lavadero Del Parque (A) | Receptionist |
| `oper.a@test.local` | Lavadero Del Parque (A) | Operator |
| `fin.a@test.local` | Lavadero Del Parque (A) | Finance |
| `owner.b@test.local` | AutoSpa Norte (B) | Workspace Owner |
| `oper.b@test.local` | AutoSpa Norte (B) | Operator |
| `multi@test.local` | A (Owner) y B (Operator) | Multi-workspace |
| `revoked@test.local` | A (revocado) | Sin acceso |
| `nomember@test.local` | Ninguno | Sin membresía |
| `owner.suspended@test.local` | Lavadero Suspendido (C) | Workspace Owner (export D-06) |
| `oper.suspended@test.local` | Lavadero Suspendido (C) | Operator (bloqueado) |

Contraseña local uniforme de los fixtures en `supabase/seed.sql`: `BoxikLocal#2026` (exclusiva para desarrollo y pruebas locales en `*.test.local`).

### Inicialización manual de SUPERADMIN local y suite de integración

```bash
# Crear/reactivar un SUPERADMIN local sin hardcodear contraseñas
SUPABASE_URL=http://127.0.0.1:54421 \
SUPABASE_SERVICE_ROLE_KEY=<service_role de supabase status> \
SUPERADMIN_EMAIL=admin@pragma.local \
SUPERADMIN_PASSWORD=<tu-clave-segura-min-10> \
npm run bootstrap:superadmin

# Ejecutar suite de integración real multi-workspace contra Supabase + Mailpit
npm run test:integration
```

## 6. Recuperación ante errores comunes

| Problema | Causa probable | Solución |
|---|---|---|
| `supabase start` falla por puerto ocupado | Otra instancia de Supabase o Postgres local activa | Detener instancias previas (`supabase stop`) o ajustar puertos en `supabase/config.toml` |
| Error de conexión a Docker | Docker Desktop detenido | Iniciar Docker Desktop y verificar `docker info` |
| Tipos TS desincronizados | Se agregó una migración sin regenerar tipos | Ejecutar `supabase migration up --local && npm run db:types` |
| Service Worker sirve versión vieja en dev | Caché previa de pruebas de preview | En DevTools → Application → Service Workers → Unregister y Clear site data |
| Correos de invitación no llegan | En local los correos no salen a internet | Abrir Mailpit en `http://127.0.0.1:54424` |

## 7. Administración de workspaces en local

Desde el panel SUPERADMIN (`/platform.html`), iniciando sesión con `superadmin@pragma.test.local`, se pueden crear nuevas organizaciones y workspaces, suspender/reactivar espacios y crear y asignar planes con módulos y límites. Toda acción queda registrada en `audit_logs`.
