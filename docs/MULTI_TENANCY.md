# Multi-tenancy — Boxik

Este es el requisito arquitectónico más importante del producto.

## 1. Jerarquía

```mermaid
flowchart TD
  P["Plataforma Boxik (PRAGMA)"] --> O1["Organización A<br/>(cliente comercial, plan)"]
  P --> O2["Organización B"]
  O1 --> W1["Workspace A1<br/>(lavadero, unidad de aislamiento)"]
  O1 --> W2["Workspace A2"]
  O2 --> W3["Workspace B1"]
  W1 -.-> L1["Sucursal (futuro)"]
  U["Usuario (auth.users)"] -- "miembro con rol X" --> W1
  U -- "miembro con rol Y" --> W3
```

| Nivel | Qué es | Qué define |
|---|---|---|
| Plataforma | La instalación única de Boxik | Planes, features, SUPERADMIN |
| Organización | Empresa cliente de PRAGMA | Suscripción y plan, límites agregados (ej. cantidad de workspaces) |
| Workspace | Lavadero operativo | **Frontera de aislamiento de datos**, miembros, roles, configuración, datos de negocio |
| Sucursal (futuro) | Ubicación física | Boxes, cajas, horarios propios |

**Decisión:** la frontera de aislamiento es el **workspace**, no la organización. Dos workspaces de una misma organización no comparten clientes, caja ni empleados por defecto. Compartir datos entre workspaces de una organización (por ejemplo, base de clientes única) sería una funcionalidad futura explícita, no un efecto secundario.

## 2. Estrategia: esquema compartido + RLS

Se evaluaron tres alternativas:

| Alternativa | Aislamiento | Costo operativo | Escala a cientos de clientes | Elegida |
|---|---|---|---|---|
| Base de datos por cliente | Máximo | Muy alto (migraciones × N, conexiones, backups) | Mal | No |
| Esquema PostgreSQL por cliente | Alto | Alto (migraciones × N, PostgREST con N esquemas) | Regular | No |
| **Esquema compartido con `workspace_id` + RLS** | Alto si se aplica con disciplina | Bajo (una migración, un backup) | Bien | **Sí** |

La disciplina que hace segura la alternativa elegida está en la sección 3. Ver [ADR-0002](ADR/0002-shared-schema-multitenancy.md).

## 3. Mecanismos de aislamiento (defensa en profundidad)

| # | Mecanismo | Qué evita |
|---|---|---|
| 1 | **Toda tabla de negocio tiene `workspace_id uuid not null`** | Filas huérfanas o sin dueño |
| 2 | **RLS habilitado y forzado** en todas las tablas del esquema `public` | Lecturas/escrituras sin política |
| 3 | **Políticas basadas en membresía activa y permiso**, resueltas en cada consulta (`boxik_private.workspaces_with_permission(...)`) | Acceso de usuarios revocados o de otros tenants |
| 4 | **Estado del workspace** dentro de la misma verificación (suspendido = sin acceso) | Uso de espacios suspendidos |
| 5 | **FK compuestas** `(workspace_id, x_id) → x(workspace_id, id)` | Vincular un vehículo de A con un cliente de B aun conociendo el UUID |
| 6 | **`workspace_id` inmutable** (trigger + privilegio de columna revocado) | Mover datos a otro tenant con un `UPDATE` |
| 7 | **`WITH CHECK` en INSERT/UPDATE** con la misma condición que `USING` | Insertar filas en un workspace ajeno |
| 8 | **Sin privilegios para `anon`** en tablas de negocio | Acceso sin sesión |
| 9 | **RPC `SECURITY DEFINER` con `search_path = ''` y verificación explícita** de permiso y de pertenencia de cada id recibido | Que una RPC se convierta en un bypass de RLS |
| 10 | **Storage por carpeta** `workspace_id/...` con políticas | Leer logos o archivos de otro tenant |
| 11 | **Claves de caché por workspace y cancelación de respuestas tardías** en la SPA (`workspaceQueryKey`, limpieza total del `QueryClient` y cancelación de requests en vuelo al cambiar de espacio o cerrar sesión) | Mostrar datos o respuestas tardías de un espacio anterior |
| 12 | **Pruebas de aislamiento** SQL (pgTAP) y cliente (supabase-js) con dos organizaciones | Regresiones silenciosas |

## 4. Por qué no se usan claims de workspace en el JWT

Guardar `workspace_id` y rol en el JWT evita una consulta, pero:

- Un JWT vale hasta su vencimiento (15 minutos en Boxik). Revocar a un miembro no le cortaría el acceso hasta entonces.
- Un usuario con varios workspaces necesitaría un token por espacio o un claim con todos sus roles, que crece y se desactualiza.

Por eso la membresía se consulta en la base en cada operación, con índices y funciones `STABLE` cacheadas por sentencia (ver [ADR-0003](ADR/0003-db-resolved-authorization.md)). El JWT solo aporta la identidad (`auth.uid()`) y el nivel de autenticación (`aal`) para MFA.

## 5. Estado del workspace

| Estado | Miembros | SUPERADMIN |
|---|---|---|
| `active` | Acceso según rol | Gestión de plataforma |
| `suspended` | **Sin acceso operativo ni escrituras**; la app muestra una pantalla informativa. El **Owner** conserva únicamente acceso a una RPC/flujo seguro de **exportación propia de sus datos** sin reactivar operación ni depender de SUPERADMIN (**D-06 aprobada**) | Puede reactivar |
| `archived` | Sin acceso | Puede exportar o restaurar (futuro) |

Suspender no borra datos. La exportación propia del Owner en workspaces suspendidos se registra en `audit_logs` y exige membresía `active` con rol `Owner`.

## 6. Entitlements (planes y módulos)

- `features`: catálogo de módulos y límites (`crm`, `whatsapp`, `finance`, `max_members`, `max_boxes`, …).
- `plans` + `plan_features`: qué incluye cada plan.
- `organization_subscriptions`: plan vigente de cada organización (sin facturación automática).
- `workspace_feature_overrides`: excepciones puntuales que define SUPERADMIN.
- Resolución: `override del workspace` → `plan de la organización` → deshabilitado.
- **Aplicación del lado servidor:** cada permiso pertenece a un módulo (`permissions.module_code`). La función de autorización solo devuelve el workspace si el módulo está habilitado. Deshabilitar `crm` corta el acceso a las tablas de CRM aunque el rol tenga el permiso.
- **Límites** (`max_members`, `max_boxes`): se validan con triggers en `workspace_members` y `boxes`. Los planes se crean y asignan desde la consola SUPERADMIN.

## 7. Usuarios en varios workspaces

- Un usuario tiene **una membresía por workspace** (`unique (workspace_id, user_id)`), cada una con su rol.
- Los permisos **nunca se combinan entre workspaces**: la función de autorización siempre recibe el workspace concreto de la fila.
- El selector `/espacios` lista solo membresías activas en workspaces activos.

## 8. Sucursales (preparación)

Implementado (D-05): la tabla `locations` tiene **una sucursal por defecto** por workspace, y `boxes` y `cash_registers` la referencian. Así, habilitar sucursales en el futuro no requiere migrar datos operativos; los turnos heredan la sucursal a través del box. La interfaz no mostrará sucursales hasta que la funcionalidad exista.

## 9. Pruebas de aislamiento obligatorias

Datos de prueba: dos organizaciones independientes (**A: Lavadero Del Parque**, **B: AutoSpa Norte**), cada una con un workspace y un usuario por rol, más un usuario con membresía en ambos con roles distintos, un usuario revocado y un SUPERADMIN.

Para cada tabla de negocio se prueba, como usuario de A sobre datos de B:

| Operación | Resultado esperado |
|---|---|
| `SELECT` por id conocido | 0 filas |
| `SELECT` sin filtro | Solo filas de A |
| `INSERT` con `workspace_id` de B | Rechazado por RLS |
| `INSERT` en A referenciando un id de B (FK) | Rechazado por FK compuesta |
| `UPDATE` de una fila de B | 0 filas afectadas |
| `UPDATE` de `workspace_id` de A → B | Rechazado (privilegio/trigger) |
| `DELETE` de una fila de B | 0 filas afectadas |
| RPC con ids de B | Error de permiso |
| Storage: leer/escribir en carpeta de B | Rechazado |

Además: usuario revocado = 0 filas en todo; workspace suspendido = 0 filas para sus miembros; usuario multi-workspace con rol Operator en B no obtiene permisos de Owner de A en B.

Ver [TESTING.md](TESTING.md) y [RLS_POLICIES.md](RLS_POLICIES.md).
