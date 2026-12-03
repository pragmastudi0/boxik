# Políticas de Row Level Security — Boxik

> **Estado:** implementado en todas las fases. Las 43 tablas de `public` tienen RLS habilitado y forzado (76 políticas), verificado por pgTAP. Los bloques SQL son plantillas ilustrativas; el texto vigente está en `supabase/migrations/`.

## 1. Principios

1. RLS habilitado en **todas** las tablas de `public`. Una tabla sin políticas no es accesible (denegación por defecto).
2. `anon` no tiene privilegios en tablas de negocio (`revoke all … from anon`).
3. Las políticas se escriben **por operación** (`select`, `insert`, `update`, `delete`) y **por rol** (`to authenticated`), nunca `for all`.
4. `insert` y `update` siempre llevan `WITH CHECK` equivalente a su `USING`.
5. Las funciones auxiliares viven en el esquema `private` (no expuesto por PostgREST), son `STABLE`, `SECURITY DEFINER` y tienen `set search_path = ''` con nombres calificados.
6. Las tablas sin `DELETE` de negocio simplemente **no tienen política de delete**.
7. Las funciones `SECURITY DEFINER` revocan `EXECUTE` a `public`/`anon` y lo otorgan solo a `authenticated` cuando corresponde.

## 2. Funciones auxiliares

```sql
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Workspaces donde el usuario actual tiene un permiso efectivo:
-- membresía activa + workspace activo + permiso en el rol + módulo habilitado.
create or replace function private.workspaces_with_permission(p_permission text)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select wm.workspace_id
  from public.workspace_members wm
  join public.workspaces w        on w.id = wm.workspace_id
  join public.role_permissions rp on rp.role_id = wm.role_id
  join public.permissions p       on p.code = rp.permission_code
  where wm.user_id = (select auth.uid())
    and wm.status = 'active'
    and w.status = 'active'
    and rp.permission_code = p_permission
    and private.feature_enabled(w.id, p.module_code)
$$;

create or replace function private.has_permission(p_workspace_id uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_workspace_id in (select private.workspaces_with_permission(p_permission))
$$;

create or replace function private.assert_permission(p_workspace_id uuid, p_permission text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_permission(p_workspace_id, p_permission) then
    raise exception 'permission denied: %', p_permission using errcode = '42501';
  end if;
end;
$$;

create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.platform_admins pa
    where pa.user_id = (select auth.uid()) and pa.revoked_at is null
  )
  -- D-07 (aprobada): MFA obligatorio para SUPERADMIN
  and coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2'
$$;
```

**Rendimiento:** el patrón `workspace_id in (select private.workspaces_with_permission('…'))` se evalúa una vez por sentencia (subconsulta no correlacionada) en lugar de una vez por fila. Índices necesarios: `workspace_members (user_id, workspace_id) where status = 'active'`, `role_permissions (role_id, permission_code)` y `workspace_id` como primera columna en los índices de cada tabla de negocio.

## 3. Templates de políticas

### 3.1 Tabla de negocio estándar (ej. `customers`)

```sql
alter table public.customers enable row level security;
alter table public.customers force row level security;
revoke all on public.customers from anon;

create policy customers_select on public.customers
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('customers.read')));

create policy customers_insert on public.customers
  for insert to authenticated
  with check (workspace_id in (select private.workspaces_with_permission('customers.write')));

create policy customers_update on public.customers
  for update to authenticated
  using      (workspace_id in (select private.workspaces_with_permission('customers.write')))
  with check (workspace_id in (select private.workspaces_with_permission('customers.write')));

-- Sin política de DELETE: se archiva (archived_at) o se anonimiza por RPC.

-- Inmutabilidad del tenant (además del trigger private.prevent_workspace_change):
revoke update (workspace_id, created_at, created_by) on public.customers from authenticated;
```

### 3.2 Tabla con alcance "asignado" (lectura de Operator)

```sql
create policy appointments_select_assigned on public.appointments
  for select to authenticated
  using (
    workspace_id in (select private.workspaces_with_permission('jobs.read_assigned'))
    and exists (
      select 1
      from public.appointment_assignments aa
      join public.employees e on e.id = aa.employee_id
      join public.workspace_members wm on wm.id = e.member_id
      where aa.appointment_id = appointments.id
        and aa.unassigned_at is null
        and wm.user_id = (select auth.uid())
    )
  );
```

PostgreSQL combina con `OR` las políticas permisivas: quien tiene `agenda.read` ve todo por la política estándar; quien solo tiene `jobs.read_assigned` ve lo suyo.

### 3.3 Tablas gestionadas solo por RPC

`workspace_members`, `workspace_invitations`, `roles`, `role_permissions`, `appointment_status_events`, `appointment_assignments`, `payments`, `expenses`, `cash_movements`, `cash_sessions`, `customer_followups`, `followup_activities`:

- Política de **select** según permiso.
- **Sin** políticas de insert/update/delete para `authenticated`.
- Escritura exclusiva por RPC `SECURITY DEFINER` que verifican permisos, bloquean filas y auditan.

### 3.4 Tablas de solo inserción (auditoría)

`audit_logs`: select para `audit.read` del workspace o para SUPERADMIN en eventos de plataforma; **ningún rol de API** puede actualizar ni borrar; `service_role` tampoco tiene `UPDATE`, `DELETE` ni `TRUNCATE`. Hay dos excepciones, y los triggers las admiten solo si coinciden una marca de transacción y el dueño de la tabla (`private.privileged_op`): `anonymize_customer` reescribe `before`, `after` y `metadata` y deja `redacted_at` (D-14); `private.run_audit_retention` borra operativos vencidos (D-16). Las inserciones las hacen triggers `SECURITY DEFINER`.

### 3.5 Tablas de plataforma

| Tabla | Select | Escritura |
|---|---|---|
| `organizations`, `organization_subscriptions`, `plans`, `plan_features`, `workspace_feature_overrides` | `private.is_platform_admin()` | RPC de plataforma (solo SUPERADMIN) |
| `features`, `permissions` | `authenticated` (catálogo público para la UI) | Solo migraciones |
| `workspaces` | SUPERADMIN, o miembro activo (`workspace.read`) — los miembros de un workspace suspendido solo leen `id`, `name`, `status` mediante la RPC `get_workspace_status` | RPC (`create_organization_with_workspace`, `suspend_workspace`) y update de configuración con `workspace.settings.manage` restringido por columnas |
| `platform_admins` | El propio usuario (para saber si es SUPERADMIN) y SUPERADMIN | Solo RPC `grant_platform_admin` / `revoke_platform_admin` |
| `user_profiles` | El propio usuario; miembros del mismo workspace leen nombre y avatar mediante la vista `workspace_member_profiles` | Solo el propio usuario (sin columnas sensibles) |

### 3.6 SUPERADMIN y datos de negocio

**SUPERADMIN no tiene lectura directa de tablas de negocio de los workspaces** (clientes, finanzas, turnos). Las métricas globales se obtienen con RPC de agregación que devuelven solo conteos y totales (ej. workspaces activos, usuarios por workspace, turnos del mes). Un futuro "acceso de soporte" requerirá consentimiento del Owner, vencimiento y auditoría (D-09 aprobada: solo agregados).

## 4. Storage

Bucket privado `workspace-assets`. Ruta obligatoria: `{workspace_id}/{categoria}/{archivo}` (ej. `…/logo/logo.png`).

```sql
create policy workspace_assets_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'workspace-assets'
    and (storage.foldername(name))[1] in (
      select id::text from private.workspaces_with_permission('workspace.read') as t(id)
    )
  );

create policy workspace_assets_write on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'workspace-assets'
    and (storage.foldername(name))[1] in (
      select id::text from private.workspaces_with_permission('workspace.settings.manage') as t(id)
    )
  );
-- update/delete con la misma condición. Límite de tamaño y tipos MIME en la configuración del bucket.
```

Las imágenes se sirven con URLs firmadas de corta duración.

## 5. RPC

Plantilla obligatoria de toda RPC que escribe:

```sql
create or replace function public.void_payment(p_payment_id uuid, p_reason text)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments;
begin
  -- 1. Cargar y bloquear la fila; el workspace sale de la fila, nunca de un parámetro.
  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  -- 2. Autorizar sobre el workspace real de la fila.
  perform private.assert_permission(v_payment.workspace_id, 'payments.void');

  -- 3. Validar reglas de negocio.
  if v_payment.status <> 'confirmed' then
    raise exception 'payment already voided' using errcode = 'P0001';
  end if;
  if coalesce(length(trim(p_reason)), 0) < 5 then
    raise exception 'void reason required' using errcode = 'P0001';
  end if;

  -- 4. Efecto.
  update public.payments
     set status = 'voided', void_reason = p_reason,
         voided_by = (select auth.uid()), voided_at = now()
   where id = p_payment_id
   returning * into v_payment;

  -- 5. La auditoría la registra el trigger de la tabla.
  return v_payment;
end;
$$;

revoke execute on function public.void_payment(uuid, text) from public, anon;
grant execute on function public.void_payment(uuid, text) to authenticated;
```

Inventario de RPC expuestas a `authenticated`:

| Dominio | RPC |
|---|---|
| Plataforma (SUPERADMIN `aal2`) | `create_organization_with_workspace`, `suspend_workspace`, `reactivate_workspace`, `platform_save_plan`, `platform_assign_plan`, `platform_invite_owner`, `platform_list_workspaces`, `platform_metrics`, `platform_operational_summary`, `platform_update_audit_retention`, `platform_audit_retention_preview`, `platform_run_audit_retention`, `platform_set_audit_purge_enabled`, `platform_set_audit_hold`, `platform_release_audit_hold`, `grant_platform_admin`, `revoke_platform_admin`, `get_my_platform_status` |
| Identidad y equipo | `create_invitation`, `revoke_invitation`, `accept_invitation`, `get_invitation_preview`, `list_workspace_members`, `change_member_role`, `revoke_member`, `reactivate_member`, `transfer_ownership`, `leave_workspace`, `create_custom_role`, `update_custom_role_permissions`, `get_my_workspaces`, `get_my_permissions`, `get_workspace_status`, `export_suspended_workspace_data` |
| Clientes, vehículos y agenda | `archive_customer`, `anonymize_customer`, `archive_vehicle`, `transfer_vehicle_owner`, `create_appointment`, `update_appointment_details`, `reschedule_appointment`, `transition_appointment`, `cancel_appointment`, `check_availability` |
| Empleados | `assign_employee`, `unassign_employee`, `link_employee_to_member`, `get_my_assigned_jobs`, `productivity_by_employee` |
| Finanzas | `open_cash_session`, `close_cash_session`, `register_payment`, `register_refund`, `void_payment`, `register_expense`, `void_expense`, `register_cash_movement`, `void_cash_movement`, `register_correction`, `finance_report`, `finance_inconsistencies` |
| CRM | `crm_segmented_customers`, `crm_loyalty_metrics`, `open_followup`, `log_followup_activity`, `set_followup_next_action`, `update_followup_status` |
| Dashboard | `dashboard_summary`, `revenue_series` |

## 6. Matriz de verificación

Para cada tabla, pgTAP verifica que existan exactamente las políticas esperadas (`policies_are`), que RLS esté habilitado (`tables_rls_enabled` vía consulta a `pg_class.relrowsecurity`) y el comportamiento de la matriz de [MULTI_TENANCY.md §9](MULTI_TENANCY.md#9-pruebas-de-aislamiento-obligatorias). Una prueba de "catálogo" falla si aparece una tabla en `public` sin RLS.
