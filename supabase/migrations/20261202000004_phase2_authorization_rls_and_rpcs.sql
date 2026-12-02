-- Fase 2: Funciones privadas de autorización, RLS deny-by-default, privilegios por columna y RPC seguras.

-- ============================================================================
-- 1. Funciones privadas de autorización y auditoría (schema private)
-- ============================================================================

create or replace function private.sanitize_audit_json(p_data jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when p_data is null then null
    when jsonb_typeof(p_data) <> 'object' then p_data
    else coalesce(
      (
        select jsonb_object_agg(
          e.key,
          case
            when e.key ~* '(token|password|secret|service_role|mfa|totp|otp|hash|credential)' then '"[redacted]"'::jsonb
            else e.value
          end
        )
        from jsonb_each(p_data) as e(key, value)
      ),
      '{}'::jsonb
    )
  end;
$$;

revoke execute on function private.sanitize_audit_json(jsonb) from public, anon, authenticated;

create or replace function private.write_audit_log(
  p_workspace_id uuid,
  p_actor_user_id uuid,
  p_actor_is_platform_admin boolean,
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_before jsonb default null,
  p_after jsonb default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (
    workspace_id,
    actor_user_id,
    actor_is_platform_admin,
    action,
    entity_type,
    entity_id,
    before,
    after,
    metadata
  ) values (
    p_workspace_id,
    p_actor_user_id,
    coalesce(p_actor_is_platform_admin, false),
    p_action,
    p_entity_type,
    p_entity_id,
    private.sanitize_audit_json(p_before),
    private.sanitize_audit_json(p_after),
    coalesce(private.sanitize_audit_json(p_metadata), '{}'::jsonb)
  );
end;
$$;

revoke execute on function private.write_audit_log(uuid, uuid, boolean, text, text, text, jsonb, jsonb, jsonb) from public, anon, authenticated;

create or replace function private.feature_enabled(p_workspace_id uuid, p_feature_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_feature_code = 'core' then true
    else coalesce(
      (
        select wfo.enabled
        from public.workspace_feature_overrides wfo
        where wfo.workspace_id = p_workspace_id
          and wfo.feature_code = p_feature_code
      ),
      (
        select pf.enabled
        from public.workspaces w
        join public.organization_subscriptions os
          on os.organization_id = w.organization_id
         and os.status in ('active', 'trialing')
         and (os.ends_at is null or os.ends_at > now())
        join public.plan_features pf
          on pf.plan_id = os.plan_id
         and pf.feature_code = p_feature_code
        where w.id = p_workspace_id
        limit 1
      ),
      false
    )
  end;
$$;

revoke execute on function private.feature_enabled(uuid, text) from public, anon;
grant execute on function private.feature_enabled(uuid, text) to authenticated;

create or replace function private.workspaces_with_permission(p_permission text)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select wm.workspace_id
  from public.workspace_members wm
  join public.workspaces w on w.id = wm.workspace_id
  join public.organizations o on o.id = w.organization_id
  join public.role_permissions rp on rp.role_id = wm.role_id
  join public.permissions p on p.code = rp.permission_code
  where wm.user_id = (select auth.uid())
    and wm.status = 'active'
    and w.status = 'active'
    and o.status = 'active'
    and rp.permission_code = p_permission
    and private.feature_enabled(w.id, p.module_code);
$$;

revoke execute on function private.workspaces_with_permission(text) from public, anon;
grant execute on function private.workspaces_with_permission(text) to authenticated;

create or replace function private.has_permission(p_workspace_id uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_workspace_id in (select private.workspaces_with_permission(p_permission));
$$;

revoke execute on function private.has_permission(uuid, text) from public, anon;
grant execute on function private.has_permission(uuid, text) to authenticated;

create or replace function private.assert_permission(p_workspace_id uuid, p_permission text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if not private.has_permission(p_workspace_id, p_permission) then
    raise exception 'permission_denied: %', p_permission using errcode = '42501';
  end if;
end;
$$;

revoke execute on function private.assert_permission(uuid, text) from public, anon, authenticated;

-- Verifica membresía de plataforma sin exigir aal2 (uso interno exclusivo para get_my_platform_status)
create or replace function private.is_platform_admin_record()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_admins pa
    where pa.user_id = (select auth.uid())
      and pa.revoked_at is null
  );
$$;

revoke execute on function private.is_platform_admin_record() from public, anon, authenticated;

-- Decisión D-07: SUPERADMIN operativo exige fila activa en platform_admins + AAL2 (MFA TOTP verificado)
create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_admins pa
    where pa.user_id = (select auth.uid())
      and pa.revoked_at is null
  )
  and coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2';
$$;

revoke execute on function private.is_platform_admin() from public, anon;
grant execute on function private.is_platform_admin() to authenticated;

create or replace function private.assert_platform_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if not private.is_platform_admin_record() then
    raise exception 'platform_admin_required' using errcode = '42501';
  end if;
  if coalesce((select auth.jwt() ->> 'aal'), 'aal1') <> 'aal2' then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function private.assert_platform_admin() from public, anon, authenticated;

create or replace function private.actor_has_owner_role(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members wm
    join public.workspaces w on w.id = wm.workspace_id
    join public.roles r on r.id = wm.role_id
    where wm.workspace_id = p_workspace_id
      and wm.user_id = (select auth.uid())
      and wm.status = 'active'
      and w.status = 'active'
      and r.is_system = true
      and r.key = 'owner'
  );
$$;

revoke execute on function private.actor_has_owner_role(uuid) from public, anon, authenticated;

create or replace function private.role_permissions_subset_of_actor(p_workspace_id uuid, p_target_role_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1
    from public.role_permissions target_rp
    where target_rp.role_id = p_target_role_id
      and not exists (
        select 1
        from public.workspace_members wm
        join public.workspaces w on w.id = wm.workspace_id
        join public.role_permissions actor_rp on actor_rp.role_id = wm.role_id
        where wm.workspace_id = p_workspace_id
          and wm.user_id = (select auth.uid())
          and wm.status = 'active'
          and w.status = 'active'
          and actor_rp.permission_code = target_rp.permission_code
      )
  );
$$;

revoke execute on function private.role_permissions_subset_of_actor(uuid, uuid) from public, anon, authenticated;

create or replace function private.actor_dominates_member(p_workspace_id uuid, p_target_member_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_target_role_id uuid;
  v_target_is_owner boolean;
begin
  select wm.role_id, (r.is_system and r.key = 'owner')
    into v_target_role_id, v_target_is_owner
  from public.workspace_members wm
  join public.roles r on r.id = wm.role_id
  where wm.id = p_target_member_id
    and wm.workspace_id = p_workspace_id;

  if not found then
    return false;
  end if;

  if v_target_is_owner and not private.actor_has_owner_role(p_workspace_id) then
    return false;
  end if;

  return private.role_permissions_subset_of_actor(p_workspace_id, v_target_role_id);
end;
$$;

revoke execute on function private.actor_dominates_member(uuid, uuid) from public, anon, authenticated;

create or replace function private.lock_active_owners(p_workspace_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_ids uuid[];
begin
  select array_agg(wm.id)
    into v_owner_ids
  from public.workspace_members wm
  join public.roles r on r.id = wm.role_id
  where wm.workspace_id = p_workspace_id
    and wm.status = 'active'
    and r.is_system = true
    and r.key = 'owner'
  for update of wm;

  return coalesce(array_length(v_owner_ids, 1), 0);
end;
$$;

revoke execute on function private.lock_active_owners(uuid) from public, anon, authenticated;

create or replace function private.insert_invitation_internal(
  p_workspace_id uuid,
  p_email text,
  p_role_id uuid,
  p_expires_in_days integer,
  p_invited_by uuid
)
returns table (
  invitation_id uuid,
  workspace_id uuid,
  workspace_name text,
  role_id uuid,
  role_name text,
  email text,
  token text,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean_email text;
  v_ws_name text;
  v_role_name text;
  v_role_ws uuid;
  v_token text;
  v_token_hash bytea;
  v_expires timestamptz;
  v_inv_id uuid;
  v_days integer;
begin
  v_clean_email := lower(trim(coalesce(p_email, '')));
  if v_clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;

  v_days := greatest(1, least(coalesce(p_expires_in_days, 7), 30));
  v_expires := now() + make_interval(days => v_days);

  select w.name into v_ws_name
  from public.workspaces w
  where w.id = p_workspace_id and w.status = 'active';
  if not found then
    raise exception 'workspace_not_active' using errcode = 'P0002';
  end if;

  select r.name, r.workspace_id into v_role_name, v_role_ws
  from public.roles r
  where r.id = p_role_id;
  if not found then
    raise exception 'role_not_found' using errcode = 'P0002';
  end if;
  if v_role_ws is not null and v_role_ws <> p_workspace_id then
    raise exception 'cross_workspace_role_forbidden' using errcode = '42501';
  end if;

  -- Expirar invitaciones pendientes ya vencidas para ese email en este espacio
  update public.workspace_invitations wi
     set status = 'expired'
   where wi.workspace_id = p_workspace_id
     and lower(wi.email::text) = v_clean_email
     and wi.status = 'pending'
     and wi.expires_at <= now();

  -- Si ya es miembro activo, rechazar duplicado
  if exists (
    select 1
    from public.workspace_members wm
    join public.user_profiles up on up.id = wm.user_id
    where wm.workspace_id = p_workspace_id
      and wm.status = 'active'
      and lower(up.email::text) = v_clean_email
  ) then
    raise exception 'member_already_active' using errcode = '23505';
  end if;

  -- Si existe invitación pendiente vigente, evitar duplicado silencioso
  if exists (
    select 1
    from public.workspace_invitations wi
    where wi.workspace_id = p_workspace_id
      and lower(wi.email::text) = v_clean_email
      and wi.status = 'pending'
  ) then
    raise exception 'pending_invitation_exists' using errcode = '23505';
  end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := extensions.digest(convert_to(v_token, 'utf8'), 'sha256');

  insert into public.workspace_invitations (
    workspace_id,
    email,
    role_id,
    token_hash,
    status,
    expires_at,
    invited_by
  ) values (
    p_workspace_id,
    v_clean_email::extensions.citext,
    p_role_id,
    v_token_hash,
    'pending',
    v_expires,
    p_invited_by
  )
  returning id into v_inv_id;

  return query
  select
    v_inv_id,
    p_workspace_id,
    v_ws_name,
    p_role_id,
    v_role_name,
    v_clean_email,
    v_token,
    v_expires;
end;
$$;

revoke execute on function private.insert_invitation_internal(uuid, text, uuid, integer, uuid) from public, anon, authenticated;

-- Triggers de auditoría automática para cambios directos de configuración permitidos por RLS
create or replace function private.audit_workspace_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.name is distinct from old.name
      or new.timezone is distinct from old.timezone
      or new.brand_color is distinct from old.brand_color
      or new.logo_path is distinct from old.logo_path
      or new.contact_phone_e164 is distinct from old.contact_phone_e164
      or new.contact_email is distinct from old.contact_email
      or new.address is distinct from old.address)
     and new.status is not distinct from old.status then
    perform private.write_audit_log(
      new.id,
      (select auth.uid()),
      false,
      'workspace.settings_updated',
      'workspaces',
      new.id::text,
      jsonb_build_object(
        'name', old.name,
        'timezone', old.timezone,
        'brand_color', old.brand_color,
        'address', old.address
      ),
      jsonb_build_object(
        'name', new.name,
        'timezone', new.timezone,
        'brand_color', new.brand_color,
        'address', new.address
      )
    );
  end if;
  return new;
end;
$$;

revoke execute on function private.audit_workspace_change() from public, anon, authenticated;

create trigger trg_workspaces_audit_settings
  after update on public.workspaces
  for each row execute function private.audit_workspace_change();

create or replace function private.audit_workspace_settings_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.write_audit_log(
    new.workspace_id,
    (select auth.uid()),
    false,
    'workspace_settings.updated',
    'workspace_settings',
    new.workspace_id::text,
    to_jsonb(old) - 'updated_at' - 'created_at',
    to_jsonb(new) - 'updated_at' - 'created_at'
  );
  return new;
end;
$$;

revoke execute on function private.audit_workspace_settings_change() from public, anon, authenticated;

create trigger trg_workspace_settings_audit
  after update on public.workspace_settings
  for each row execute function private.audit_workspace_settings_change();

-- ============================================================================
-- 2. Endurecimiento de privilegios y RLS forzado en TODAS las tablas de public
-- ============================================================================

do $$
declare
  t text;
begin
  for t in
    select tablename
    from pg_tables
    where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security;', t);
    execute format('alter table public.%I force row level security;', t);
    execute format('revoke all on table public.%I from public, anon, authenticated;', t);
  end loop;
end;
$$;

-- user_profiles
grant select (id, email, full_name, phone_e164, avatar_path, locale, created_at, updated_at) on public.user_profiles to authenticated;
grant update (full_name, phone_e164, avatar_path, locale) on public.user_profiles to authenticated;

create policy user_profiles_select_self on public.user_profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy user_profiles_update_self on public.user_profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- platform_admins (sin escritura directa; lectura propia o SUPERADMIN aal2)
grant select (user_id, granted_by, granted_at, revoked_at, note) on public.platform_admins to authenticated;

create policy platform_admins_select on public.platform_admins
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_platform_admin()
  );

-- features & permissions (catálogos solo lectura para UI)
grant select on public.features to authenticated;
grant select on public.permissions to authenticated;

create policy features_select_authenticated on public.features
  for select to authenticated
  using (true);

create policy permissions_select_authenticated on public.permissions
  for select to authenticated
  using (true);

-- plans, plan_features, platform_settings, organizations, organization_subscriptions, workspace_feature_overrides
grant select on public.plans to authenticated;
grant select on public.plan_features to authenticated;
grant select on public.platform_settings to authenticated;
grant select on public.organizations to authenticated;
grant select on public.organization_subscriptions to authenticated;
grant select on public.workspace_feature_overrides to authenticated;

create policy plans_select_platform_admin on public.plans
  for select to authenticated
  using (private.is_platform_admin());

create policy plan_features_select_platform_admin on public.plan_features
  for select to authenticated
  using (private.is_platform_admin());

create policy platform_settings_select_platform_admin on public.platform_settings
  for select to authenticated
  using (private.is_platform_admin());

create policy organizations_select_platform_admin on public.organizations
  for select to authenticated
  using (private.is_platform_admin());

create policy org_subscriptions_select_platform_admin on public.organization_subscriptions
  for select to authenticated
  using (private.is_platform_admin());

create policy workspace_feature_overrides_select_platform_admin on public.workspace_feature_overrides
  for select to authenticated
  using (private.is_platform_admin());

-- workspaces (miembros activos leen; workspace.settings.manage actualiza solo columnas permitidas)
grant select (id, organization_id, name, slug, status, timezone, country_code, currency_code, brand_color, logo_path, contact_phone_e164, contact_email, address, suspended_at, suspended_reason, created_at, updated_at) on public.workspaces to authenticated;
grant update (name, timezone, brand_color, logo_path, contact_phone_e164, contact_email, address) on public.workspaces to authenticated;

create policy workspaces_select on public.workspaces
  for select to authenticated
  using (
    private.is_platform_admin()
    or id in (select private.workspaces_with_permission('workspace.read'))
  );

create policy workspaces_update_settings on public.workspaces
  for update to authenticated
  using (id in (select private.workspaces_with_permission('workspace.settings.manage')))
  with check (id in (select private.workspaces_with_permission('workspace.settings.manage')));

-- workspace_settings
grant select (workspace_id, slot_minutes, crm_recent_max_days, crm_recover_max_days, crm_inactive_max_days, allow_walk_ins, created_at, updated_at) on public.workspace_settings to authenticated;
grant update (slot_minutes, crm_recent_max_days, crm_recover_max_days, crm_inactive_max_days, allow_walk_ins) on public.workspace_settings to authenticated;

create policy workspace_settings_select on public.workspace_settings
  for select to authenticated
  using (
    private.is_platform_admin()
    or workspace_id in (select private.workspaces_with_permission('workspace.read'))
  );

create policy workspace_settings_update on public.workspace_settings
  for update to authenticated
  using (workspace_id in (select private.workspaces_with_permission('workspace.settings.manage')))
  with check (workspace_id in (select private.workspaces_with_permission('workspace.settings.manage')));

-- roles & role_permissions (solo lectura; escritura vía RPC)
grant select on public.roles to authenticated;
grant select on public.role_permissions to authenticated;

create policy roles_select on public.roles
  for select to authenticated
  using (
    workspace_id is null
    or private.is_platform_admin()
    or workspace_id in (select private.workspaces_with_permission('workspace.read'))
  );

create policy role_permissions_select on public.role_permissions
  for select to authenticated
  using (
    exists (
      select 1
      from public.roles r
      where r.id = role_permissions.role_id
        and (
          r.workspace_id is null
          or private.is_platform_admin()
          or r.workspace_id in (select private.workspaces_with_permission('workspace.read'))
        )
    )
  );

-- workspace_members (lectura propia o members.read; escritura exclusiva por RPC)
grant select (id, workspace_id, user_id, role_id, status, invited_by, joined_at, revoked_at, revoked_by, created_at, updated_at) on public.workspace_members to authenticated;

create policy workspace_members_select on public.workspace_members
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or workspace_id in (select private.workspaces_with_permission('members.read'))
  );

-- workspace_invitations (token_hash EXCLUIDO de privileges SELECT para authenticated!)
grant select (id, workspace_id, email, role_id, status, expires_at, invited_by, accepted_by, accepted_at, revoked_by, revoked_at, created_at, updated_at) on public.workspace_invitations to authenticated;

create policy workspace_invitations_select on public.workspace_invitations
  for select to authenticated
  using (
    workspace_id in (select private.workspaces_with_permission('members.read'))
  );

-- audit_logs (lectura por workspace con audit.read, o eventos de plataforma para SUPERADMIN aal2)
grant select on public.audit_logs to authenticated;

create policy audit_logs_select_workspace on public.audit_logs
  for select to authenticated
  using (
    workspace_id in (select private.workspaces_with_permission('audit.read'))
  );

create policy audit_logs_select_platform on public.audit_logs
  for select to authenticated
  using (
    private.is_platform_admin()
    and workspace_id is null
  );

-- Storage: bucket privado workspace-assets/{workspace_id}/...
create policy workspace_assets_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'workspace-assets'
    and (storage.foldername(name))[1] in (
      select w.id::text from private.workspaces_with_permission('workspace.read') as w(id)
    )
  );

create policy workspace_assets_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'workspace-assets'
    and (storage.foldername(name))[1] in (
      select w.id::text from private.workspaces_with_permission('workspace.settings.manage') as w(id)
    )
  );

create policy workspace_assets_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'workspace-assets'
    and (storage.foldername(name))[1] in (
      select w.id::text from private.workspaces_with_permission('workspace.settings.manage') as w(id)
    )
  )
  with check (
    bucket_id = 'workspace-assets'
    and (storage.foldername(name))[1] in (
      select w.id::text from private.workspaces_with_permission('workspace.settings.manage') as w(id)
    )
  );

create policy workspace_assets_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'workspace-assets'
    and (storage.foldername(name))[1] in (
      select w.id::text from private.workspaces_with_permission('workspace.settings.manage') as w(id)
    )
  );

-- ============================================================================
-- 3. RPCs públicas de identidad, multi-workspace, RBAC y plataforma
-- ============================================================================

-- 3.1 Estado de administrador de plataforma para el usuario actual
create or replace function public.get_my_platform_status()
returns table (
  is_platform_admin boolean,
  current_aal text,
  requires_mfa boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    private.is_platform_admin_record() as is_platform_admin,
    coalesce((select auth.jwt() ->> 'aal'), 'aal1') as current_aal,
    private.is_platform_admin_record()
      and coalesce((select auth.jwt() ->> 'aal'), 'aal1') <> 'aal2' as requires_mfa;
$$;

revoke execute on function public.get_my_platform_status() from public, anon;
grant execute on function public.get_my_platform_status() to authenticated;

-- 3.2 Lista de workspaces donde el usuario tiene membresía activa
create or replace function public.get_my_workspaces()
returns table (
  workspace_id uuid,
  organization_id uuid,
  organization_name text,
  name text,
  slug text,
  status text,
  timezone text,
  currency_code text,
  brand_color text,
  suspended_reason text,
  role_id uuid,
  role_key text,
  role_name text,
  is_owner boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    w.id as workspace_id,
    o.id as organization_id,
    o.display_name as organization_name,
    w.name,
    w.slug,
    case
      when o.status = 'suspended' then 'suspended'
      when o.status = 'archived' then 'archived'
      else w.status
    end as status,
    w.timezone,
    w.currency_code,
    w.brand_color,
    w.suspended_reason,
    r.id as role_id,
    r.key as role_key,
    r.name as role_name,
    (r.is_system and r.key = 'owner') as is_owner
  from public.workspace_members wm
  join public.workspaces w on w.id = wm.workspace_id
  join public.organizations o on o.id = w.organization_id
  join public.roles r on r.id = wm.role_id
  where wm.user_id = (select auth.uid())
    and wm.status = 'active'
    and w.status in ('active', 'suspended')
    and o.status in ('active', 'suspended')
  order by w.name asc;
$$;

revoke execute on function public.get_my_workspaces() from public, anon;
grant execute on function public.get_my_workspaces() to authenticated;

-- 3.3 Permisos efectivos del usuario para un workspace concreto
create or replace function public.get_my_permissions(p_workspace_id uuid)
returns table (
  permission_code text,
  scope text,
  module_code text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.code as permission_code,
    p.scope,
    p.module_code
  from public.workspace_members wm
  join public.workspaces w on w.id = wm.workspace_id
  join public.organizations o on o.id = w.organization_id
  join public.role_permissions rp on rp.role_id = wm.role_id
  join public.permissions p on p.code = rp.permission_code
  where wm.workspace_id = p_workspace_id
    and wm.user_id = (select auth.uid())
    and wm.status = 'active'
    and w.status = 'active'
    and o.status = 'active'
    and private.feature_enabled(w.id, p.module_code)
  order by p.code asc;
$$;

revoke execute on function public.get_my_permissions(uuid) from public, anon;
grant execute on function public.get_my_permissions(uuid) to authenticated;

-- 3.4 Estado mínimo de workspace (permite mostrar pantalla de suspensión y opción D-06 al Owner)
create or replace function public.get_workspace_status(p_workspace_id uuid)
returns table (
  id uuid,
  name text,
  slug text,
  status text,
  suspended_at timestamptz,
  suspended_reason text,
  is_owner boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    w.id,
    w.name,
    w.slug,
    w.status,
    w.suspended_at,
    w.suspended_reason,
    (r.is_system and r.key = 'owner') as is_owner
  from public.workspace_members wm
  join public.workspaces w on w.id = wm.workspace_id
  join public.roles r on r.id = wm.role_id
  where wm.workspace_id = p_workspace_id
    and wm.user_id = (select auth.uid())
    and wm.status = 'active';
$$;

revoke execute on function public.get_workspace_status(uuid) from public, anon;
grant execute on function public.get_workspace_status(uuid) to authenticated;

-- 3.5 Decisión D-06: Exportación propia del Owner (incluso con workspace suspendido, sin reactivar operación)
create or replace function public.export_suspended_workspace_data(p_workspace_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_ws public.workspaces;
  v_settings public.workspace_settings;
  v_is_owner boolean;
  v_members jsonb;
  v_roles jsonb;
  v_audit jsonb;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  select exists (
    select 1
    from public.workspace_members wm
    join public.roles r on r.id = wm.role_id
    where wm.workspace_id = p_workspace_id
      and wm.user_id = v_uid
      and wm.status = 'active'
      and r.is_system = true
      and r.key = 'owner'
  ) into v_is_owner;

  if not v_is_owner then
    raise exception 'owner_required_for_export' using errcode = '42501';
  end if;

  select * into v_ws
  from public.workspaces
  where id = p_workspace_id;

  if not found then
    raise exception 'workspace_not_found' using errcode = 'P0002';
  end if;

  select * into v_settings
  from public.workspace_settings
  where workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'member_id', wm.id,
    'full_name', up.full_name,
    'email', up.email::text,
    'role_key', r.key,
    'role_name', r.name,
    'status', wm.status,
    'joined_at', wm.joined_at
  ) order by wm.joined_at), '[]'::jsonb)
    into v_members
  from public.workspace_members wm
  join public.roles r on r.id = wm.role_id
  left join public.user_profiles up on up.id = wm.user_id
  where wm.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'role_id', r.id,
    'key', r.key,
    'name', r.name,
    'is_system', r.is_system
  ) order by r.name), '[]'::jsonb)
    into v_roles
  from public.roles r
  where r.workspace_id = p_workspace_id or r.workspace_id is null;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', al.id,
    'action', al.action,
    'entity_type', al.entity_type,
    'entity_id', al.entity_id,
    'created_at', al.created_at
  ) order by al.created_at desc), '[]'::jsonb)
    into v_audit
  from (
    select id, action, entity_type, entity_id, created_at
    from public.audit_logs
    where workspace_id = p_workspace_id
    order by created_at desc
    limit 200
  ) al;

  perform private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'workspace.owner_export',
    'workspaces',
    p_workspace_id::text,
    null,
    jsonb_build_object('workspace_status', v_ws.status, 'scope', 'phase2_core_data')
  );

  return jsonb_build_object(
    'exported_at', now(),
    'export_scope', 'phase2_identity_and_settings',
    'workspace', jsonb_build_object(
      'id', v_ws.id,
      'name', v_ws.name,
      'slug', v_ws.slug,
      'status', v_ws.status,
      'timezone', v_ws.timezone,
      'country_code', v_ws.country_code,
      'currency_code', v_ws.currency_code,
      'contact_phone_e164', v_ws.contact_phone_e164,
      'contact_email', v_ws.contact_email::text,
      'address', v_ws.address,
      'suspended_at', v_ws.suspended_at,
      'suspended_reason', v_ws.suspended_reason
    ),
    'settings', to_jsonb(v_settings),
    'members', v_members,
    'roles', v_roles,
    'recent_audit_events', v_audit
  );
end;
$$;

revoke execute on function public.export_suspended_workspace_data(uuid) from public, anon;
grant execute on function public.export_suspended_workspace_data(uuid) to authenticated;

-- 3.6 Listado de miembros del workspace (protegido por members.read)
create or replace function public.list_workspace_members(p_workspace_id uuid)
returns table (
  member_id uuid,
  workspace_id uuid,
  user_id uuid,
  email text,
  full_name text,
  phone_e164 text,
  role_id uuid,
  role_key text,
  role_name text,
  is_system_role boolean,
  status text,
  joined_at timestamptz,
  revoked_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_permission(p_workspace_id, 'members.read');

  return query
  select
    wm.id as member_id,
    wm.workspace_id,
    wm.user_id,
    coalesce(up.email::text, '') as email,
    coalesce(up.full_name, '') as full_name,
    up.phone_e164,
    r.id as role_id,
    r.key as role_key,
    r.name as role_name,
    r.is_system as is_system_role,
    wm.status,
    wm.joined_at,
    wm.revoked_at
  from public.workspace_members wm
  join public.roles r on r.id = wm.role_id
  left join public.user_profiles up on up.id = wm.user_id
  where wm.workspace_id = p_workspace_id
  order by
    case wm.status when 'active' then 0 when 'suspended' then 1 else 2 end,
    (r.is_system and r.key = 'owner') desc,
    wm.joined_at asc;
end;
$$;

revoke execute on function public.list_workspace_members(uuid) from public, anon;
grant execute on function public.list_workspace_members(uuid) to authenticated;

-- 3.7 Invitaciones (creación, revocación, vista previa y aceptación)
create or replace function public.create_invitation(
  p_workspace_id uuid,
  p_email text,
  p_role_id uuid,
  p_expires_in_days integer default 7
)
returns table (
  invitation_id uuid,
  workspace_id uuid,
  workspace_name text,
  role_id uuid,
  role_name text,
  email text,
  token text,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_target_role_is_owner boolean;
  v_rec record;
begin
  v_uid := (select auth.uid());
  perform private.assert_permission(p_workspace_id, 'members.invite');

  select (r.is_system and r.key = 'owner')
    into v_target_role_is_owner
  from public.roles r
  where r.id = p_role_id
    and (r.workspace_id is null or r.workspace_id = p_workspace_id);

  if not found then
    raise exception 'invalid_role_for_workspace' using errcode = '42501';
  end if;

  if v_target_role_is_owner and not private.actor_has_owner_role(p_workspace_id) then
    raise exception 'only_owner_can_invite_owner' using errcode = '42501';
  end if;

  if not private.role_permissions_subset_of_actor(p_workspace_id, p_role_id) then
    raise exception 'cannot_grant_higher_permissions' using errcode = '42501';
  end if;

  select * into v_rec
  from private.insert_invitation_internal(
    p_workspace_id,
    p_email,
    p_role_id,
    p_expires_in_days,
    v_uid
  );

  perform private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'invitation.created',
    'workspace_invitations',
    v_rec.invitation_id::text,
    null,
    jsonb_build_object(
      'role_id', v_rec.role_id,
      'role_name', v_rec.role_name,
      'email', v_rec.email,
      'expires_at', v_rec.expires_at
    )
  );

  return query
  select
    v_rec.invitation_id,
    v_rec.workspace_id,
    v_rec.workspace_name,
    v_rec.role_id,
    v_rec.role_name,
    v_rec.email,
    v_rec.token,
    v_rec.expires_at;
end;
$$;

revoke execute on function public.create_invitation(uuid, text, uuid, integer) from public, anon;
grant execute on function public.create_invitation(uuid, text, uuid, integer) to authenticated;

create or replace function public.revoke_invitation(p_invitation_id uuid)
returns public.workspace_invitations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_inv public.workspace_invitations;
begin
  v_uid := (select auth.uid());

  select * into v_inv
  from public.workspace_invitations
  where id = p_invitation_id
  for update;

  if not found then
    raise exception 'invitation_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_inv.workspace_id, 'members.manage');

  if v_inv.status <> 'pending' then
    raise exception 'invitation_not_pending' using errcode = 'P0001';
  end if;

  update public.workspace_invitations
     set status = 'revoked',
         revoked_by = v_uid,
         revoked_at = now()
   where id = p_invitation_id
   returning * into v_inv;

  perform private.write_audit_log(
    v_inv.workspace_id,
    v_uid,
    false,
    'invitation.revoked',
    'workspace_invitations',
    v_inv.id::text,
    jsonb_build_object('status', 'pending'),
    jsonb_build_object('status', 'revoked')
  );

  return v_inv;
end;
$$;

revoke execute on function public.revoke_invitation(uuid) from public, anon;
grant execute on function public.revoke_invitation(uuid) to authenticated;

create or replace function public.get_invitation_preview(p_token text)
returns table (
  invitation_id uuid,
  workspace_name text,
  workspace_slug text,
  role_name text,
  masked_email text,
  status text,
  expires_at timestamptz,
  is_valid boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hash bytea;
  v_clean_token text;
begin
  v_clean_token := trim(coalesce(p_token, ''));
  if length(v_clean_token) < 16 then
    return;
  end if;

  v_hash := extensions.digest(convert_to(v_clean_token, 'utf8'), 'sha256');

  return query
  select
    wi.id as invitation_id,
    w.name as workspace_name,
    w.slug as workspace_slug,
    r.name as role_name,
    concat(
      left(split_part(wi.email::text, '@', 1), 2),
      '***@',
      split_part(wi.email::text, '@', 2)
    ) as masked_email,
    case
      when wi.status = 'pending' and wi.expires_at <= now() then 'expired'
      when w.status <> 'active' then 'workspace_inactive'
      else wi.status
    end as status,
    wi.expires_at,
    (wi.status = 'pending' and wi.expires_at > now() and w.status = 'active') as is_valid
  from public.workspace_invitations wi
  join public.workspaces w on w.id = wi.workspace_id
  join public.roles r on r.id = wi.role_id
  where wi.token_hash = v_hash;
end;
$$;

revoke execute on function public.get_invitation_preview(text) from public;
grant execute on function public.get_invitation_preview(text) to anon, authenticated;

create or replace function public.accept_invitation(p_token text)
returns table (
  workspace_id uuid,
  workspace_slug text,
  workspace_name text,
  role_id uuid,
  role_name text,
  member_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_user_email text;
  v_email_confirmed_at timestamptz;
  v_hash bytea;
  v_inv public.workspace_invitations;
  v_ws public.workspaces;
  v_org_status text;
  v_role_name text;
  v_member_id uuid;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  select u.email, u.email_confirmed_at
    into v_user_email, v_email_confirmed_at
  from auth.users u
  where u.id = v_uid;

  if not found then
    raise exception 'user_not_found' using errcode = '42501';
  end if;

  if v_email_confirmed_at is null then
    raise exception 'email_not_confirmed' using errcode = '42501';
  end if;

  if length(trim(coalesce(p_token, ''))) < 16 then
    raise exception 'invalid_invitation_token' using errcode = 'P0002';
  end if;

  v_hash := extensions.digest(convert_to(trim(p_token), 'utf8'), 'sha256');

  select * into v_inv
  from public.workspace_invitations wi
  where wi.token_hash = v_hash
  for update;

  if not found then
    raise exception 'invalid_invitation_token' using errcode = 'P0002';
  end if;

  if v_inv.status = 'accepted' then
    raise exception 'invitation_already_used' using errcode = 'P0001';
  end if;

  if v_inv.status = 'revoked' then
    raise exception 'invitation_revoked' using errcode = 'P0001';
  end if;

  if v_inv.status = 'expired' or v_inv.expires_at <= now() then
    raise exception 'invitation_expired' using errcode = 'P0001';
  end if;

  if lower(coalesce(v_user_email, '')) <> lower(v_inv.email::text) then
    raise exception 'invitation_email_mismatch' using errcode = '42501';
  end if;

  select w.*, o.status
    into v_ws.id, v_ws.organization_id, v_ws.name, v_ws.slug, v_ws.status,
         v_ws.timezone, v_ws.country_code, v_ws.currency_code, v_ws.brand_color,
         v_ws.logo_path, v_ws.contact_phone_e164, v_ws.contact_email, v_ws.address,
         v_ws.suspended_at, v_ws.suspended_reason, v_ws.created_at, v_ws.updated_at,
         v_org_status
  from public.workspaces w
  join public.organizations o on o.id = w.organization_id
  where w.id = v_inv.workspace_id;

  if v_ws.status <> 'active' or v_org_status <> 'active' then
    raise exception 'workspace_not_active' using errcode = 'P0001';
  end if;

  select r.name into v_role_name from public.roles r where r.id = v_inv.role_id;

  insert into public.workspace_members (
    workspace_id,
    user_id,
    role_id,
    status,
    invited_by,
    joined_at,
    revoked_at,
    revoked_by
  ) values (
    v_inv.workspace_id,
    v_uid,
    v_inv.role_id,
    'active',
    v_inv.invited_by,
    now(),
    null,
    null
  )
  on conflict on constraint workspace_members_workspace_id_user_id_key do update
    set role_id = excluded.role_id,
        status = 'active',
        invited_by = excluded.invited_by,
        revoked_at = null,
        revoked_by = null,
        updated_at = now()
  returning id into v_member_id;

  update public.workspace_invitations
     set status = 'accepted',
         accepted_by = v_uid,
         accepted_at = now()
   where id = v_inv.id;

  perform private.write_audit_log(
    v_inv.workspace_id,
    v_uid,
    false,
    'invitation.accepted',
    'workspace_members',
    v_member_id::text,
    null,
    jsonb_build_object(
      'invitation_id', v_inv.id,
      'role_id', v_inv.role_id,
      'role_name', v_role_name
    )
  );

  return query
  select
    v_ws.id,
    v_ws.slug,
    v_ws.name,
    v_inv.role_id,
    v_role_name,
    v_member_id;
end;
$$;

revoke execute on function public.accept_invitation(text) from public, anon;
grant execute on function public.accept_invitation(text) to authenticated;

-- 3.8 Gestión de membresías y protección del último Owner ante concurrencia
create or replace function public.change_member_role(
  p_member_id uuid,
  p_new_role_id uuid
)
returns public.workspace_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_target public.workspace_members;
  v_old_role_key text;
  v_old_role_is_system boolean;
  v_new_role_key text;
  v_new_role_is_system boolean;
  v_new_role_ws uuid;
  v_active_owners integer;
begin
  v_uid := (select auth.uid());

  select * into v_target
  from public.workspace_members
  where id = p_member_id
  for update;

  if not found then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_target.workspace_id, 'members.manage');

  if v_target.user_id = v_uid then
    raise exception 'cannot_change_own_role' using errcode = '42501';
  end if;

  select r.key, r.is_system
    into v_old_role_key, v_old_role_is_system
  from public.roles r
  where r.id = v_target.role_id;

  select r.key, r.is_system, r.workspace_id
    into v_new_role_key, v_new_role_is_system, v_new_role_ws
  from public.roles r
  where r.id = p_new_role_id;

  if not found then
    raise exception 'role_not_found' using errcode = 'P0002';
  end if;

  if v_new_role_ws is not null and v_new_role_ws <> v_target.workspace_id then
    raise exception 'cross_workspace_role_forbidden' using errcode = '42501';
  end if;

  if not private.actor_dominates_member(v_target.workspace_id, v_target.id) then
    raise exception 'cannot_modify_superior_member' using errcode = '42501';
  end if;

  if (v_new_role_is_system and v_new_role_key = 'owner')
     and not private.actor_has_owner_role(v_target.workspace_id) then
    raise exception 'only_owner_can_assign_owner' using errcode = '42501';
  end if;

  if not private.role_permissions_subset_of_actor(v_target.workspace_id, p_new_role_id) then
    raise exception 'cannot_grant_higher_permissions' using errcode = '42501';
  end if;

  if v_target.status = 'active'
     and v_old_role_is_system and v_old_role_key = 'owner'
     and not (v_new_role_is_system and v_new_role_key = 'owner') then
    v_active_owners := private.lock_active_owners(v_target.workspace_id);
    if v_active_owners <= 1 then
      raise exception 'last_owner_protected' using errcode = 'P0001';
    end if;
  end if;

  update public.workspace_members
     set role_id = p_new_role_id
   where id = p_member_id
   returning * into v_target;

  perform private.write_audit_log(
    v_target.workspace_id,
    v_uid,
    false,
    'member.role_changed',
    'workspace_members',
    v_target.id::text,
    jsonb_build_object('role_key', v_old_role_key),
    jsonb_build_object('role_key', v_new_role_key, 'role_id', p_new_role_id)
  );

  return v_target;
end;
$$;

revoke execute on function public.change_member_role(uuid, uuid) from public, anon;
grant execute on function public.change_member_role(uuid, uuid) to authenticated;

create or replace function public.revoke_member(p_member_id uuid)
returns public.workspace_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_target public.workspace_members;
  v_role_key text;
  v_role_is_system boolean;
  v_active_owners integer;
begin
  v_uid := (select auth.uid());

  select * into v_target
  from public.workspace_members
  where id = p_member_id
  for update;

  if not found then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_target.workspace_id, 'members.manage');

  if v_target.user_id = v_uid then
    raise exception 'cannot_revoke_self_use_leave' using errcode = '42501';
  end if;

  if not private.actor_dominates_member(v_target.workspace_id, v_target.id) then
    raise exception 'cannot_modify_superior_member' using errcode = '42501';
  end if;

  if v_target.status = 'revoked' then
    return v_target;
  end if;

  select r.key, r.is_system
    into v_role_key, v_role_is_system
  from public.roles r
  where r.id = v_target.role_id;

  if v_target.status = 'active' and v_role_is_system and v_role_key = 'owner' then
    v_active_owners := private.lock_active_owners(v_target.workspace_id);
    if v_active_owners <= 1 then
      raise exception 'last_owner_protected' using errcode = 'P0001';
    end if;
  end if;

  update public.workspace_members
     set status = 'revoked',
         revoked_at = now(),
         revoked_by = v_uid
   where id = p_member_id
   returning * into v_target;

  perform private.write_audit_log(
    v_target.workspace_id,
    v_uid,
    false,
    'member.revoked',
    'workspace_members',
    v_target.id::text,
    jsonb_build_object('status', 'active', 'role_key', v_role_key),
    jsonb_build_object('status', 'revoked')
  );

  return v_target;
end;
$$;

revoke execute on function public.revoke_member(uuid) from public, anon;
grant execute on function public.revoke_member(uuid) to authenticated;

create or replace function public.reactivate_member(p_member_id uuid)
returns public.workspace_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_target public.workspace_members;
  v_prev_status text;
begin
  v_uid := (select auth.uid());

  select * into v_target
  from public.workspace_members
  where id = p_member_id
  for update;

  if not found then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_target.workspace_id, 'members.manage');

  if not private.actor_dominates_member(v_target.workspace_id, v_target.id) then
    raise exception 'cannot_modify_superior_member' using errcode = '42501';
  end if;

  v_prev_status := v_target.status;
  if v_prev_status = 'active' then
    return v_target;
  end if;

  update public.workspace_members
     set status = 'active',
         revoked_at = null,
         revoked_by = null
   where id = p_member_id
   returning * into v_target;

  perform private.write_audit_log(
    v_target.workspace_id,
    v_uid,
    false,
    'member.reactivated',
    'workspace_members',
    v_target.id::text,
    jsonb_build_object('status', v_prev_status),
    jsonb_build_object('status', 'active')
  );

  return v_target;
end;
$$;

revoke execute on function public.reactivate_member(uuid) from public, anon;
grant execute on function public.reactivate_member(uuid) to authenticated;

create or replace function public.transfer_ownership(
  p_workspace_id uuid,
  p_target_member_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_actor_member_id uuid;
  v_target public.workspace_members;
  v_owner_role_id uuid := '10000000-0000-4000-8000-000000000001'::uuid;
  v_admin_role_id uuid := '10000000-0000-4000-8000-000000000002'::uuid;
begin
  v_uid := (select auth.uid());
  perform private.assert_permission(p_workspace_id, 'workspace.ownership.transfer');

  perform private.lock_active_owners(p_workspace_id);

  select wm.id into v_actor_member_id
  from public.workspace_members wm
  where wm.workspace_id = p_workspace_id
    and wm.user_id = v_uid
    and wm.status = 'active'
  for update;

  select * into v_target
  from public.workspace_members wm
  where wm.id = p_target_member_id
    and wm.workspace_id = p_workspace_id
    and wm.status = 'active'
  for update;

  if not found then
    raise exception 'active_target_member_required' using errcode = 'P0002';
  end if;

  if v_target.user_id = v_uid then
    raise exception 'cannot_transfer_to_self' using errcode = 'P0001';
  end if;

  update public.workspace_members
     set role_id = v_owner_role_id
   where id = v_target.id;

  update public.workspace_members
     set role_id = v_admin_role_id
   where id = v_actor_member_id;

  perform private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'workspace.ownership_transferred',
    'workspace_members',
    v_target.id::text,
    jsonb_build_object('previous_owner_member_id', v_actor_member_id),
    jsonb_build_object('new_owner_member_id', v_target.id)
  );
end;
$$;

revoke execute on function public.transfer_ownership(uuid, uuid) from public, anon;
grant execute on function public.transfer_ownership(uuid, uuid) to authenticated;

create or replace function public.leave_workspace(p_workspace_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_member public.workspace_members;
  v_role_key text;
  v_role_is_system boolean;
  v_active_owners integer;
begin
  v_uid := (select auth.uid());
  perform private.assert_permission(p_workspace_id, 'workspace.read');

  select * into v_member
  from public.workspace_members wm
  where wm.workspace_id = p_workspace_id
    and wm.user_id = v_uid
    and wm.status = 'active'
  for update;

  if not found then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;

  select r.key, r.is_system
    into v_role_key, v_role_is_system
  from public.roles r
  where r.id = v_member.role_id;

  if v_role_is_system and v_role_key = 'owner' then
    v_active_owners := private.lock_active_owners(p_workspace_id);
    if v_active_owners <= 1 then
      raise exception 'last_owner_protected' using errcode = 'P0001';
    end if;
  end if;

  update public.workspace_members
     set status = 'revoked',
         revoked_at = now(),
         revoked_by = v_uid
   where id = v_member.id;

  perform private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'member.left',
    'workspace_members',
    v_member.id::text,
    jsonb_build_object('role_key', v_role_key),
    jsonb_build_object('status', 'revoked')
  );
end;
$$;

revoke execute on function public.leave_workspace(uuid) from public, anon;
grant execute on function public.leave_workspace(uuid) to authenticated;

-- 3.9 Roles personalizados por workspace (protegidos por roles.manage y anti-escalamiento)
create or replace function public.create_custom_role(
  p_workspace_id uuid,
  p_key text,
  p_name text,
  p_description text,
  p_permission_codes text[]
)
returns public.roles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_role public.roles;
  v_code text;
begin
  v_uid := (select auth.uid());
  perform private.assert_permission(p_workspace_id, 'roles.manage');

  if coalesce(array_length(p_permission_codes, 1), 0) = 0 then
    raise exception 'at_least_one_permission_required' using errcode = '22023';
  end if;

  -- Validar que todo permiso pertenezca al catálogo y el actor lo posea
  foreach v_code in array p_permission_codes loop
    if not exists (select 1 from public.permissions p where p.code = v_code) then
      raise exception 'unknown_permission: %', v_code using errcode = '22023';
    end if;
    if not private.has_permission(p_workspace_id, v_code) then
      raise exception 'cannot_grant_higher_permissions: %', v_code using errcode = '42501';
    end if;
  end loop;

  insert into public.roles (workspace_id, key, name, description, is_system)
  values (p_workspace_id, lower(trim(p_key)), trim(p_name), coalesce(trim(p_description), ''), false)
  returning * into v_role;

  insert into public.role_permissions (role_id, permission_code)
  select v_role.id, distinct_code
  from unnest(p_permission_codes) as distinct_code
  on conflict do nothing;

  perform private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'role.created',
    'roles',
    v_role.id::text,
    null,
    jsonb_build_object('key', v_role.key, 'name', v_role.name, 'permissions', p_permission_codes)
  );

  return v_role;
end;
$$;

revoke execute on function public.create_custom_role(uuid, text, text, text, text[]) from public, anon;
grant execute on function public.create_custom_role(uuid, text, text, text, text[]) to authenticated;

create or replace function public.update_custom_role_permissions(
  p_role_id uuid,
  p_permission_codes text[]
)
returns public.roles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_role public.roles;
  v_code text;
begin
  v_uid := (select auth.uid());

  select * into v_role
  from public.roles
  where id = p_role_id
  for update;

  if not found then
    raise exception 'role_not_found' using errcode = 'P0002';
  end if;

  if v_role.is_system or v_role.workspace_id is null then
    raise exception 'system_roles_are_immutable' using errcode = '42501';
  end if;

  perform private.assert_permission(v_role.workspace_id, 'roles.manage');

  if coalesce(array_length(p_permission_codes, 1), 0) = 0 then
    raise exception 'at_least_one_permission_required' using errcode = '22023';
  end if;

  foreach v_code in array p_permission_codes loop
    if not exists (select 1 from public.permissions p where p.code = v_code) then
      raise exception 'unknown_permission: %', v_code using errcode = '22023';
    end if;
    if not private.has_permission(v_role.workspace_id, v_code) then
      raise exception 'cannot_grant_higher_permissions: %', v_code using errcode = '42501';
    end if;
  end loop;

  delete from public.role_permissions where role_id = v_role.id;
  insert into public.role_permissions (role_id, permission_code)
  select v_role.id, distinct_code
  from unnest(p_permission_codes) as distinct_code
  on conflict do nothing;

  perform private.write_audit_log(
    v_role.workspace_id,
    v_uid,
    false,
    'role.permissions_updated',
    'roles',
    v_role.id::text,
    null,
    jsonb_build_object('key', v_role.key, 'permissions', p_permission_codes)
  );

  return v_role;
end;
$$;

revoke execute on function public.update_custom_role_permissions(uuid, text[]) from public, anon;
grant execute on function public.update_custom_role_permissions(uuid, text[]) to authenticated;

-- ============================================================================
-- 4. RPCs exclusivas de plataforma SUPERADMIN (exigen active platform_admins + aal2)
-- ============================================================================

create or replace function public.create_organization_with_workspace(
  p_org_display_name text,
  p_workspace_name text,
  p_workspace_slug text,
  p_owner_email text default null,
  p_idempotency_key text default null,
  p_timezone text default 'America/Argentina/Buenos_Aires',
  p_country_code text default 'AR',
  p_currency_code text default 'ARS'
)
returns table (
  organization_id uuid,
  workspace_id uuid,
  workspace_slug text,
  workspace_name text,
  invitation_id uuid,
  invite_email text,
  invite_token text,
  invite_expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_clean_slug text;
  v_clean_key text;
  v_org_id uuid;
  v_ws_id uuid;
  v_ws_name text;
  v_plan_id uuid;
  v_owner_role_id uuid := '10000000-0000-4000-8000-000000000001'::uuid;
  v_inv record;
begin
  v_uid := (select auth.uid());
  perform private.assert_platform_admin();

  v_clean_slug := lower(trim(coalesce(p_workspace_slug, '')));
  if v_clean_slug !~ '^[a-z0-9-]{3,48}$' then
    raise exception 'invalid_workspace_slug' using errcode = '22023';
  end if;

  v_clean_key := nullif(trim(coalesce(p_idempotency_key, '')), '');

  if v_clean_key is not null then
    select o.id, w.id, w.slug, w.name
      into v_org_id, v_ws_id, v_clean_slug, v_ws_name
    from public.organizations o
    join public.workspaces w on w.organization_id = o.id
    where o.idempotency_key = v_clean_key
    order by w.created_at asc
    limit 1;

    if found then
      return query
      select
        v_org_id,
        v_ws_id,
        v_clean_slug,
        v_ws_name,
        null::uuid,
        null::text,
        null::text,
        null::timestamptz;
      return;
    end if;
  end if;

  select p.id into v_plan_id
  from public.plans p
  where p.code = 'base'
  limit 1;

  if not found then
    raise exception 'base_plan_missing' using errcode = 'P0002';
  end if;

  insert into public.organizations (
    display_name,
    country_code,
    status,
    idempotency_key,
    created_by
  ) values (
    trim(p_org_display_name),
    upper(trim(coalesce(p_country_code, 'AR'))),
    'active',
    v_clean_key,
    v_uid
  )
  returning id into v_org_id;

  insert into public.organization_subscriptions (
    organization_id,
    plan_id,
    status
  ) values (
    v_org_id,
    v_plan_id,
    'active'
  );

  insert into public.workspaces (
    organization_id,
    name,
    slug,
    status,
    timezone,
    country_code,
    currency_code
  ) values (
    v_org_id,
    trim(p_workspace_name),
    v_clean_slug,
    'active',
    coalesce(nullif(trim(p_timezone), ''), 'America/Argentina/Buenos_Aires'),
    upper(trim(coalesce(p_country_code, 'AR'))),
    upper(trim(coalesce(p_currency_code, 'ARS')))
  )
  returning id, name into v_ws_id, v_ws_name;

  insert into public.workspace_settings (workspace_id)
  values (v_ws_id);

  perform private.write_audit_log(
    null,
    v_uid,
    true,
    'platform.workspace_created',
    'workspaces',
    v_ws_id::text,
    null,
    jsonb_build_object(
      'organization_id', v_org_id,
      'organization_name', trim(p_org_display_name),
      'workspace_slug', v_clean_slug,
      'workspace_name', v_ws_name
    )
  );

  if nullif(trim(coalesce(p_owner_email, '')), '') is not null then
    select * into v_inv
    from private.insert_invitation_internal(
      v_ws_id,
      p_owner_email,
      v_owner_role_id,
      7,
      v_uid
    );

    perform private.write_audit_log(
      null,
      v_uid,
      true,
      'platform.owner_invited',
      'workspace_invitations',
      v_inv.invitation_id::text,
      null,
      jsonb_build_object(
        'workspace_id', v_ws_id,
        'email', v_inv.email,
        'expires_at', v_inv.expires_at
      )
    );

    return query
    select
      v_org_id,
      v_ws_id,
      v_clean_slug,
      v_ws_name,
      v_inv.invitation_id,
      v_inv.email,
      v_inv.token,
      v_inv.expires_at;
    return;
  end if;

  return query
  select
    v_org_id,
    v_ws_id,
    v_clean_slug,
    v_ws_name,
    null::uuid,
    null::text,
    null::text,
    null::timestamptz;
end;
$$;

revoke execute on function public.create_organization_with_workspace(text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.create_organization_with_workspace(text, text, text, text, text, text, text, text) to authenticated;

create or replace function public.platform_invite_owner(
  p_workspace_id uuid,
  p_email text,
  p_expires_in_days integer default 7
)
returns table (
  invitation_id uuid,
  workspace_id uuid,
  workspace_name text,
  role_id uuid,
  role_name text,
  email text,
  token text,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_owner_role_id uuid := '10000000-0000-4000-8000-000000000001'::uuid;
  v_rec record;
begin
  v_uid := (select auth.uid());
  perform private.assert_platform_admin();

  select * into v_rec
  from private.insert_invitation_internal(
    p_workspace_id,
    p_email,
    v_owner_role_id,
    p_expires_in_days,
    v_uid
  );

  perform private.write_audit_log(
    null,
    v_uid,
    true,
    'platform.owner_invited',
    'workspace_invitations',
    v_rec.invitation_id::text,
    null,
    jsonb_build_object(
      'workspace_id', v_rec.workspace_id,
      'email', v_rec.email,
      'expires_at', v_rec.expires_at
    )
  );

  return query
  select
    v_rec.invitation_id,
    v_rec.workspace_id,
    v_rec.workspace_name,
    v_rec.role_id,
    v_rec.role_name,
    v_rec.email,
    v_rec.token,
    v_rec.expires_at;
end;
$$;

revoke execute on function public.platform_invite_owner(uuid, text, integer) from public, anon;
grant execute on function public.platform_invite_owner(uuid, text, integer) to authenticated;

create or replace function public.suspend_workspace(
  p_workspace_id uuid,
  p_reason text
)
returns public.workspaces
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_ws public.workspaces;
begin
  v_uid := (select auth.uid());
  perform private.assert_platform_admin();

  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'suspension_reason_required' using errcode = '22023';
  end if;

  select * into v_ws
  from public.workspaces
  where id = p_workspace_id
  for update;

  if not found then
    raise exception 'workspace_not_found' using errcode = 'P0002';
  end if;

  update public.workspaces
     set status = 'suspended',
         suspended_at = now(),
         suspended_reason = trim(p_reason)
   where id = p_workspace_id
   returning * into v_ws;

  perform private.write_audit_log(
    null,
    v_uid,
    true,
    'platform.workspace_suspended',
    'workspaces',
    v_ws.id::text,
    jsonb_build_object('status', 'active'),
    jsonb_build_object('status', 'suspended', 'reason', trim(p_reason))
  );

  return v_ws;
end;
$$;

revoke execute on function public.suspend_workspace(uuid, text) from public, anon;
grant execute on function public.suspend_workspace(uuid, text) to authenticated;

create or replace function public.reactivate_workspace(p_workspace_id uuid)
returns public.workspaces
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_ws public.workspaces;
  v_prev_status text;
begin
  v_uid := (select auth.uid());
  perform private.assert_platform_admin();

  select * into v_ws
  from public.workspaces
  where id = p_workspace_id
  for update;

  if not found then
    raise exception 'workspace_not_found' using errcode = 'P0002';
  end if;

  v_prev_status := v_ws.status;

  update public.workspaces
     set status = 'active',
         suspended_at = null,
         suspended_reason = null
   where id = p_workspace_id
   returning * into v_ws;

  perform private.write_audit_log(
    null,
    v_uid,
    true,
    'platform.workspace_reactivated',
    'workspaces',
    v_ws.id::text,
    jsonb_build_object('status', v_prev_status),
    jsonb_build_object('status', 'active')
  );

  return v_ws;
end;
$$;

revoke execute on function public.reactivate_workspace(uuid) from public, anon;
grant execute on function public.reactivate_workspace(uuid) to authenticated;

-- D-09: Solo información administrativa y métricas agregadas (sin impersonación ni datos operativos)
create or replace function public.platform_list_workspaces()
returns table (
  workspace_id uuid,
  organization_id uuid,
  organization_name text,
  organization_status text,
  name text,
  slug text,
  status text,
  timezone text,
  currency_code text,
  active_members_count bigint,
  pending_invitations_count bigint,
  created_at timestamptz,
  suspended_at timestamptz,
  suspended_reason text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_platform_admin();

  return query
  select
    w.id as workspace_id,
    o.id as organization_id,
    o.display_name as organization_name,
    o.status as organization_status,
    w.name,
    w.slug,
    w.status,
    w.timezone,
    w.currency_code,
    (
      select count(*)
      from public.workspace_members wm
      where wm.workspace_id = w.id and wm.status = 'active'
    ) as active_members_count,
    (
      select count(*)
      from public.workspace_invitations wi
      where wi.workspace_id = w.id
        and wi.status = 'pending'
        and wi.expires_at > now()
    ) as pending_invitations_count,
    w.created_at,
    w.suspended_at,
    w.suspended_reason
  from public.workspaces w
  join public.organizations o on o.id = w.organization_id
  order by w.created_at desc;
end;
$$;

revoke execute on function public.platform_list_workspaces() from public, anon;
grant execute on function public.platform_list_workspaces() to authenticated;

create or replace function public.platform_metrics()
returns table (
  total_organizations bigint,
  total_workspaces bigint,
  active_workspaces bigint,
  suspended_workspaces bigint,
  total_active_members bigint,
  pending_invitations bigint,
  audit_retention_days integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_platform_admin();

  return query
  select
    (select count(*) from public.organizations),
    (select count(*) from public.workspaces),
    (select count(*) from public.workspaces where status = 'active'),
    (select count(*) from public.workspaces where status = 'suspended'),
    (select count(*) from public.workspace_members where status = 'active'),
    (select count(*) from public.workspace_invitations where status = 'pending' and expires_at > now()),
    coalesce(
      (
        select (ps.value ->> 'retention_days')::integer
        from public.platform_settings ps
        where ps.key = 'audit_retention'
      ),
      365
    );
end;
$$;

revoke execute on function public.platform_metrics() from public, anon;
grant execute on function public.platform_metrics() to authenticated;

create or replace function public.platform_update_audit_retention(p_retention_days integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_days integer;
  v_new jsonb;
begin
  v_uid := (select auth.uid());
  perform private.assert_platform_admin();

  if p_retention_days < 30 or p_retention_days > 3650 then
    raise exception 'retention_days_out_of_range' using errcode = '22023';
  end if;

  v_days := p_retention_days;
  v_new := jsonb_build_object(
    'retention_days', v_days,
    'pii_redaction', true,
    'configurable', true
  );

  insert into public.platform_settings (key, value, updated_by)
  values ('audit_retention', v_new, v_uid)
  on conflict (key) do update
    set value = excluded.value,
        updated_by = excluded.updated_by,
        updated_at = now();

  perform private.write_audit_log(
    null,
    v_uid,
    true,
    'platform.audit_retention_updated',
    'platform_settings',
    'audit_retention',
    null,
    v_new
  );

  return v_new;
end;
$$;

revoke execute on function public.platform_update_audit_retention(integer) from public, anon;
grant execute on function public.platform_update_audit_retention(integer) to authenticated;

create or replace function public.grant_platform_admin(p_user_id uuid, p_note text default null)
returns public.platform_admins
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_row public.platform_admins;
begin
  v_uid := (select auth.uid());
  perform private.assert_platform_admin();

  insert into public.platform_admins (user_id, granted_by, granted_at, revoked_at, note)
  values (p_user_id, v_uid, now(), null, nullif(trim(coalesce(p_note, '')), ''))
  on conflict (user_id) do update
    set granted_by = excluded.granted_by,
        granted_at = now(),
        revoked_at = null,
        note = coalesce(excluded.note, public.platform_admins.note)
  returning * into v_row;

  perform private.write_audit_log(
    null,
    v_uid,
    true,
    'platform.admin_granted',
    'platform_admins',
    p_user_id::text,
    null,
    jsonb_build_object('user_id', p_user_id)
  );

  return v_row;
end;
$$;

revoke execute on function public.grant_platform_admin(uuid, text) from public, anon;
grant execute on function public.grant_platform_admin(uuid, text) to authenticated;

create or replace function public.revoke_platform_admin(p_user_id uuid)
returns public.platform_admins
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_active_count integer;
  v_row public.platform_admins;
begin
  v_uid := (select auth.uid());
  perform private.assert_platform_admin();

  select count(*) into v_active_count
  from public.platform_admins
  where revoked_at is null;

  if v_active_count <= 1 then
    raise exception 'last_platform_admin_protected' using errcode = 'P0001';
  end if;

  update public.platform_admins
     set revoked_at = now()
   where user_id = p_user_id
     and revoked_at is null
   returning * into v_row;

  if not found then
    raise exception 'platform_admin_not_found' using errcode = 'P0002';
  end if;

  perform private.write_audit_log(
    null,
    v_uid,
    true,
    'platform.admin_revoked',
    'platform_admins',
    p_user_id::text,
    jsonb_build_object('revoked_at', null),
    jsonb_build_object('revoked_at', v_row.revoked_at)
  );

  return v_row;
end;
$$;

revoke execute on function public.revoke_platform_admin(uuid) from public, anon;
grant execute on function public.revoke_platform_admin(uuid) to authenticated;
