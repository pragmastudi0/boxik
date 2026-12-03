-- Fase 4: Empleados, vinculación con membresías, asignaciones de trabajo y productividad ponderada.
-- Incluye restricción D-08 en base de datos para que Operador vea solo trabajos asignados sin PII comercial.

-- ============================================================================
-- 1. Tablas de empleados y asignaciones por turno/servicio
-- ============================================================================

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  member_id uuid,
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  phone_e164 text check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  position text,
  is_active boolean not null default true,
  hired_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, member_id)
    references public.workspace_members (workspace_id, id) on delete set null
);

create unique index idx_employees_ws_member_unique
  on public.employees (workspace_id, member_id)
  where member_id is not null;

create index idx_employees_ws_active
  on public.employees (workspace_id, is_active, full_name);

create trigger trg_employees_set_updated_at
  before update on public.employees
  for each row execute function private.set_updated_at();

create trigger trg_employees_immutable_ws
  before update on public.employees
  for each row execute function private.prevent_workspace_change();

create table public.appointment_assignments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  appointment_id uuid not null,
  appointment_service_id uuid,
  employee_id uuid not null,
  assignment_role text not null default 'worker'
    check (assignment_role in ('receiver', 'worker', 'deliverer')),
  assigned_at timestamptz not null default now(),
  unassigned_at timestamptz,
  assigned_by uuid references auth.users (id) on delete set null,
  unique (workspace_id, id),
  foreign key (workspace_id, appointment_id)
    references public.appointments (workspace_id, id) on delete cascade,
  foreign key (workspace_id, appointment_service_id)
    references public.appointment_services (workspace_id, id) on delete cascade,
  foreign key (workspace_id, employee_id)
    references public.employees (workspace_id, id) on delete restrict
);

create unique index idx_assignments_active_appt
  on public.appointment_assignments (workspace_id, appointment_id, employee_id, assignment_role)
  where unassigned_at is null and appointment_service_id is null;

create unique index idx_assignments_active_service
  on public.appointment_assignments (workspace_id, appointment_id, appointment_service_id, employee_id, assignment_role)
  where unassigned_at is null and appointment_service_id is not null;

create unique index idx_assignments_single_receiver_deliverer
  on public.appointment_assignments (workspace_id, appointment_id, assignment_role)
  where unassigned_at is null and assignment_role in ('receiver', 'deliverer');

create index idx_assignments_employee_active
  on public.appointment_assignments (workspace_id, employee_id, assigned_at desc)
  where unassigned_at is null;

create trigger trg_assignments_immutable_ws
  before update on public.appointment_assignments
  for each row execute function private.prevent_workspace_change();

-- ============================================================================
-- 2. RLS y privilegios mínimos Fase 4
-- ============================================================================

do $$
declare
  t text;
begin
  foreach t in array array['employees', 'appointment_assignments']
  loop
    execute format('alter table public.%I enable row level security;', t);
    execute format('alter table public.%I force row level security;', t);
    execute format('revoke all on table public.%I from public, anon, authenticated;', t);
  end loop;
end;
$$;

grant select on public.employees to authenticated;
grant insert (workspace_id, member_id, full_name, phone_e164, position, is_active, hired_at) on public.employees to authenticated;
grant update (member_id, full_name, phone_e164, position, is_active, hired_at) on public.employees to authenticated;

create policy employees_select on public.employees
  for select to authenticated
  using (
    workspace_id in (select private.workspaces_with_permission('employees.read'))
    or exists (
      select 1
      from public.workspace_members wm
      where wm.id = employees.member_id
        and wm.workspace_id = employees.workspace_id
        and wm.user_id = (select auth.uid())
        and wm.status = 'active'
    )
  );

create policy employees_insert on public.employees
  for insert to authenticated
  with check (workspace_id in (select private.workspaces_with_permission('employees.manage')));

create policy employees_update on public.employees
  for update to authenticated
  using (workspace_id in (select private.workspaces_with_permission('employees.manage')))
  with check (workspace_id in (select private.workspaces_with_permission('employees.manage')));

grant select on public.appointment_assignments to authenticated;

create policy assignments_select_workspace on public.appointment_assignments
  for select to authenticated
  using (
    workspace_id in (select private.workspaces_with_permission('agenda.read'))
    or workspace_id in (select private.workspaces_with_permission('employees.read'))
  );

create policy assignments_select_own on public.appointment_assignments
  for select to authenticated
  using (
    workspace_id in (select private.workspaces_with_permission('jobs.read_assigned'))
    and exists (
      select 1
      from public.employees e
      join public.workspace_members wm on wm.id = e.member_id
      where e.id = appointment_assignments.employee_id
        and e.workspace_id = appointment_assignments.workspace_id
        and wm.user_id = (select auth.uid())
        and wm.status = 'active'
    )
  );

-- ============================================================================
-- 3. Refuerzo D-08 en transition_appointment y RPCs de trabajos/empleados
-- ============================================================================

create or replace function public.transition_appointment(
  p_appointment_id uuid,
  p_to_status text,
  p_reason text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_appt public.appointments;
  v_trans public.appointment_transitions;
  v_clean_reason text;
  v_is_assigned boolean;
begin
  select * into v_appt from public.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'appointment_not_found' using errcode = 'P0002';
  end if;

  select * into v_trans
  from public.appointment_transitions t
  where t.from_status = v_appt.status
    and t.to_status = p_to_status;

  if not found then
    raise exception 'invalid_status_transition' using errcode = 'P0001';
  end if;

  perform private.assert_permission(v_appt.workspace_id, v_trans.required_permission);

  -- D-08: si el actor actúa como Operador sin agenda.read general, exigir asignación activa al turno
  if v_trans.required_permission = 'appointments.work'
     and not private.has_permission(v_appt.workspace_id, 'agenda.read') then
    select exists (
      select 1
      from public.appointment_assignments aa
      join public.employees e on e.id = aa.employee_id
      join public.workspace_members wm on wm.id = e.member_id
      where aa.workspace_id = v_appt.workspace_id
        and aa.appointment_id = v_appt.id
        and aa.unassigned_at is null
        and wm.user_id = v_uid
        and wm.status = 'active'
        and e.is_active = true
    ) into v_is_assigned;

    if not v_is_assigned then
      raise exception 'not_assigned_to_appointment' using errcode = '42501';
    end if;
  end if;

  v_clean_reason := nullif(trim(coalesce(p_reason, '')), '');
  if v_trans.requires_reason and v_clean_reason is null then
    raise exception 'transition_reason_required' using errcode = '22023';
  end if;

  update public.appointments
     set status = p_to_status,
         received_at = case when p_to_status = 'received' and received_at is null then now() else received_at end,
         started_at = case when p_to_status = 'in_progress' and started_at is null then now() else started_at end,
         ready_at = case when p_to_status = 'ready' and ready_at is null then now() else ready_at end,
         delivered_at = case when p_to_status = 'delivered' and delivered_at is null then now() else delivered_at end,
         cancelled_at = case when p_to_status = 'cancelled' then now() else cancelled_at end,
         cancellation_reason = case when p_to_status = 'cancelled' then v_clean_reason else cancellation_reason end,
         version = version + 1
   where id = p_appointment_id;

  insert into public.appointment_status_events (
    workspace_id,
    appointment_id,
    from_status,
    to_status,
    reason,
    actor_user_id
  ) values (
    v_appt.workspace_id,
    v_appt.id,
    v_appt.status,
    p_to_status,
    v_clean_reason,
    v_uid
  );

  perform private.write_audit_log(
    v_appt.workspace_id,
    v_uid,
    false,
    'appointment.status_changed',
    'appointments',
    v_appt.id::text,
    jsonb_build_object('status', v_appt.status),
    jsonb_build_object('status', p_to_status, 'reason', v_clean_reason)
  );

  return p_to_status;
end;
$$;

-- D-08: Vista acotada de trabajos asignados al operador (CERO teléfono, email o historial comercial)
create or replace function public.get_my_assigned_jobs(
  p_workspace_id uuid,
  p_include_completed boolean default false
)
returns table (
  assignment_id uuid,
  appointment_id uuid,
  assignment_role text,
  status text,
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  box_name text,
  vehicle_plate text,
  vehicle_brand text,
  vehicle_model text,
  vehicle_color text,
  vehicle_type text,
  vehicle_notes text,
  customer_first_name text,
  services jsonb,
  notes text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if not (
    private.has_permission(p_workspace_id, 'jobs.read_assigned')
    or private.has_permission(p_workspace_id, 'agenda.read')
  ) then
    raise exception 'permission_denied: jobs.read_assigned' using errcode = '42501';
  end if;

  return query
  select
    aa.id as assignment_id,
    a.id as appointment_id,
    aa.assignment_role,
    a.status,
    a.scheduled_start,
    a.scheduled_end,
    b.name as box_name,
    coalesce(v.plate_normalized, 'SIN PATENTE') as vehicle_plate,
    v.brand as vehicle_brand,
    v.model as vehicle_model,
    v.color as vehicle_color,
    v.vehicle_type,
    v.notes as vehicle_notes,
    split_part(trim(c.full_name), ' ', 1) as customer_first_name,
    coalesce(
      (
        select jsonb_agg(jsonb_build_object(
          'id', aps.id,
          'name', aps.service_name_snapshot,
          'estimated_minutes', aps.estimated_minutes_snapshot
        ) order by aps.created_at asc)
        from public.appointment_services aps
        where aps.appointment_id = a.id
          and aps.workspace_id = a.workspace_id
      ),
      '[]'::jsonb
    ) as services,
    a.notes
  from public.appointment_assignments aa
  join public.employees e on e.id = aa.employee_id and e.workspace_id = aa.workspace_id
  join public.workspace_members wm on wm.id = e.member_id and wm.workspace_id = e.workspace_id
  join public.appointments a on a.id = aa.appointment_id and a.workspace_id = aa.workspace_id
  join public.vehicles v on v.id = a.vehicle_id and v.workspace_id = a.workspace_id
  join public.customers c on c.id = a.customer_id and c.workspace_id = a.workspace_id
  left join public.boxes b on b.id = a.box_id and b.workspace_id = a.workspace_id
  where aa.workspace_id = p_workspace_id
    and wm.user_id = v_uid
    and wm.status = 'active'
    and e.is_active = true
    and aa.unassigned_at is null
    and (
      p_include_completed
      or a.status in ('reserved', 'received', 'in_progress', 'ready')
    )
  order by a.scheduled_start asc;
end;
$$;

revoke execute on function public.get_my_assigned_jobs(uuid, boolean) from public, anon;
grant execute on function public.get_my_assigned_jobs(uuid, boolean) to authenticated;

create or replace function public.assign_employee(
  p_appointment_id uuid,
  p_employee_id uuid,
  p_role text default 'worker',
  p_appointment_service_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_appt public.appointments;
  v_emp public.employees;
  v_assignment_id uuid;
begin
  select * into v_appt from public.appointments where id = p_appointment_id;
  if not found then
    raise exception 'appointment_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_appt.workspace_id, 'assignments.manage');

  select * into v_emp from public.employees
  where id = p_employee_id and workspace_id = v_appt.workspace_id;
  if not found then
    raise exception 'employee_not_found' using errcode = 'P0002';
  end if;
  if not v_emp.is_active then
    raise exception 'employee_inactive' using errcode = 'P0001';
  end if;

  if p_role not in ('receiver', 'worker', 'deliverer') then
    raise exception 'invalid_assignment_role' using errcode = '22023';
  end if;

  if p_appointment_service_id is not null then
    if not exists (
      select 1 from public.appointment_services aps
      where aps.id = p_appointment_service_id
        and aps.appointment_id = v_appt.id
        and aps.workspace_id = v_appt.workspace_id
    ) then
      raise exception 'appointment_service_not_found' using errcode = 'P0002';
    end if;
  end if;

  -- Si es receiver o deliverer, desasignar el anterior activo si hubiera
  if p_role in ('receiver', 'deliverer') then
    update public.appointment_assignments
       set unassigned_at = now()
     where workspace_id = v_appt.workspace_id
       and appointment_id = v_appt.id
       and assignment_role = p_role
       and unassigned_at is null;
  end if;

  insert into public.appointment_assignments (
    workspace_id,
    appointment_id,
    appointment_service_id,
    employee_id,
    assignment_role,
    assigned_by
  ) values (
    v_appt.workspace_id,
    v_appt.id,
    p_appointment_service_id,
    v_emp.id,
    p_role,
    v_uid
  )
  returning id into v_assignment_id;

  perform private.write_audit_log(
    v_appt.workspace_id,
    v_uid,
    false,
    'appointment.employee_assigned',
    'appointment_assignments',
    v_assignment_id::text,
    null,
    jsonb_build_object(
      'appointment_id', v_appt.id,
      'employee_id', v_emp.id,
      'employee_name', v_emp.full_name,
      'role', p_role
    )
  );

  return v_assignment_id;
end;
$$;

revoke execute on function public.assign_employee(uuid, uuid, text, uuid) from public, anon;
grant execute on function public.assign_employee(uuid, uuid, text, uuid) to authenticated;

create or replace function public.unassign_employee(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.appointment_assignments;
begin
  select * into v_row from public.appointment_assignments where id = p_assignment_id for update;
  if not found then
    raise exception 'assignment_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_row.workspace_id, 'assignments.manage');

  if v_row.unassigned_at is not null then
    return;
  end if;

  update public.appointment_assignments
     set unassigned_at = now()
   where id = p_assignment_id;

  perform private.write_audit_log(
    v_row.workspace_id,
    v_uid,
    false,
    'appointment.employee_unassigned',
    'appointment_assignments',
    v_row.id::text,
    jsonb_build_object('appointment_id', v_row.appointment_id, 'employee_id', v_row.employee_id),
    jsonb_build_object('unassigned_at', now())
  );
end;
$$;

revoke execute on function public.unassign_employee(uuid) from public, anon;
grant execute on function public.unassign_employee(uuid) to authenticated;

create or replace function public.link_employee_to_member(
  p_employee_id uuid,
  p_member_id uuid default null
)
returns public.employees
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.employees;
  v_member_ws uuid;
begin
  select * into v_row from public.employees where id = p_employee_id for update;
  if not found then
    raise exception 'employee_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_row.workspace_id, 'employees.manage');

  if p_member_id is not null then
    select workspace_id into v_member_ws
    from public.workspace_members
    where id = p_member_id and status = 'active';
    if not found or v_member_ws <> v_row.workspace_id then
      raise exception 'member_invalid_for_workspace' using errcode = 'P0001';
    end if;
  end if;

  update public.employees
     set member_id = p_member_id
   where id = p_employee_id
   returning * into v_row;

  perform private.write_audit_log(
    v_row.workspace_id,
    v_uid,
    false,
    'employee.member_linked',
    'employees',
    v_row.id::text,
    null,
    jsonb_build_object('member_id', p_member_id)
  );

  return v_row;
end;
$$;

revoke execute on function public.link_employee_to_member(uuid, uuid) from public, anon;
grant execute on function public.link_employee_to_member(uuid, uuid) to authenticated;

create or replace function public.productivity_by_employee(
  p_workspace_id uuid,
  p_from timestamptz,
  p_to timestamptz
)
returns table (
  employee_id uuid,
  employee_name text,
  employee_position text,
  vehicles_count bigint,
  services_count bigint,
  estimated_minutes_total bigint,
  weighted_complexity_points numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (
    private.has_permission(p_workspace_id, 'productivity.read')
    or private.has_permission(p_workspace_id, 'dashboard.read')
  ) then
    raise exception 'permission_denied: productivity.read' using errcode = '42501';
  end if;

  return query
  with completed_appts as (
    select
      a.id as appointment_id,
      coalesce(sum(aps.complexity_points_snapshot), 0) as appt_points,
      coalesce(sum(aps.estimated_minutes_snapshot), 0) as appt_minutes,
      count(aps.id) as appt_services_count
    from public.appointments a
    join public.appointment_services aps
      on aps.appointment_id = a.id and aps.workspace_id = a.workspace_id
    where a.workspace_id = p_workspace_id
      and a.status in ('ready', 'delivered')
      and coalesce(a.delivered_at, a.ready_at, a.scheduled_end) >= p_from
      and coalesce(a.delivered_at, a.ready_at, a.scheduled_end) < p_to
    group by a.id
  ),
  workers_per_appt as (
    select
      aa.appointment_id,
      aa.employee_id,
      count(*) over (partition by aa.appointment_id) as worker_count
    from public.appointment_assignments aa
    join completed_appts ca on ca.appointment_id = aa.appointment_id
    where aa.workspace_id = p_workspace_id
      and aa.assignment_role = 'worker'
      and aa.unassigned_at is null
    group by aa.appointment_id, aa.employee_id
  )
  select
    e.id as employee_id,
    e.full_name as employee_name,
    e.position as employee_position,
    count(distinct wpa.appointment_id)::bigint as vehicles_count,
    coalesce(sum(ca.appt_services_count), 0)::bigint as services_count,
    coalesce(round(sum(ca.appt_minutes::numeric / greatest(wpa.worker_count, 1))), 0)::bigint as estimated_minutes_total,
    coalesce(round(sum(ca.appt_points / greatest(wpa.worker_count, 1)), 2), 0)::numeric as weighted_complexity_points
  from public.employees e
  left join workers_per_appt wpa on wpa.employee_id = e.id
  left join completed_appts ca on ca.appointment_id = wpa.appointment_id
  where e.workspace_id = p_workspace_id
    and e.is_active = true
  group by e.id, e.full_name, e.position
  order by weighted_complexity_points desc, vehicles_count desc, e.full_name asc;
end;
$$;

revoke execute on function public.productivity_by_employee(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.productivity_by_employee(uuid, timestamptz, timestamptz) to authenticated;

grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
