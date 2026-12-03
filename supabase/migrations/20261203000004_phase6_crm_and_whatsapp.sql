-- Fase 6: CRM (segmentación configurable, seguimientos únicos activos, actividades) y plantillas WhatsApp.

-- ============================================================================
-- 1. Tablas CRM y plantillas de mensajes WhatsApp
-- ============================================================================

create table public.customer_followups (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  customer_id uuid not null,
  status text not null default 'pending'
    check (status in ('pending', 'contacted', 'responded', 'converted', 'dismissed')),
  reason text,
  assigned_member_id uuid,
  next_action_at timestamptz,
  opened_by uuid references auth.users (id) on delete set null,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, customer_id)
    references public.customers (workspace_id, id) on delete cascade,
  foreign key (workspace_id, assigned_member_id)
    references public.workspace_members (workspace_id, id) on delete set null
);

-- Regla clave: a lo sumo UN seguimiento abierto por cliente en el workspace
create unique index idx_customer_followups_one_open
  on public.customer_followups (workspace_id, customer_id)
  where status in ('pending', 'contacted', 'responded');

create index idx_customer_followups_ws_status
  on public.customer_followups (workspace_id, status, updated_at desc);

create trigger trg_customer_followups_set_updated_at
  before update on public.customer_followups
  for each row execute function private.set_updated_at();

create trigger trg_customer_followups_immutable_ws
  before update on public.customer_followups
  for each row execute function private.prevent_workspace_change();

create table public.followup_activities (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  followup_id uuid not null,
  activity_type text not null
    check (activity_type in ('note', 'whatsapp_link_generated', 'call', 'status_change')),
  body text not null check (length(trim(body)) >= 1),
  actor_user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, followup_id)
    references public.customer_followups (workspace_id, id) on delete cascade
);

create index idx_followup_activities_lookup
  on public.followup_activities (workspace_id, followup_id, created_at asc);

create trigger trg_followup_activities_immutable
  before update or delete on public.followup_activities
  for each row execute function private.prevent_append_only_mutation();

create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  template_key text not null check (template_key ~ '^[a-z0-9_]{2,48}$'),
  title text not null check (length(trim(title)) between 2 and 100),
  body text not null check (length(trim(body)) >= 5),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, template_key)
);

create trigger trg_message_templates_set_updated_at
  before update on public.message_templates
  for each row execute function private.set_updated_at();

create trigger trg_message_templates_immutable_ws
  before update on public.message_templates
  for each row execute function private.prevent_workspace_change();

create or replace function private.provision_workspace_whatsapp_templates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.message_templates (workspace_id, template_key, title, body) values
    (new.id, 'confirm_appointment', 'Confirmar turno', 'Hola {customer_name}, te recordamos tu turno en {workspace_name} para el {appointment_date} a las {appointment_time} ({vehicle_plate}).'),
    (new.id, 'remind_appointment',  'Recordatorio de turno', 'Hola {customer_name}, hoy te esperamos en {workspace_name} a las {appointment_time} con tu {vehicle_model} ({vehicle_plate}).'),
    (new.id, 'vehicle_received',    'Vehículo recibido', 'Hola {customer_name}, ya recibimos tu {vehicle_model} ({vehicle_plate}) en {workspace_name}. Te avisamos apenas esté listo.'),
    (new.id, 'vehicle_ready',       'Vehículo listo para retirar', 'Hola {customer_name}, tu {vehicle_model} ({vehicle_plate}) ya está listo en {workspace_name}. Podés pasar a retirarlo.'),
    (new.id, 'thank_you',           'Agradecimiento post-visita', 'Gracias {customer_name} por elegir {workspace_name}. ¡Te esperamos en tu próximo lavado!'),
    (new.id, 'recover_customer',    'Recuperar cliente inactivo', 'Hola {customer_name}, hace un tiempo que no te vemos por {workspace_name}. ¿Reservamos un turno para dejar impecable tu {vehicle_model}?')
  on conflict do nothing;
  return new;
end;
$$;

revoke execute on function private.provision_workspace_whatsapp_templates() from public, anon, authenticated;

create trigger trg_workspaces_whatsapp_templates
  after insert on public.workspaces
  for each row execute function private.provision_workspace_whatsapp_templates();

-- Backfill de plantillas en workspaces existentes
insert into public.message_templates (workspace_id, template_key, title, body)
select w.id, t.key, t.title, t.body
from public.workspaces w
cross join (values
  ('confirm_appointment', 'Confirmar turno', 'Hola {customer_name}, te recordamos tu turno en {workspace_name} para el {appointment_date} a las {appointment_time} ({vehicle_plate}).'),
  ('remind_appointment',  'Recordatorio de turno', 'Hola {customer_name}, hoy te esperamos en {workspace_name} a las {appointment_time} con tu {vehicle_model} ({vehicle_plate}).'),
  ('vehicle_received',    'Vehículo recibido', 'Hola {customer_name}, ya recibimos tu {vehicle_model} ({vehicle_plate}) en {workspace_name}. Te avisamos apenas esté listo.'),
  ('vehicle_ready',       'Vehículo listo para retirar', 'Hola {customer_name}, tu {vehicle_model} ({vehicle_plate}) ya está listo en {workspace_name}. Podés pasar a retirarlo.'),
  ('thank_you',           'Agradecimiento post-visita', 'Gracias {customer_name} por elegir {workspace_name}. ¡Te esperamos en tu próximo lavado!'),
  ('recover_customer',    'Recuperar cliente inactivo', 'Hola {customer_name}, hace un tiempo que no te vemos por {workspace_name}. ¿Reservamos un turno para dejar impecable tu {vehicle_model}?')
) as t(key, title, body)
on conflict do nothing;

-- ============================================================================
-- 2. RLS y privilegios mínimos Fase 6
-- ============================================================================

do $$
declare
  t text;
begin
  foreach t in array array['customer_followups', 'followup_activities', 'message_templates']
  loop
    execute format('alter table public.%I enable row level security;', t);
    execute format('alter table public.%I force row level security;', t);
    execute format('revoke all on table public.%I from public, anon, authenticated;', t);
  end loop;
end;
$$;

grant select on public.customer_followups to authenticated;
create policy customer_followups_select on public.customer_followups
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('crm.read')));

grant select on public.followup_activities to authenticated;
create policy followup_activities_select on public.followup_activities
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('crm.read')));

grant select on public.message_templates to authenticated;
grant insert (workspace_id, template_key, title, body, is_active) on public.message_templates to authenticated;
grant update (title, body, is_active) on public.message_templates to authenticated;

create policy message_templates_select on public.message_templates
  for select to authenticated
  using (
    workspace_id in (select private.workspaces_with_permission('whatsapp.use'))
    or workspace_id in (select private.workspaces_with_permission('crm.read'))
  );

create policy message_templates_insert on public.message_templates
  for insert to authenticated
  with check (workspace_id in (select private.workspaces_with_permission('whatsapp.templates.manage')));

create policy message_templates_update on public.message_templates
  for update to authenticated
  using (workspace_id in (select private.workspaces_with_permission('whatsapp.templates.manage')))
  with check (workspace_id in (select private.workspaces_with_permission('whatsapp.templates.manage')));

-- ============================================================================
-- 3. RPCs CRM (segmentación configurable y ciclo de seguimiento)
-- ============================================================================

create or replace function public.crm_segmented_customers(p_workspace_id uuid)
returns table (
  customer_id uuid,
  full_name text,
  phone_e164 text,
  segment text,
  days_since_last_visit integer,
  total_visits bigint,
  total_paid_minor bigint,
  last_visit_at timestamptz,
  primary_vehicle_plate text,
  primary_vehicle_model text,
  open_followup_id uuid,
  open_followup_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_recent_days integer;
  v_recover_days integer;
  v_inactive_days integer;
begin
  perform private.assert_permission(p_workspace_id, 'crm.read');

  select ws.crm_recent_max_days, ws.crm_recover_max_days, ws.crm_inactive_max_days
    into v_recent_days, v_recover_days, v_inactive_days
  from public.workspace_settings ws
  where ws.workspace_id = p_workspace_id;

  v_recent_days := coalesce(v_recent_days, 30);
  v_recover_days := coalesce(v_recover_days, 60);
  v_inactive_days := coalesce(v_inactive_days, 90);

  return query
  select
    c.id as customer_id,
    c.full_name,
    c.phone_e164,
    case
      when cs.total_visits >= 5 and cs.last_visit_at >= now() - make_interval(days => v_recent_days) then 'vip'
      when cs.last_visit_at is null then 'new'
      when extract(day from (now() - cs.last_visit_at))::integer <= v_recent_days then 'frequent'
      when extract(day from (now() - cs.last_visit_at))::integer <= v_recover_days then 'at_risk'
      else 'inactive'
    end as segment,
    case
      when cs.last_visit_at is null then null::integer
      else greatest(0, extract(day from (now() - cs.last_visit_at))::integer)
    end as days_since_last_visit,
    coalesce(cs.total_visits, 0)::bigint as total_visits,
    coalesce(cs.total_paid_minor, 0)::bigint as total_paid_minor,
    cs.last_visit_at,
    pv.plate_normalized as primary_vehicle_plate,
    pv.model_label as primary_vehicle_model,
    cf.id as open_followup_id,
    cf.status as open_followup_status
  from public.customers c
  left join public.customer_stats cs
    on cs.workspace_id = c.workspace_id and cs.customer_id = c.id
  left join lateral (
    select
      coalesce(v.plate_normalized, 'SIN PATENTE') as plate_normalized,
      trim(v.brand || ' ' || v.model) as model_label
    from public.vehicles v
    where v.workspace_id = c.workspace_id
      and v.customer_id = c.id
      and v.archived_at is null
    order by v.created_at asc
    limit 1
  ) pv on true
  left join public.customer_followups cf
    on cf.workspace_id = c.workspace_id
   and cf.customer_id = c.id
   and cf.status in ('pending', 'contacted', 'responded')
  where c.workspace_id = p_workspace_id
    and c.archived_at is null
    and c.anonymized_at is null
  order by days_since_last_visit desc nulls first, c.full_name asc;
end;
$$;

revoke execute on function public.crm_segmented_customers(uuid) from public, anon;
grant execute on function public.crm_segmented_customers(uuid) to authenticated;

create or replace function public.open_followup(
  p_workspace_id uuid,
  p_customer_id uuid,
  p_reason text default null,
  p_next_action_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_followup_id uuid;
begin
  perform private.assert_permission(p_workspace_id, 'crm.manage');

  if not exists (
    select 1 from public.customers c
    where c.id = p_customer_id
      and c.workspace_id = p_workspace_id
      and c.archived_at is null
      and c.anonymized_at is null
  ) then
    raise exception 'customer_not_found_or_archived' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.customer_followups cf
    where cf.workspace_id = p_workspace_id
      and cf.customer_id = p_customer_id
      and cf.status in ('pending', 'contacted', 'responded')
  ) then
    raise exception 'open_followup_already_exists' using errcode = '23505';
  end if;

  insert into public.customer_followups (
    workspace_id,
    customer_id,
    status,
    reason,
    next_action_at,
    opened_by
  ) values (
    p_workspace_id,
    p_customer_id,
    'pending',
    nullif(trim(coalesce(p_reason, '')), ''),
    p_next_action_at,
    v_uid
  )
  returning id into v_followup_id;

  insert into public.followup_activities (
    workspace_id,
    followup_id,
    activity_type,
    body,
    actor_user_id
  ) values (
    p_workspace_id,
    v_followup_id,
    'status_change',
    coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Seguimiento abierto'),
    v_uid
  );

  perform private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'crm.followup_opened',
    'customer_followups',
    v_followup_id::text,
    null,
    jsonb_build_object('customer_id', p_customer_id)
  );

  return v_followup_id;
end;
$$;

revoke execute on function public.open_followup(uuid, uuid, text, timestamptz) from public, anon;
grant execute on function public.open_followup(uuid, uuid, text, timestamptz) to authenticated;

create or replace function public.log_followup_activity(
  p_followup_id uuid,
  p_activity_type text,
  p_body text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_cf public.customer_followups;
  v_act_id uuid;
begin
  select * into v_cf from public.customer_followups where id = p_followup_id;
  if not found then
    raise exception 'followup_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_cf.workspace_id, 'crm.manage');
  if p_activity_type = 'whatsapp_link_generated' then
    perform private.assert_permission(v_cf.workspace_id, 'whatsapp.use');
  end if;

  insert into public.followup_activities (
    workspace_id,
    followup_id,
    activity_type,
    body,
    actor_user_id
  ) values (
    v_cf.workspace_id,
    v_cf.id,
    p_activity_type,
    trim(p_body),
    v_uid
  )
  returning id into v_act_id;

  return v_act_id;
end;
$$;

revoke execute on function public.log_followup_activity(uuid, text, text) from public, anon;
grant execute on function public.log_followup_activity(uuid, text, text) to authenticated;

create or replace function public.update_followup_status(
  p_followup_id uuid,
  p_status text,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_cf public.customer_followups;
begin
  select * into v_cf from public.customer_followups where id = p_followup_id for update;
  if not found then
    raise exception 'followup_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_cf.workspace_id, 'crm.manage');

  if p_status not in ('pending', 'contacted', 'responded', 'converted', 'dismissed') then
    raise exception 'invalid_followup_status' using errcode = '22023';
  end if;

  update public.customer_followups
     set status = p_status,
         closed_at = case when p_status in ('converted', 'dismissed') then now() else null end
   where id = p_followup_id;

  insert into public.followup_activities (
    workspace_id,
    followup_id,
    activity_type,
    body,
    actor_user_id
  ) values (
    v_cf.workspace_id,
    v_cf.id,
    'status_change',
    format('Estado cambiado de %s a %s%s', v_cf.status, p_status, case when nullif(trim(coalesce(p_note, '')), '') is not null then ': ' || trim(p_note) else '' end),
    v_uid
  );

  perform private.write_audit_log(
    v_cf.workspace_id,
    v_uid,
    false,
    'crm.followup_status_changed',
    'customer_followups',
    v_cf.id::text,
    jsonb_build_object('status', v_cf.status),
    jsonb_build_object('status', p_status)
  );
end;
$$;

revoke execute on function public.update_followup_status(uuid, text, text) from public, anon;
grant execute on function public.update_followup_status(uuid, text, text) to authenticated;

grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
