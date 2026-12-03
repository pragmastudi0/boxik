-- D-16: retención efectiva de la auditoría operativa. El mecanismo nace DESACTIVADO (purge_enabled = false).

-- Clasificación explícita por acción. Una acción que no figura acá nunca se elimina.
create table private.audit_action_policies (
  action text primary key,
  category text not null check (category in ('operational', 'financial', 'protected'))
);
insert into private.audit_action_policies (action, category) values
  ('appointment.rescheduled', 'operational'),
  ('appointment.status_changed', 'operational'),
  ('appointment.employee_assigned', 'operational'),
  ('appointment.employee_unassigned', 'operational'),
  ('appointment.off_hours_authorized', 'operational'),
  ('customer.archived', 'operational'),
  ('vehicle.archived', 'operational'),
  ('crm.followup_opened', 'operational'),
  ('crm.followup_rescheduled', 'operational'),
  ('crm.followup_status_changed', 'operational'),
  ('employee.member_linked', 'operational'),
  ('workspace_settings.updated', 'operational'),
  ('workspace.settings_updated', 'operational'),
  -- Fijan o cambian importes
  ('appointment.created', 'financial'),
  ('appointment.details_updated', 'financial'),
  ('payment.recorded', 'financial'),
  ('payment.refund_recorded', 'financial'),
  ('payment.voided', 'financial'),
  ('payment.correction_recorded', 'financial'),
  ('expense.recorded', 'financial'),
  ('expense.voided', 'financial'),
  ('expense.correction_recorded', 'financial'),
  ('cash_movement.recorded', 'financial'),
  ('cash_movement.voided', 'financial'),
  ('cash_movement.correction_recorded', 'financial'),
  ('cash_session.opened', 'financial'),
  ('cash_session.closed', 'financial'),
  -- Privacidad y titularidad
  ('customer.anonymized', 'protected'),
  ('vehicle.owner_transferred', 'protected'),
  ('workspace.owner_export', 'protected');

-- Retención legal por incidente o investigación. workspace_id null = toda la plataforma.
create table private.audit_legal_holds (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete restrict,
  reason text not null check (length(trim(reason)) >= 3),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  released_by uuid references auth.users (id) on delete set null,
  released_at timestamptz
);

create table private.audit_retention_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  source text not null check (source in ('manual', 'schedule')),
  actor_user_id uuid references auth.users (id) on delete set null,
  status text not null check (status in ('completed', 'skipped', 'failed')),
  detail text,
  retention_days integer,
  cutoff timestamptz,
  batch_size integer,
  deleted_count integer not null default 0,
  remaining_count bigint,
  deleted_by_workspace jsonb not null default '{}'::jsonb
);

alter table private.audit_action_policies enable row level security;
alter table private.audit_legal_holds enable row level security;
alter table private.audit_retention_runs enable row level security;
revoke all on private.audit_action_policies, private.audit_legal_holds, private.audit_retention_runs
  from public, anon, authenticated, service_role;

-- El trigger de fila no cubre TRUNCATE
revoke update, delete, truncate on public.audit_logs from service_role;

-- Plazo inicial: 24 meses (731 días cubre el año bisiesto). Solo si nadie lo configuró a mano.
insert into public.platform_settings (key, value)
values ('audit_retention', '{"retention_days": 731, "pii_redaction": true, "configurable": true, "purge_enabled": false}')
on conflict (key) do update
  set value = public.platform_settings.value
    || case when public.platform_settings.updated_by is null then '{"retention_days": 731}'::jsonb else '{}'::jsonb end
    || '{"purge_enabled": false}'::jsonb;

create or replace function private.prevent_audit_log_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and private.privileged_op(tg_relid, 'audit_retention') then
    return old;
  end if;
  if tg_op = 'UPDATE'
     and private.privileged_op(tg_relid, 'redaction')
     and (to_jsonb(new) - array['before', 'after', 'metadata'])
       = (to_jsonb(old) - array['before', 'after', 'metadata']) then
    return new;
  end if;
  raise exception 'audit_logs is append-only' using errcode = '42501';
end;
$$;

-- Criterio único de elegibilidad, compartido por la simulación y la ejecución.
create or replace function private.audit_purge_candidates(p_cutoff timestamptz)
returns table (id bigint, workspace_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select al.id, al.workspace_id
  from public.audit_logs al
  join private.audit_action_policies ap on ap.action = al.action and ap.category = 'operational'
  where al.created_at < p_cutoff
    and al.workspace_id is not null
    and not exists (
      select 1 from private.audit_legal_holds h
      where h.released_at is null and (h.workspace_id is null or h.workspace_id = al.workspace_id)
    )
$$;

-- Un lote por llamada: transacción corta, sin esperar filas bloqueadas.
create or replace function private.run_audit_retention(
  p_source text default 'schedule',
  p_batch_size integer default 1000
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_cfg jsonb;
  v_days integer;
  v_cutoff timestamptz;
  v_batch integer := least(greatest(coalesce(p_batch_size, 1000), 1), 5000);
  v_deleted integer := 0;
  v_by_ws jsonb := '{}'::jsonb;
  v_remaining bigint;
  v_status text := 'completed';
  v_detail text;
  v_started timestamptz := clock_timestamp();
  v_run_id bigint;
begin
  select ps.value into v_cfg from public.platform_settings ps where ps.key = 'audit_retention';
  v_days := (v_cfg ->> 'retention_days')::integer;
  v_cutoff := now() - make_interval(days => v_days);

  if not coalesce((v_cfg ->> 'purge_enabled')::boolean, false) then
    v_status := 'skipped'; v_detail := 'purge_disabled';
  elsif v_days is null or v_days < 180 then
    v_status := 'skipped'; v_detail := 'invalid_policy';
  elsif not pg_try_advisory_xact_lock(hashtextextended('boxik.audit_retention', 0)) then
    v_status := 'skipped'; v_detail := 'already_running';
  else
    begin
      perform set_config('boxik.privileged_op', 'audit_retention', true);
      with batch as (
        select al.id
        from public.audit_logs al
        where al.id in (select c.id from private.audit_purge_candidates(v_cutoff) c order by c.id limit v_batch)
        for update skip locked
      ),
      gone as (
        delete from public.audit_logs al using batch where al.id = batch.id returning al.workspace_id
      ),
      per_ws as (select g.workspace_id, count(*) as n from gone g group by g.workspace_id)
      select coalesce(sum(n), 0)::integer, coalesce(jsonb_object_agg(per_ws.workspace_id, n), '{}'::jsonb)
        into v_deleted, v_by_ws
      from per_ws;
      perform set_config('boxik.privileged_op', '', true);
      select count(*) into v_remaining from private.audit_purge_candidates(v_cutoff);
    exception when others then
      perform set_config('boxik.privileged_op', '', true);
      v_status := 'failed'; v_detail := sqlstate || ': ' || sqlerrm;
      v_deleted := 0; v_by_ws := '{}'::jsonb;
    end;
  end if;

  insert into private.audit_retention_runs (
    started_at, finished_at, source, actor_user_id, status, detail, retention_days, cutoff,
    batch_size, deleted_count, remaining_count, deleted_by_workspace
  ) values (
    v_started, clock_timestamp(), p_source, v_uid, v_status, v_detail, v_days, v_cutoff,
    v_batch, v_deleted, v_remaining, v_by_ws
  ) returning id into v_run_id;

  return jsonb_build_object(
    'run_id', v_run_id, 'status', v_status, 'detail', v_detail, 'cutoff', v_cutoff,
    'deleted_count', v_deleted, 'remaining_count', v_remaining
  );
end;
$$;
revoke all on function private.audit_purge_candidates(timestamptz) from public, anon, authenticated;
revoke all on function private.run_audit_retention(text, integer) from public, anon, authenticated;

-- Simulación: no borra nada y funciona con la limpieza desactivada.
create or replace function public.platform_audit_retention_preview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cfg jsonb;
  v_cutoff timestamptz;
begin
  perform private.assert_platform_admin();
  select ps.value into v_cfg from public.platform_settings ps where ps.key = 'audit_retention';
  v_cutoff := now() - make_interval(days => (v_cfg ->> 'retention_days')::integer);

  return jsonb_build_object(
    'purge_enabled', coalesce((v_cfg ->> 'purge_enabled')::boolean, false),
    'retention_days', (v_cfg ->> 'retention_days')::integer,
    'cutoff', v_cutoff,
    'eligible_count', (select count(*) from private.audit_purge_candidates(v_cutoff)),
    'eligible_by_workspace', (
      select coalesce(jsonb_object_agg(x.workspace_id, x.n), '{}'::jsonb)
      from (select c.workspace_id, count(*) as n from private.audit_purge_candidates(v_cutoff) c group by 1) x
    ),
    'excluded_expired', (
      select jsonb_build_object(
        'financial', count(*) filter (where ap.category = 'financial'),
        'protected', count(*) filter (where ap.category = 'protected'),
        'unclassified', count(*) filter (where ap.category is null),
        'on_hold', count(*) filter (where ap.category = 'operational' and exists (
          select 1 from private.audit_legal_holds h
          where h.released_at is null and (h.workspace_id is null or h.workspace_id = al.workspace_id)
        ))
      )
      from public.audit_logs al
      left join private.audit_action_policies ap on ap.action = al.action
      where al.created_at < v_cutoff
    ),
    'active_holds', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', h.id, 'workspace_id', h.workspace_id, 'reason', h.reason, 'created_at', h.created_at
      ) order by h.created_at desc), '[]'::jsonb)
      from private.audit_legal_holds h where h.released_at is null
    ),
    'recent_runs', (
      select coalesce(jsonb_agg(to_jsonb(r) order by r.id desc), '[]'::jsonb)
      from (
        select id, started_at, finished_at, source, status, detail, deleted_count, remaining_count
        from private.audit_retention_runs order by id desc limit 10
      ) r
    )
  );
end;
$$;

create or replace function public.platform_run_audit_retention(p_batch_size integer default 1000)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  perform private.assert_platform_admin();
  v_result := private.run_audit_retention('manual', p_batch_size);
  perform private.write_audit_log(
    null, (select auth.uid()), true, 'platform.audit_retention_run', 'audit_logs', v_result ->> 'run_id', null, v_result
  );
  return v_result;
end;
$$;

create or replace function public.platform_set_audit_purge_enabled(p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_old jsonb;
  v_new jsonb;
begin
  perform private.assert_platform_admin();
  select ps.value into v_old from public.platform_settings ps where ps.key = 'audit_retention' for update;
  v_new := v_old || jsonb_build_object('purge_enabled', coalesce(p_enabled, false));
  update public.platform_settings set value = v_new, updated_by = v_uid, updated_at = now()
   where key = 'audit_retention';
  perform private.write_audit_log(
    null, v_uid, true, 'platform.audit_purge_toggled', 'platform_settings', 'audit_retention', v_old, v_new
  );
  return v_new;
end;
$$;

create or replace function public.platform_set_audit_hold(p_workspace_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  perform private.assert_platform_admin();
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'hold_reason_required' using errcode = '22023';
  end if;
  insert into private.audit_legal_holds (workspace_id, reason, created_by)
  values (p_workspace_id, trim(p_reason), v_uid) returning id into v_id;
  perform private.write_audit_log(
    null, v_uid, true, 'platform.audit_hold_set', 'audit_legal_holds', v_id::text, null,
    jsonb_build_object('workspace_id', p_workspace_id, 'reason', trim(p_reason))
  );
  return v_id;
end;
$$;

create or replace function public.platform_release_audit_hold(p_hold_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  perform private.assert_platform_admin();
  update private.audit_legal_holds set released_at = now(), released_by = v_uid
   where id = p_hold_id and released_at is null;
  if not found then
    raise exception 'audit_hold_not_found' using errcode = 'P0002';
  end if;
  perform private.write_audit_log(
    null, v_uid, true, 'platform.audit_hold_released', 'audit_legal_holds', p_hold_id::text, null, null
  );
end;
$$;

revoke execute on function public.platform_audit_retention_preview() from public, anon;
grant execute on function public.platform_audit_retention_preview() to authenticated;
revoke execute on function public.platform_run_audit_retention(integer) from public, anon;
grant execute on function public.platform_run_audit_retention(integer) to authenticated;
revoke execute on function public.platform_set_audit_purge_enabled(boolean) from public, anon;
grant execute on function public.platform_set_audit_purge_enabled(boolean) to authenticated;
revoke execute on function public.platform_set_audit_hold(uuid, text) from public, anon;
grant execute on function public.platform_set_audit_hold(uuid, text) to authenticated;
revoke execute on function public.platform_release_audit_hold(uuid) from public, anon;
grant execute on function public.platform_release_audit_hold(uuid) to authenticated;

-- Límites: 180 días a 10 años. Cambiar el plazo no activa ni desactiva la limpieza.
create or replace function public.platform_update_audit_retention(p_retention_days integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid;
  v_days integer;
  v_new jsonb;
begin
  v_uid := (select auth.uid());
  perform private.assert_platform_admin();

  if p_retention_days is null or p_retention_days < 180 or p_retention_days > 3650 then
    raise exception 'retention_days_out_of_range' using errcode = '22023';
  end if;

  v_days := p_retention_days;
  v_new := coalesce(
    (select ps.value from public.platform_settings ps where ps.key = 'audit_retention' for update),
    '{"purge_enabled": false}'::jsonb
  ) || jsonb_build_object('retention_days', v_days, 'pii_redaction', true, 'configurable', true);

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
$function$;
