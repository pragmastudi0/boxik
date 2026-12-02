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

### Estado del entorno detectado en Fase 0 {#estado-del-entorno-detectado}

Durante el relevamiento inicial del equipo se observó:
1. Node.js `v22.21.1`, npm `11.9.0`, Docker `29.8.1` y `supabase` CLI están instalados.
2. En el entorno de ejecución automatizado (sandbox) el acceso al socket `/var/run/docker.sock` y a `/Users/gaspar/.supabase` devolvió restricción de permisos (`operation not permitted` / `permission denied`). Para ejecutar `supabase start`, `supabase db reset` y `supabase test db` en la Fase 1 será necesario tener Docker corriendo y autorizar los comandos que interactúen con el daemon local de Docker.

## 2. Versiones exactas del proyecto {#versiones}

> Se completará automáticamente al cerrar la Fase 1 con las versiones exactas fijadas en `package.json` y `supabase/config.toml`.

| Componente | Versión exacta |
|---|---|
| React / React DOM | *Pendiente Fase 1* |
| Vite | *Pendiente Fase 1* |
| TypeScript | *Pendiente Fase 1* |
| Tailwind CSS | *Pendiente Fase 1* |
| `@supabase/supabase-js` | *Pendiente Fase 1* |
| PostgreSQL (imagen Supabase) | *Pendiente Fase 1* |

## 3. Puesta en marcha (a partir de Fase 1)

```bash
# 1. Instalar dependencias exactas del lockfile
npm ci

# 2. Iniciar la pila local de Supabase en Docker
supabase start

# 3. Copiar variables locales y completar con la salida de `supabase status`
cp .env.example .env.local

# 4. Aplicar migraciones y seed de desarrollo
supabase db reset

# 5. Generar tipos TypeScript desde la base local
npm run db:types

# 6. Iniciar el servidor de desarrollo Vite
npm run dev
```

### Servicios locales de Supabase

| Servicio | URL por defecto | Uso |
|---|---|---|
| API Gateway (PostgREST / Auth / Storage) | `http://127.0.0.1:54321` | `VITE_SUPABASE_URL` |
| PostgreSQL | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` | Migraciones y pgTAP |
| Supabase Studio | `http://127.0.0.1:54323` | Inspección visual de tablas y políticas |
| Mailpit (Inbucket) | `http://127.0.0.1:54324` | Correos locales de confirmación e invitación |

## 4. Flujo de migraciones y seed

```bash
# Crear una migración nueva
supabase migration new descripcion_del_cambio

# Reconstruir la base desde cero (todas las migraciones + seed.sql)
supabase db reset

# Regenerar tipos TypeScript
npm run db:types

# Correr pruebas de base de datos (pgTAP)
npm run test:db
```

- Nunca editar una migración ya aplicada en una fase cerrada.
- `supabase/seed.sql` contiene únicamente datos de desarrollo y las organizaciones de prueba A y B.

## 5. Usuarios de prueba (seed de desarrollo — Fase 2)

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

## 6. Recuperación ante errores comunes

| Problema | Causa probable | Solución |
|---|---|---|
| `supabase start` falla por puerto ocupado | Otra instancia de Supabase o Postgres local activa | Detener instancias previas (`supabase stop`) o ajustar puertos en `supabase/config.toml` |
| Error de conexión a Docker | Docker Desktop detenido | Iniciar Docker Desktop y verificar `docker info` |
| Tipos TS desincronizados | Se agregó una migración sin regenerar tipos | Ejecutar `supabase db reset && npm run db:types` |
| Service Worker sirve versión vieja en dev | Caché previa de pruebas de preview | En DevTools → Application → Service Workers → Unregister y Clear site data |
| Correos de invitación no llegan | En local los correos no salen a internet | Abrir Mailpit en `http://127.0.0.1:54324` |

## 7. Administración de workspaces en local

Desde el panel SUPERADMIN (`/platform.html`), iniciando sesión con `superadmin@pragma.test.local`, se pueden crear nuevas organizaciones y workspaces, suspender/reactivar espacios y modificar planes/entitlements. Toda acción queda registrada en `audit_logs`.
