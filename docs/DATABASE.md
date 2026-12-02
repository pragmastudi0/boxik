# Modelo de datos — Boxik

> **Estado de implementación:** Las tablas de la sección **2.1 Plataforma e identidad** (`user_profiles`, `platform_admins`, `platform_settings`, `features`, `plans`, `plan_features`, `organizations`, `organization_subscriptions`, `workspaces`, `workspace_settings`, `workspace_feature_overrides`, `permissions`, `roles`, `role_permissions`, `workspace_members`, `workspace_invitations`, `audit_logs`) ya están implementadas y verificadas mediante las migraciones versionadas `20261202000002` a `20261202000006`. Las secciones **2.3 a 2.7** permanecen como diseño hasta sus fases respectivas (Fases 3 a 6).

## 1. Convenciones

| Tema | Convención |
|---|---|
| Nombres | Inglés, `snake_case`, tablas en plural (`customers`), columnas en singular |
| Claves primarias | `id uuid primary key default gen_random_uuid()`; `bigint generated always as identity` solo para logs de alto volumen |
| Tenant | `workspace_id uuid not null` en toda tabla de negocio, más `unique (workspace_id, id)` para habilitar FK compuestas |
| Fechas y horas | `timestamptz` siempre. Conceptos de "día" (reportes, caja) se calculan en la zona horaria del workspace (`workspaces.timezone`) |
| Dinero | `bigint` en unidades menores (centavos) con sufijo `_minor`, moneda en `workspaces.currency_code` ([ADR-0004](ADR/0004-money-minor-units.md)) |
| Estados | `text` con `CHECK (status in (...))`. Se evita `ENUM` de PostgreSQL porque no permite quitar valores sin recrear el tipo |
| Auditoría de columna | `created_at`, `updated_at` (trigger) en tablas editables; `created_by` donde importa quién creó |
| Borrado | Ver sección 5. Nunca `deleted_at` "por las dudas" |
| Texto insensible a mayúsculas | `citext` para emails |
| Búsqueda | `pg_trgm` para nombre de cliente y patente |
| Esquemas | `public` (tablas expuestas vía API, con RLS), `private` (funciones auxiliares, **no expuesto** en PostgREST) |

### Extensiones

`pgcrypto` (hash de tokens), `citext`, `btree_gist` (exclusión de superposiciones), `pg_trgm` (búsqueda), `pgtap` (solo pruebas).

## 2. Catálogo de tablas

### 2.1 Plataforma e identidad (Fase 2)

| Tabla | Propósito | Columnas clave | Constraints e índices |
|---|---|---|---|
| `user_profiles` | Datos de perfil del usuario (1:1 con `auth.users`) | `id` (= `auth.users.id`), `full_name`, `phone_e164`, `avatar_path`, `locale` | PK; FK a `auth.users on delete cascade`; creado por trigger al registrarse |
| `platform_admins` | SUPERADMIN de PRAGMA | `user_id`, `granted_by`, `granted_at`, `revoked_at`, `note` | PK `user_id`; sin políticas de escritura para `authenticated` |
| `platform_settings` | Configuración global de plataforma | `key` (PK, ej. `audit_retention`), `value` (jsonb), `updated_by`, `updated_at` | Solo lectura/escritura SUPERADMIN `aal2` (D-10) |
| `features` | Catálogo de módulos y límites | `code` (PK), `name`, `kind` (`module`/`limit`), `description` | |
| `plans` | Planes comerciales | `id`, `code` (unique), `name`, `is_active` | |
| `plan_features` | Contenido de cada plan | `plan_id`, `feature_code`, `enabled`, `limit_value` | PK compuesta |
| `organizations` | Empresas clientes | `id`, `display_name`, `legal_name`, `tax_id` (CUIT, opcional), `country_code`, `status`, `created_by` | `status in ('active','suspended','archived')` |
| `organization_subscriptions` | Plan vigente (sin cobro) | `id`, `organization_id`, `plan_id`, `status`, `starts_at`, `ends_at` | Índice único parcial: una suscripción vigente por organización |
| `workspaces` | Lavadero operativo | `id`, `organization_id`, `name`, `slug` (unique global), `status`, `timezone` (def. `America/Argentina/Buenos_Aires`), `country_code` (`AR`), `currency_code` (`ARS`), `brand_color`, `logo_path`, `contact_phone_e164`, `contact_email`, `address`, `suspended_at`, `suspended_reason` | `slug` con formato `^[a-z0-9-]{3,48}$` |
| `workspace_feature_overrides` | Excepciones de entitlements | `workspace_id`, `feature_code`, `enabled`, `limit_value`, `set_by` | PK compuesta |
| `permissions` | Catálogo de permisos | `code` (PK, ej. `customers.write`), `module_code` → `features.code`, `description`, `scope` (`workspace`/`assigned`) | |
| `roles` | Roles de sistema y personalizados | `id`, `workspace_id` (null = rol de sistema), `key`, `name`, `description`, `is_system` | `unique (workspace_id, key)`; roles de sistema inmutables |
| `role_permissions` | Permisos de cada rol | `role_id`, `permission_code` | PK compuesta |
| `workspace_members` | Membresía usuario ↔ workspace | `id`, `workspace_id`, `user_id`, `role_id`, `status` (`active`/`suspended`/`revoked`), `invited_by`, `joined_at`, `revoked_at`, `revoked_by` | `unique (workspace_id, user_id)`; índice `(user_id, workspace_id) where status = 'active'`; el rol debe ser de sistema o del mismo workspace |
| `workspace_invitations` | Invitaciones | `id`, `workspace_id`, `email` (citext), `role_id`, `token_hash` (bytea, unique), `status`, `expires_at`, `invited_by`, `accepted_by`, `accepted_at` | Índice único parcial: una invitación pendiente por `(workspace_id, email)` |
| `audit_logs` | Auditoría append-only | `id` (bigint identity), `workspace_id` (null = evento de plataforma), `actor_user_id`, `actor_is_platform_admin`, `action`, `entity_type`, `entity_id`, `before`, `after` (jsonb), `metadata`, `created_at` | Índices `(workspace_id, created_at desc)`, `(entity_type, entity_id)`; sin UPDATE/DELETE para nadie; particionado mensual cuando el volumen lo justifique |

### 2.2 Configuración del workspace (Fases 2–3)

| Tabla | Propósito | Notas |
|---|---|---|
| `workspace_settings` | Preferencias 1:1 | `slot_minutes` (15), `crm_recent_max_days` (30), `crm_recover_max_days` (60), `crm_inactive_max_days` (90) con `CHECK` ascendente, `allow_walk_ins` |
| `locations` | Sucursal (una por defecto) | Ver decisión D-05 |
| `business_hours` | Horario semanal | `weekday` 0–6, `opens_at`, `closes_at`; varias franjas por día; `CHECK (closes_at > opens_at)` |
| `schedule_exceptions` | Feriados y horarios especiales | `date`, `is_closed`, `opens_at`, `closes_at`, `reason` |
| `boxes` | Puestos de trabajo | `location_id`, `name`, `category`, `sort_order`, `is_active`; `unique (workspace_id, name)` |

### 2.3 Clientes, vehículos y servicios (Fase 3)

| Tabla | Propósito | Columnas clave | Constraints e índices |
|---|---|---|---|
| `customers` | Clientes | `full_name`, `phone_e164`, `phone_raw`, `email`, `notes`, `created_by`, `archived_at`, `anonymized_at` | Índice trigram en `full_name`; índice `(workspace_id, phone_e164)` (no único: un teléfono puede ser familiar; la UI avisa duplicados) |
| `vehicles` | Vehículos | `customer_id`, `plate_normalized`, `plate_format`, `brand`, `model`, `color`, `vehicle_type`, `notes`, `archived_at` | FK compuesta a `customers`; único parcial `(workspace_id, plate_normalized) where archived_at is null and plate_normalized is not null`; `CHECK` de formato según `plate_format` |
| `service_categories` | Categorías | `name`, `sort_order` | `unique (workspace_id, name)` |
| `services` | Catálogo | `category_id`, `name`, `description`, `price_minor`, `estimated_minutes`, `complexity_points` (numeric(5,2), def. 1), `is_active`, `archived_at` | `CHECK (price_minor >= 0)`, `CHECK (estimated_minutes between 5 and 1440)` |
| `service_price_history` | Historial de tarifas | `service_id`, `price_minor`, `valid_from`, `changed_by` | Insertada por trigger al cambiar `services.price_minor` |

**Métricas de cliente** (última visita, cantidad de visitas, gasto acumulado) se calculan con la vista `customer_stats` (`security_invoker = true`, respeta RLS) a partir de visitas entregadas y pagos confirmados. Si el volumen lo exige, se materializa con refresco incremental (decisión de la Fase 7, no antes).

### 2.4 Agenda y visitas (Fase 3)

| Tabla | Propósito | Columnas clave | Constraints e índices |
|---|---|---|---|
| `appointments` | Turno/visita: el paso de un vehículo por el lavadero | `customer_id`, `vehicle_id`, `box_id` (nullable), `scheduled_start`, `scheduled_end`, `status`, `source` (`booking`/`walk_in`), `notes`, `cancel_reason`, `version`, `created_by` | FK compuestas; `status in ('reserved','received','in_progress','ready','delivered','cancelled','no_show')`; `CHECK (scheduled_end > scheduled_start)`; **exclusión de superposición** por box (ver abajo); índices `(workspace_id, scheduled_start)`, `(workspace_id, status)` |
| `appointment_services` | Servicios de la visita con precio congelado | `appointment_id`, `service_id`, `service_name_snapshot`, `unit_price_minor`, `quantity`, `discount_minor`, `estimated_minutes_snapshot`, `complexity_points_snapshot` | `CHECK (discount_minor between 0 and unit_price_minor * quantity)` |
| `appointment_status_events` | Historial inmutable de estados y reprogramaciones | `appointment_id`, `event_type` (`status_change`/`rescheduled`/`box_changed`), `from_status`, `to_status`, `payload` (jsonb), `actor_user_id`, `created_at` | Solo inserción (desde RPC) |
| `appointment_transitions` | Tabla de referencia de transiciones válidas | `from_status`, `to_status`, `permission_code` | Datos fijos por migración |

**Superposición:**

```sql
alter table public.appointments
  add constraint appointments_no_box_overlap
  exclude using gist (
    workspace_id with =,
    box_id with =,
    tstzrange(scheduled_start, scheduled_end, '[)') with &&
  )
  where (box_id is not null and status in ('reserved', 'received', 'in_progress'));
```

Un vehículo LISTO ya no ocupa el box (se asume que espera fuera); los estados terminales no ocupan. Ver [ADR-0011](ADR/0011-appointment-overlap-exclusion.md).

**Transiciones permitidas** (ejecutadas solo por la RPC `transition_appointment`):

```mermaid
stateDiagram-v2
  [*] --> reserved: turno agendado
  [*] --> received: llegada sin turno
  reserved --> received
  reserved --> cancelled
  reserved --> no_show
  received --> in_progress
  received --> cancelled
  in_progress --> ready
  in_progress --> received: volver atrás (con motivo)
  ready --> delivered
  ready --> in_progress: retrabajo (con motivo)
  delivered --> [*]
  cancelled --> [*]
  no_show --> [*]
```

### 2.5 Empleados y trabajos (Fase 4)

| Tabla | Propósito | Notas |
|---|---|---|
| `employees` | Personas del equipo | `member_id` (nullable: un lavador puede no tener usuario), `full_name`, `phone_e164`, `position`, `is_active`, `hired_at`; único parcial por `member_id` |
| `appointment_assignments` | Quién recibió, trabajó y entregó | `appointment_id`, `appointment_service_id` (nullable), `employee_id`, `assignment_role` (`receiver`/`worker`/`deliverer`), `assigned_at`, `unassigned_at`, `assigned_by`. Reasignar = cerrar la vigente (`unassigned_at`) e insertar otra. Único parcial: un receptor y un entregador vigentes por visita |

**Productividad:** se mide en **puntos de complejidad** completados (`complexity_points_snapshot × quantity` de los servicios entregados), repartidos en partes iguales entre los trabajadores asignados a ese servicio, y se acompaña con minutos estimados y cantidad de vehículos como métricas secundarias. Así un pulido con sellado no vale lo mismo que un lavado exterior.

### 2.6 Caja y finanzas (Fase 5)

```mermaid
flowchart LR
  subgraph Operativo["Resultado operativo (P&L)"]
    PAY["payments (kind=payment)"]
    REF["payments (kind=refund)"]
    EXP["expenses"]
  end
  subgraph Interno["Movimientos internos (no P&L)"]
    CM["cash_movements<br/>retiro · aporte · ajuste"]
    OF["cash_sessions.opening_float_minor"]
  end
  PAY --> DRAWER["Efectivo esperado en caja"]
  REF --> DRAWER
  EXP --> DRAWER
  CM --> DRAWER
  OF --> DRAWER
```

| Tabla | Propósito | Columnas clave | Reglas |
|---|---|---|---|
| `payment_methods` | Medios de pago | `code`, `name`, `kind` (`cash`/`transfer`/`debit`/`credit`/`qr`/`other`), `affects_cash_drawer`, `is_active` | Se crean los estándar al dar de alta el workspace |
| `cash_registers` | Cajas físicas | `location_id`, `name`, `is_active` | Una por defecto |
| `cash_sessions` | Apertura–cierre | `cash_register_id`, `status`, `opened_by`, `opened_at`, `opening_float_minor`, `closed_by`, `closed_at`, `expected_cash_minor`, `counted_cash_minor`, `difference_minor`, `close_notes` | Único parcial: **una sesión abierta por caja**; cierre por RPC con bloqueo de fila |
| `income_categories` | Ingresos no ligados a visitas (ej. venta de productos) | `name` | |
| `payments` | Cobros y devoluciones | `appointment_id` (nullable), `customer_id`, `income_category_id`, `cash_session_id`, `payment_method_id`, `kind` (`payment`/`refund`), `refund_of_payment_id`, `amount_minor` (> 0), `status` (`confirmed`/`voided`), `void_reason`, `voided_by`, `voided_at`, `idempotency_key`, `created_by` | `unique (workspace_id, idempotency_key)`; debe tener `appointment_id` o `income_category_id`; medio que afecta caja ⇒ sesión abierta obligatoria; una devolución no supera lo cobrado neto del pago original; sin UPDATE salvo anulación por RPC; sin DELETE |
| `expense_categories` | Categorías de egreso | `name` | |
| `expenses` | Egresos operativos | `category_id`, `payment_method_id`, `cash_session_id`, `amount_minor`, `description`, `incurred_at`, `status`, `void_*`, `idempotency_key` | Mismas reglas de inmutabilidad |
| `cash_movements` | Movimientos internos | `cash_session_id`, `movement_type` (`deposit`/`withdrawal`/`adjustment`), `amount_minor`, `reason`, `status`, `void_*`, `idempotency_key` | Excluidos del resultado operativo |

**Saldo de una visita** = Σ servicios − Σ pagos confirmados + Σ devoluciones confirmadas (vista `appointment_balances`).

**Efectivo esperado al cierre** = fondo inicial + cobros en efectivo − devoluciones en efectivo − egresos en efectivo + aportes − retiros ± ajustes. La diferencia contra lo contado queda registrada; no se "corrige" editando movimientos.

### 2.7 CRM y WhatsApp (Fase 6)

| Tabla | Propósito | Reglas |
|---|---|---|
| `customer_followups` | Seguimiento de recuperación | `customer_id`, `status` (`pending`/`contacted`/`responded`/`recovered`/`closed`), `segment_at_open`, `next_followup_at`, `assigned_member_id`, `closed_at`. **Único parcial: un seguimiento abierto por cliente** |
| `followup_activities` | Acciones y resultados | `followup_id`, `activity_type` (`whatsapp_link`/`call`/`note`/`other`), `outcome`, `notes`, `template_key`, `created_by`. Solo inserción |
| `message_templates` | Plantillas | `template_key` (`confirm_appointment`, `remind_appointment`, `vehicle_received`, `vehicle_ready`, `thank_you`, `recover_customer`), `name`, `body`, `is_active`; `unique (workspace_id, template_key)` |

Registramos "se generó/abrió el enlace de WhatsApp", **no** "se envió": Boxik no puede saber si el usuario envió el mensaje.

## 3. Funciones y triggers estándar

| Nombre | Tipo | Aplica a | Propósito |
|---|---|---|---|
| `private.set_updated_at()` | trigger BEFORE UPDATE | Tablas editables | Mantener `updated_at` |
| `private.prevent_workspace_change()` | trigger BEFORE UPDATE | Todas las tablas con `workspace_id` | `workspace_id` inmutable |
| `private.audit_row_change()` | trigger AFTER INSERT/UPDATE/DELETE | Tablas sensibles | Escribir en `audit_logs` |
| `private.prevent_financial_mutation()` | trigger BEFORE UPDATE/DELETE | `payments`, `expenses`, `cash_movements`, `cash_sessions` cerradas | Solo permite la transición `confirmed → voided` con datos de anulación |
| `private.record_service_price()` | trigger AFTER INSERT/UPDATE OF price_minor | `services` | Historial de precios |
| `private.handle_new_user()` | trigger AFTER INSERT en `auth.users` | — | Crear `user_profiles` |
| `private.workspaces_with_permission(text)` | función STABLE SECURITY DEFINER | Políticas RLS | Workspaces donde el usuario tiene el permiso, el workspace está activo y el módulo habilitado |
| `private.has_permission(uuid, text)` | función STABLE SECURITY DEFINER | RPC | Verificación puntual |
| `private.assert_permission(uuid, text)` | función | RPC | Lanza `42501` si no hay permiso |
| `private.is_platform_admin()` | función STABLE SECURITY DEFINER | Políticas de plataforma | SUPERADMIN vigente (y `aal2` si se aprueba D-07) |
| `private.feature_enabled(uuid, text)` | función STABLE SECURITY DEFINER | Autorización | Resolución de entitlements |
| `private.normalize_plate(text)` / `private.validate_plate(text, text)` | funciones IMMUTABLE | `vehicles` | Misma regla que en la SPA |

Detalle de las RPC por módulo en [RLS_POLICIES.md](RLS_POLICIES.md#rpc).

## 4. Concurrencia

| Riesgo | Mecanismo |
|---|---|
| Dos turnos en el mismo box y horario | Constraint de exclusión (la base rechaza el segundo con `23P01`) |
| Dos personas editando el mismo turno | Bloqueo optimista: columna `version`; la RPC exige `expected_version` |
| Doble clic al cobrar | `idempotency_key` generado en el cliente por intento, único por workspace |
| Dos cierres de caja simultáneos | `SELECT … FOR UPDATE` de la sesión dentro de la RPC; estado verificado tras el bloqueo |
| Dos aperturas de la misma caja | Índice único parcial `where status = 'open'` |
| Cobro en sesión que se está cerrando | La RPC de cobro bloquea la sesión en modo compartido (`FOR SHARE`); el cierre espera |
| Seguimientos CRM duplicados | Índice único parcial de seguimiento abierto |
| Quitar al último Owner | RPC con bloqueo de las membresías Owner del workspace |

## 5. Borrado y retención

| Entidad | Estrategia | Motivo |
|---|---|---|
| Turnos/visitas | Nunca se borran; se cancelan o marcan ausentes | Historial operativo y métricas |
| Pagos, egresos, movimientos, sesiones | Nunca se borran; se anulan con motivo | Trazabilidad financiera |
| Clientes y vehículos | `archived_at` (archivo reversible) | Tienen historial asociado |
| Cliente con pedido de supresión (Ley 25.326) | **Anonimización**: se reemplazan nombre, teléfono, email y notas; se conserva el id y los registros financieros | Derecho de supresión sin romper la contabilidad |
| Servicios | `is_active` + `archived_at` | El precio histórico vive en `appointment_services` |
| Membresías | `status = 'revoked'` | Auditoría de accesos |
| Invitaciones | Vencen; se conservan como historial | |
| `audit_logs` | Nunca se borran desde la app; retención a definir (D-10) | |
| Configuración (franjas horarias, categorías sin uso) | Borrado físico permitido | Sin valor histórico |

## 6. Estrategia de migraciones

- Un archivo por cambio en `supabase/migrations/AAAAMMDDHHMMSS_descripcion.sql`, generado con `supabase migration new`.
- **Solo hacia adelante.** Una migración aplicada nunca se edita; se corrige con otra.
- Cada migración es idempotente donde sea razonable (`if not exists`) y se prueba con `supabase db reset` (base vacía → todas las migraciones → seed → pgTAP).
- **Cambios destructivos** (borrar/renombrar columnas, cambiar tipos) siguen el patrón *expand → migrar datos → contract* en migraciones separadas, con nota de impacto en el informe de fase y en `CHANGELOG.md`.
- Los datos de referencia (permisos, roles de sistema, features, transiciones) se cargan en **migraciones**, no en el seed, porque son parte del producto.
- El seed (`supabase/seed.sql`) contiene **solo datos de desarrollo** y nunca se aplica fuera del entorno local.
- Los tipos TypeScript se regeneran tras cada migración (`supabase gen types typescript --local`) y se versionan.
