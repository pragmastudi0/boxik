-- Migración incremental 000006 (Fase 2):
-- 1. Corrige dominancia de roles para que Owner/Admin dominen a Operator (jobs.read_assigned) sin permitir escalamiento.
-- 2. Corrige overwrite a NULL en create_organization_with_workspace cuando idempotency_key no existe aún.
-- 3. Serializa determinísticamente el bloqueo de Owners activos en revoke_member y change_member_role sin deadlocks.
-- 4. Restaura privilegios de service_role en tablas/secuencias de public para operaciones backend/Edge Functions.

-- 1. Dominancia y subconjunto de permisos (Operator tiene jobs.read_assigned acotado, cubierto por agenda.read u Owner)
create or replace function private.role_permissions_subset_of_actor(p_workspace_id uuid, p_target_role_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    private.actor_has_owner_role(p_workspace_id)
    or not exists (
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
            and (
              actor_rp.permission_code = target_rp.permission_code
              or (
                target_rp.permission_code = 'jobs.read_assigned'
                and actor_rp.permission_code = 'agenda.read'
              )
            )
        )
    );
$$;

revoke execute on function private.role_permissions_subset_of_actor(uuid, uuid) from public, anon, authenticated;

-- 2. Bloqueo determinístico en change_member_role y revoke_member (evita deadlocks y protege último Owner)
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
  v_ws_id uuid;
  v_target public.workspace_members;
  v_old_role_key text;
  v_old_role_is_system boolean;
  v_new_role_key text;
  v_new_role_is_system boolean;
  v_new_role_ws uuid;
  v_active_owners integer;
begin
  v_uid := (select auth.uid());

  select wm.workspace_id into v_ws_id
  from public.workspace_members wm
  where wm.id = p_member_id;

  if not found then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_ws_id, 'members.manage');

  -- Serializa primero sobre la fila de Owners activos del workspace
  v_active_owners := private.lock_active_owners(v_ws_id);

  select * into v_target
  from public.workspace_members
  where id = p_member_id
  for update;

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

create or replace function public.revoke_member(p_member_id uuid)
returns public.workspace_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_ws_id uuid;
  v_target public.workspace_members;
  v_role_key text;
  v_role_is_system boolean;
  v_active_owners integer;
begin
  v_uid := (select auth.uid());

  select wm.workspace_id into v_ws_id
  from public.workspace_members wm
  where wm.id = p_member_id;

  if not found then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;

  -- Serializa primero sobre la fila de Owners activos del workspace (y revalida permiso tras adquirir bloqueo)
  v_active_owners := private.lock_active_owners(v_ws_id);
  perform private.assert_permission(v_ws_id, 'members.manage');

  select * into v_target
  from public.workspace_members
  where id = p_member_id
  for update;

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

-- 3. Fix idempotency SELECT INTO en create_organization_with_workspace (no pisar v_clean_slug con NULL)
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
  v_existing_slug text;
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
      into v_org_id, v_ws_id, v_existing_slug, v_ws_name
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
        v_existing_slug,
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

-- 4. Restaurar privilegios para service_role (usado únicamente en backend/Edge Functions/fixtures)
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
