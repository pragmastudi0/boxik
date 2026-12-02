-- Fase 2: Esquema multi-workspace, identidad, RBAC, invitaciones y auditoría.
-- No modifica la migración previa; todas las tablas expuestas viven en public con RLS forzado en migración 000004.

-- 1. Perfiles de usuario (1:1 con auth.users)
create table public.user_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email extensions.citext,
  full_name text not null default '',
  phone_e164 text check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  avatar_path text,
  locale text not null default 'es-AR',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_user_profiles_set_updated_at
  before update on public.user_profiles
  for each row execute function private.set_updated_at();

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_profiles (id, email, full_name)
  values (
    new.id,
    new.email::extensions.citext,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = case
          when coalesce(public.user_profiles.full_name, '') = '' then excluded.full_name
          else public.user_profiles.full_name
        end,
        updated_at = now();
  return new;
end;
$$;

revoke execute on function private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert or update of email on auth.users
  for each row execute function private.handle_new_user();

-- 2. Administradores de plataforma (SUPERADMIN de PRAGMA)
create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  granted_by uuid references auth.users (id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  note text
);

-- 3. Configuración global de plataforma (incluye retención de auditoría D-10)
create table public.platform_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create trigger trg_platform_settings_set_updated_at
  before update on public.platform_settings
  for each row execute function private.set_updated_at();

-- 4. Catálogo de módulos/límites y planes (preparación SaaS comercial)
create table public.features (
  code text primary key,
  name text not null,
  kind text not null check (kind in ('module', 'limit')),
  description text not null default '',
  created_at timestamptz not null default now()
);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_plans_set_updated_at
  before update on public.plans
  for each row execute function private.set_updated_at();

create table public.plan_features (
  plan_id uuid not null references public.plans (id) on delete cascade,
  feature_code text not null references public.features (code) on delete cascade,
  enabled boolean not null default true,
  limit_value integer check (limit_value is null or limit_value >= 0),
  primary key (plan_id, feature_code)
);

-- 5. Organizaciones y suscripciones base
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (length(trim(display_name)) between 2 and 120),
  legal_name text,
  tax_id text,
  country_code text not null default 'AR' check (country_code ~ '^[A-Z]{2}$'),
  status text not null default 'active' check (status in ('active', 'suspended', 'archived')),
  idempotency_key text unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_organizations_set_updated_at
  before update on public.organizations
  for each row execute function private.set_updated_at();

create table public.organization_subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  plan_id uuid not null references public.plans (id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'trialing', 'past_due', 'cancelled', 'expired')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index idx_org_subscriptions_one_current
  on public.organization_subscriptions (organization_id)
  where status in ('active', 'trialing');

create trigger trg_org_subscriptions_set_updated_at
  before update on public.organization_subscriptions
  for each row execute function private.set_updated_at();

-- 6. Workspaces (frontera de aislamiento multi-tenant)
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  name text not null check (length(trim(name)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,48}$'),
  status text not null default 'active' check (status in ('active', 'suspended', 'archived')),
  timezone text not null default 'America/Argentina/Buenos_Aires',
  country_code text not null default 'AR' check (country_code ~ '^[A-Z]{2}$'),
  currency_code text not null default 'ARS' check (currency_code ~ '^[A-Z]{3}$'),
  brand_color text not null default '#FF5A1F' check (brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  logo_path text,
  contact_phone_e164 text check (contact_phone_e164 is null or contact_phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  contact_email extensions.citext,
  address text,
  suspended_at timestamptz,
  suspended_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_workspaces_organization_id on public.workspaces (organization_id);
create index idx_workspaces_status on public.workspaces (status);

create trigger trg_workspaces_set_updated_at
  before update on public.workspaces
  for each row execute function private.set_updated_at();

-- 7. Configuración inicial 1:1 del workspace y overrides de features
create table public.workspace_settings (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  slot_minutes integer not null default 15 check (slot_minutes in (10, 15, 20, 30, 60)),
  crm_recent_max_days integer not null default 30,
  crm_recover_max_days integer not null default 60,
  crm_inactive_max_days integer not null default 90,
  allow_walk_ins boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    crm_recent_max_days > 0
    and crm_recent_max_days < crm_recover_max_days
    and crm_recover_max_days < crm_inactive_max_days
  )
);

create trigger trg_workspace_settings_set_updated_at
  before update on public.workspace_settings
  for each row execute function private.set_updated_at();

create trigger trg_workspace_settings_immutable_ws
  before update on public.workspace_settings
  for each row execute function private.prevent_workspace_change();

create table public.workspace_feature_overrides (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  feature_code text not null references public.features (code) on delete cascade,
  enabled boolean not null,
  limit_value integer check (limit_value is null or limit_value >= 0),
  set_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, feature_code)
);

create trigger trg_workspace_feature_overrides_set_updated_at
  before update on public.workspace_feature_overrides
  for each row execute function private.set_updated_at();

create trigger trg_workspace_feature_overrides_immutable_ws
  before update on public.workspace_feature_overrides
  for each row execute function private.prevent_workspace_change();

-- 8. RBAC: permisos, roles y asignaciones
create table public.permissions (
  code text primary key,
  module_code text not null references public.features (code) on delete restrict,
  description text not null,
  scope text not null default 'workspace' check (scope in ('workspace', 'assigned'))
);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_]{2,48}$'),
  name text not null check (length(trim(name)) between 2 and 80),
  description text not null default '',
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (is_system = true and workspace_id is null)
    or (is_system = false and workspace_id is not null)
  ),
  unique (workspace_id, id)
);

create unique index idx_roles_system_key on public.roles (key) where workspace_id is null;
create unique index idx_roles_workspace_key on public.roles (workspace_id, key) where workspace_id is not null;

create trigger trg_roles_set_updated_at
  before update on public.roles
  for each row execute function private.set_updated_at();

create trigger trg_roles_immutable_ws
  before update on public.roles
  for each row execute function private.prevent_workspace_change();

create or replace function private.protect_system_roles()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.is_system then
    raise exception 'system roles are immutable' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke execute on function private.protect_system_roles() from public, anon, authenticated;

create trigger trg_roles_protect_system
  before update or delete on public.roles
  for each row execute function private.protect_system_roles();

create table public.role_permissions (
  role_id uuid not null references public.roles (id) on delete cascade,
  permission_code text not null references public.permissions (code) on delete cascade,
  primary key (role_id, permission_code)
);

create index idx_role_permissions_code on public.role_permissions (role_id, permission_code);

create or replace function private.protect_system_role_permissions()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_role_id uuid;
  v_is_system boolean;
begin
  v_role_id := coalesce(new.role_id, old.role_id);
  select r.is_system into v_is_system from public.roles r where r.id = v_role_id;
  if coalesce(v_is_system, false) then
    raise exception 'system role permissions are immutable' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke execute on function private.protect_system_role_permissions() from public, anon, authenticated;

create trigger trg_role_permissions_protect_system
  before update or delete on public.role_permissions
  for each row execute function private.protect_system_role_permissions();

-- 9. Membresías e invitaciones
create or replace function private.validate_role_belongs_to_workspace()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_role_ws uuid;
begin
  select r.workspace_id into v_role_ws from public.roles r where r.id = new.role_id;
  if not found then
    raise exception 'invalid role' using errcode = '23503';
  end if;
  if v_role_ws is not null and v_role_ws <> new.workspace_id then
    raise exception 'cross-workspace role assignment forbidden' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function private.validate_role_belongs_to_workspace() from public, anon, authenticated;

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role_id uuid not null references public.roles (id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'suspended', 'revoked')),
  invited_by uuid references auth.users (id) on delete set null,
  joined_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, user_id),
  unique (workspace_id, id)
);

create index idx_workspace_members_active_lookup
  on public.workspace_members (user_id, workspace_id)
  where status = 'active';

create index idx_workspace_members_ws_role
  on public.workspace_members (workspace_id, role_id)
  where status = 'active';

create trigger trg_workspace_members_set_updated_at
  before update on public.workspace_members
  for each row execute function private.set_updated_at();

create trigger trg_workspace_members_immutable_ws
  before update on public.workspace_members
  for each row execute function private.prevent_workspace_change();

create trigger trg_workspace_members_role_scope
  before insert or update of role_id, workspace_id on public.workspace_members
  for each row execute function private.validate_role_belongs_to_workspace();

create table public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  email extensions.citext not null,
  role_id uuid not null references public.roles (id) on delete restrict,
  token_hash bytea not null unique,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
  expires_at timestamptz not null,
  invited_by uuid not null references auth.users (id) on delete restrict,
  accepted_by uuid references auth.users (id) on delete set null,
  accepted_at timestamptz,
  revoked_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create unique index idx_workspace_invitations_one_pending
  on public.workspace_invitations (workspace_id, email)
  where status = 'pending';

create index idx_workspace_invitations_ws_status
  on public.workspace_invitations (workspace_id, status, expires_at);

create trigger trg_workspace_invitations_set_updated_at
  before update on public.workspace_invitations
  for each row execute function private.set_updated_at();

create trigger trg_workspace_invitations_immutable_ws
  before update on public.workspace_invitations
  for each row execute function private.prevent_workspace_change();

create trigger trg_workspace_invitations_role_scope
  before insert or update of role_id, workspace_id on public.workspace_invitations
  for each row execute function private.validate_role_belongs_to_workspace();

-- 10. Auditoría append-only
create table public.audit_logs (
  id bigint generated always as identity primary key,
  workspace_id uuid references public.workspaces (id) on delete set null,
  actor_user_id uuid references auth.users (id) on delete set null,
  actor_is_platform_admin boolean not null default false,
  action text not null,
  entity_type text not null,
  entity_id text,
  before jsonb,
  after jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index idx_audit_logs_ws_created_at on public.audit_logs (workspace_id, created_at desc);
create index idx_audit_logs_entity on public.audit_logs (entity_type, entity_id);
create index idx_audit_logs_created_at on public.audit_logs (created_at desc);

create or replace function private.prevent_audit_log_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_logs is append-only' using errcode = '42501';
end;
$$;

revoke execute on function private.prevent_audit_log_mutation() from public, anon, authenticated;

create trigger trg_audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function private.prevent_audit_log_mutation();

-- 11. Bucket privado de activos por workspace
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'workspace-assets',
  'workspace-assets',
  false,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;
