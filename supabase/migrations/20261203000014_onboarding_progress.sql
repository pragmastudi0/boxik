-- Onboarding: progreso de recorridos guiados por usuario y estado de puesta en marcha del lavadero.
-- El progreso es del usuario dentro de su contexto (workspace o consola de plataforma, workspace_id null).
-- La puesta en marcha se calcula siempre con datos reales del workspace: no se guarda ni se simula.

create table boxik.onboarding_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid references boxik.workspaces (id) on delete cascade,
  tour_id text not null check (tour_id ~ '^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$' and length(tour_id) <= 64),
  tour_version integer not null check (tour_version between 1 and 1000),
  status text not null check (status in ('in_progress', 'completed', 'skipped')),
  last_step_id text check (last_step_id is null or (last_step_id ~ '^[a-z0-9][a-z0-9.-]*$' and length(last_step_id) <= 64)),
  last_step_index integer not null default 0 check (last_step_index between 0 and 200),
  collapsed boolean not null default false,
  started_at timestamptz,
  completed_at timestamptz,
  skipped_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- La consola de plataforma no se mezcla con los recorridos operativos
  constraint onboarding_progress_context check ((workspace_id is null) = (tour_id like 'platform.%')),
  constraint onboarding_progress_unique unique nulls not distinct (user_id, workspace_id, tour_id)
);

create index onboarding_progress_workspace_idx on boxik.onboarding_progress (workspace_id);

create trigger trg_onboarding_progress_set_updated_at
  before update on boxik.onboarding_progress
  for each row execute function boxik_private.set_updated_at();

create trigger trg_onboarding_progress_immutable_ws
  before update on boxik.onboarding_progress
  for each row execute function boxik_private.prevent_workspace_change();

alter table boxik.onboarding_progress enable row level security;
alter table boxik.onboarding_progress force row level security;
revoke all on table boxik.onboarding_progress from public, anon, authenticated;

-- Solo lectura directa, y solo de lo propio: membresía activa en workspace activo, o SUPERADMIN aal2.
-- Las escrituras pasan por boxik.save_onboarding_progress.
grant select on boxik.onboarding_progress to authenticated;

create policy onboarding_progress_select_own on boxik.onboarding_progress
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and (
      (workspace_id is null and boxik_private.is_platform_admin())
      or workspace_id in (select boxik_private.workspaces_with_permission('workspace.read'))
    )
  );

create or replace function boxik.save_onboarding_progress(
  p_workspace_id uuid,
  p_tour_id text,
  p_tour_version integer,
  p_status text,
  p_step_id text default null,
  p_step_index integer default 0,
  p_collapsed boolean default null
)
returns boxik.onboarding_progress
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row boxik.onboarding_progress;
begin
  if v_uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  if p_workspace_id is null then
    perform boxik_private.assert_platform_admin();
    if p_tour_id is null or p_tour_id not like 'platform.%' then
      raise exception 'onboarding_invalid_tour' using errcode = '22023';
    end if;
  else
    -- Valida membresía activa, workspace y organización activos
    perform boxik_private.assert_permission(p_workspace_id, 'workspace.read');
    if p_tour_id is null or p_tour_id like 'platform.%' then
      raise exception 'onboarding_invalid_tour' using errcode = '22023';
    end if;
  end if;

  if p_status is null or p_status not in ('in_progress', 'completed', 'skipped') then
    raise exception 'onboarding_invalid_status' using errcode = '22023';
  end if;

  insert into boxik.onboarding_progress as op (
    user_id, workspace_id, tour_id, tour_version, status, last_step_id, last_step_index, collapsed,
    started_at, completed_at, skipped_at
  )
  values (
    v_uid, p_workspace_id, p_tour_id, p_tour_version, p_status, p_step_id, coalesce(p_step_index, 0),
    coalesce(p_collapsed, false),
    case when p_status = 'in_progress' then now() end,
    case when p_status = 'completed' then now() end,
    case when p_status = 'skipped' then now() end
  )
  on conflict on constraint onboarding_progress_unique do update
    set tour_version = excluded.tour_version,
        status = excluded.status,
        last_step_id = excluded.last_step_id,
        last_step_index = excluded.last_step_index,
        collapsed = coalesce(p_collapsed, op.collapsed),
        -- Reiniciar un recorrido terminado u omitido abre un nuevo intento
        started_at = case
          when excluded.status = 'in_progress' and (op.status <> 'in_progress' or op.started_at is null) then now()
          else op.started_at
        end,
        completed_at = case when excluded.status = 'completed' then now() else op.completed_at end,
        skipped_at = case
          when excluded.status = 'skipped' then now()
          when excluded.status = 'in_progress' then null
          else op.skipped_at
        end
  returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function boxik.save_onboarding_progress(uuid, text, integer, text, text, integer, boolean) from public, anon;
grant execute on function boxik.save_onboarding_progress(uuid, text, integer, text, text, integer, boolean) to authenticated;

-- Puesta en marcha del lavadero: solo indicadores booleanos, sin datos personales ni importes.
create or replace function boxik.get_workspace_setup_status(p_workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ws boxik.workspaces;
begin
  perform boxik_private.assert_permission(p_workspace_id, 'workspace.settings.manage');

  select * into v_ws from boxik.workspaces w where w.id = p_workspace_id;

  return jsonb_build_object(
    'business_profile',
      coalesce(length(trim(v_ws.address)), 0) > 0 and v_ws.contact_phone_e164 is not null,
    'business_hours', exists (
      select 1 from boxik.business_hours bh where bh.workspace_id = p_workspace_id and not bh.is_closed
    ),
    'boxes', exists (
      select 1 from boxik.boxes b where b.workspace_id = p_workspace_id and b.is_active
    ),
    'services', exists (
      select 1 from boxik.services s where s.workspace_id = p_workspace_id and s.is_active
    ),
    -- Los medios de pago se crean de fábrica: cuentan como revisados si se editó alguno o ya se usaron
    'payment_methods', exists (
      select 1 from boxik.payment_methods pm
      where pm.workspace_id = p_workspace_id and pm.updated_at > pm.created_at
    ) or exists (
      select 1 from boxik.payments p where p.workspace_id = p_workspace_id
    ),
    'cash', exists (
      select 1 from boxik.cash_sessions cs where cs.workspace_id = p_workspace_id
    ),
    'employees', exists (
      select 1 from boxik.employees e where e.workspace_id = p_workspace_id and e.is_active
    ),
    'team', (
      select count(*) from boxik.workspace_members wm
      where wm.workspace_id = p_workspace_id and wm.status = 'active'
    ) > 1 or exists (
      select 1 from boxik.workspace_invitations wi
      where wi.workspace_id = p_workspace_id and wi.status = 'pending' and wi.expires_at > now()
    ),
    'customers', exists (
      select 1 from boxik.customers c where c.workspace_id = p_workspace_id
    ),
    'appointments', exists (
      select 1 from boxik.appointments a where a.workspace_id = p_workspace_id
    )
  );
end;
$$;

revoke execute on function boxik.get_workspace_setup_status(uuid) from public, anon;
grant execute on function boxik.get_workspace_setup_status(uuid) to authenticated;
