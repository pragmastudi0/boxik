-- D-11: turnos fuera del horario comercial como excepción autorizada.
-- La superposición (GiST), los boxes inactivos y el aislamiento se siguen validando igual.

insert into public.permissions (code, module_code, description, scope) values
  ('appointments.schedule_exception', 'agenda', 'Autorizar turnos fuera del horario de atención', 'workspace')
on conflict (code) do nothing;

-- Los roles de sistema son inmutables para la aplicación: solo una migración los modifica.
alter table public.role_permissions disable trigger user;
insert into public.role_permissions (role_id, permission_code)
select r.id, 'appointments.schedule_exception'
from public.roles r
where r.is_system and r.workspace_id is null and r.key in ('owner', 'admin')
on conflict do nothing;
alter table public.role_permissions enable trigger user;

alter table public.appointments
  add column is_off_hours boolean not null default false,
  add column off_hours_reason text,
  add column off_hours_authorized_by uuid references auth.users (id) on delete set null,
  add constraint appointments_off_hours_reason_check
    check (not is_off_hours or length(trim(off_hours_reason)) >= 3);

alter table public.appointment_status_events
  drop constraint appointment_status_events_event_type_check,
  add constraint appointment_status_events_event_type_check
    check (event_type in ('status_change', 'rescheduled', 'details_updated', 'off_hours_authorized'));

-- Única fuente del horario de un día: excepción del calendario > horario semanal > valor por defecto.
create or replace function private.business_window(p_workspace_id uuid, p_date date)
returns table (opens_at time, closes_at time)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_weekday smallint := extract(dow from p_date)::smallint;
begin
  return query
    select se.opens_at, se.closes_at
    from public.schedule_exceptions se
    where se.workspace_id = p_workspace_id and se.exception_date = p_date
      and not se.is_closed and se.opens_at is not null and se.closes_at is not null;
  if found or exists (
    select 1 from public.schedule_exceptions se
    where se.workspace_id = p_workspace_id and se.exception_date = p_date
  ) then
    return;
  end if;

  return query
    select bh.opens_at, bh.closes_at
    from public.business_hours bh
    where bh.workspace_id = p_workspace_id and bh.weekday = v_weekday and not bh.is_closed;
  if found or exists (
    select 1 from public.business_hours bh
    where bh.workspace_id = p_workspace_id and bh.weekday = v_weekday
  ) then
    return;
  end if;

  if v_weekday <> 0 then
    return query select '08:00'::time, '19:00'::time;
  end if;
end;
$$;
revoke all on function private.business_window(uuid, date) from public, anon, authenticated;

create or replace function private.is_within_business_hours(
  p_workspace_id uuid, p_start timestamptz, p_end timestamptz
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_local_start timestamp;
  v_local_end timestamp;
begin
  select coalesce(w.timezone, 'America/Argentina/Buenos_Aires') into v_tz
  from public.workspaces w where w.id = p_workspace_id;
  v_local_start := p_start at time zone v_tz;
  v_local_end := p_end at time zone v_tz;

  return exists (
    select 1
    from private.business_window(p_workspace_id, v_local_start::date) bw
    where v_local_start >= v_local_start::date + bw.opens_at
      and v_local_end <= v_local_start::date + bw.closes_at
  );
end;
$$;
revoke all on function private.is_within_business_hours(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- Devuelve null si el rango está dentro del horario; si no, exige permiso y motivo y devuelve el motivo.
create or replace function private.authorize_off_hours(
  p_workspace_id uuid, p_start timestamptz, p_end timestamptz, p_reason text
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if private.is_within_business_hours(p_workspace_id, p_start, p_end) then
    return null;
  end if;
  if not private.has_permission(p_workspace_id, 'appointments.schedule_exception') then
    raise exception 'off_hours_permission_required' using errcode = '42501';
  end if;
  if v_reason is null or length(v_reason) < 3 then
    raise exception 'off_hours_reason_required' using errcode = '22023';
  end if;
  return v_reason;
end;
$$;
revoke all on function private.authorize_off_hours(uuid, timestamptz, timestamptz, text) from public, anon, authenticated;

-- Deja la excepción en el historial del turno y en auditoría.
create or replace function private.record_off_hours(
  p_appointment_id uuid, p_reason text, p_operation text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_appt public.appointments;
begin
  select * into v_appt from public.appointments where id = p_appointment_id;

  insert into public.appointment_status_events (
    workspace_id, appointment_id, from_status, to_status, reason, actor_user_id, event_type, payload
  ) values (
    v_appt.workspace_id, v_appt.id, v_appt.status, v_appt.status, p_reason, v_uid, 'off_hours_authorized',
    jsonb_build_object('operation', p_operation, 'scheduled_start', v_appt.scheduled_start, 'scheduled_end', v_appt.scheduled_end)
  );
  perform private.write_audit_log(
    v_appt.workspace_id, v_uid, false, 'appointment.off_hours_authorized', 'appointments', v_appt.id::text, null,
    jsonb_build_object(
      'operation', p_operation, 'reason', p_reason, 'box_id', v_appt.box_id,
      'scheduled_start', v_appt.scheduled_start, 'scheduled_end', v_appt.scheduled_end
    )
  );
end;
$$;
revoke all on function private.record_off_hours(uuid, text, text) from public, anon, authenticated;

drop function public.create_appointment(uuid, uuid, uuid, uuid, timestamptz, uuid[], bigint[], boolean, text);
drop function public.reschedule_appointment(uuid, integer, timestamptz, uuid);
drop function public.update_appointment_details(uuid, integer, text, uuid[], uuid[]);

create or replace function public.create_appointment(p_workspace_id uuid, p_customer_id uuid, p_vehicle_id uuid, p_box_id uuid, p_scheduled_start timestamp with time zone, p_service_ids uuid[], p_discounts_minor bigint[] DEFAULT NULL::bigint[], p_is_walk_in boolean DEFAULT false, p_notes text DEFAULT NULL::text, p_off_hours_reason text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_vehicle public.vehicles;
  v_customer_ok boolean;
  v_box_ok boolean;
  v_allow_walk_ins boolean;
  v_total_minutes integer := 0;
  v_total_minor bigint := 0;
  v_appt_id uuid;
  v_initial_status text;
  v_svc public.services;
  v_idx integer;
  v_discount bigint;
  v_off_hours_reason text;
begin
  perform private.assert_permission(p_workspace_id, 'appointments.create');

  if coalesce(array_length(p_service_ids, 1), 0) = 0 then
    raise exception 'at_least_one_service_required' using errcode = '22023';
  end if;

  if p_is_walk_in then
    select ws.allow_walk_ins into v_allow_walk_ins
    from public.workspace_settings ws
    where ws.workspace_id = p_workspace_id;
    if coalesce(v_allow_walk_ins, true) = false then
      raise exception 'walk_ins_disabled' using errcode = 'P0001';
    end if;
    perform private.assert_permission(p_workspace_id, 'appointments.receive');
  end if;

  select exists (
    select 1 from public.customers c
    where c.id = p_customer_id
      and c.workspace_id = p_workspace_id
      and c.archived_at is null
      and c.anonymized_at is null
  ) into v_customer_ok;

  if not v_customer_ok then
    raise exception 'customer_not_found_or_archived' using errcode = 'P0002';
  end if;

  select * into v_vehicle
  from public.vehicles v
  where v.id = p_vehicle_id
    and v.workspace_id = p_workspace_id
    and v.archived_at is null;

  if not found then
    raise exception 'vehicle_not_found_or_archived' using errcode = 'P0002';
  end if;

  if v_vehicle.customer_id <> p_customer_id then
    raise exception 'vehicle_belongs_to_another_customer' using errcode = 'P0001';
  end if;

  if p_box_id is not null then
    select exists (
      select 1 from public.boxes b
      where b.id = p_box_id
        and b.workspace_id = p_workspace_id
        and b.is_active = true
    ) into v_box_ok;

    if not v_box_ok then
      raise exception 'box_not_found_or_inactive' using errcode = 'P0002';
    end if;
  end if;

  -- Calcular totales y validar servicios
  for v_idx in 1..array_length(p_service_ids, 1) loop
    select * into v_svc
    from public.services s
    where s.id = p_service_ids[v_idx]
      and s.workspace_id = p_workspace_id
      and s.is_active = true;

    if not found then
      raise exception 'service_not_found_or_inactive' using errcode = 'P0002';
    end if;

    v_discount := case
      when p_discounts_minor is not null and v_idx <= array_length(p_discounts_minor, 1)
        then coalesce(p_discounts_minor[v_idx], 0)
      else 0
    end;

    if v_discount < 0 or v_discount > v_svc.price_minor then
      raise exception 'invalid_service_discount' using errcode = '22023';
    end if;

    v_total_minutes := v_total_minutes + v_svc.estimated_minutes;
    v_total_minor := v_total_minor + (v_svc.price_minor - v_discount);
  end loop;

  v_off_hours_reason := private.authorize_off_hours(
    p_workspace_id,
    p_scheduled_start,
    p_scheduled_start + make_interval(mins => v_total_minutes),
    p_off_hours_reason
  );

  v_initial_status := case when p_is_walk_in then 'received' else 'reserved' end;

  insert into public.appointments (
    workspace_id,
    customer_id,
    vehicle_id,
    box_id,
    status,
    is_walk_in,
    scheduled_start,
    scheduled_end,
    received_at,
    notes,
    total_minor,
    created_by,
    is_off_hours,
    off_hours_reason,
    off_hours_authorized_by
  ) values (
    p_workspace_id,
    p_customer_id,
    p_vehicle_id,
    p_box_id,
    v_initial_status,
    p_is_walk_in,
    p_scheduled_start,
    p_scheduled_start + make_interval(mins => v_total_minutes),
    case when p_is_walk_in then now() else null end,
    nullif(trim(coalesce(p_notes, '')), ''),
    v_total_minor,
    v_uid,
    v_off_hours_reason is not null,
    v_off_hours_reason,
    case when v_off_hours_reason is not null then v_uid end
  )
  returning id into v_appt_id;

  for v_idx in 1..array_length(p_service_ids, 1) loop
    select * into v_svc
    from public.services s
    where s.id = p_service_ids[v_idx]
      and s.workspace_id = p_workspace_id;

    v_discount := case
      when p_discounts_minor is not null and v_idx <= array_length(p_discounts_minor, 1)
        then coalesce(p_discounts_minor[v_idx], 0)
      else 0
    end;

    insert into public.appointment_services (
      workspace_id,
      appointment_id,
      service_id,
      service_name_snapshot,
      unit_price_minor,
      discount_minor,
      estimated_minutes_snapshot,
      complexity_points_snapshot
    ) values (
      p_workspace_id,
      v_appt_id,
      v_svc.id,
      v_svc.name,
      v_svc.price_minor,
      v_discount,
      v_svc.estimated_minutes,
      v_svc.complexity_points
    );
  end loop;

  insert into public.appointment_status_events (
    workspace_id,
    appointment_id,
    from_status,
    to_status,
    reason,
    actor_user_id
  ) values (
    p_workspace_id,
    v_appt_id,
    null,
    v_initial_status,
    case when p_is_walk_in then 'Recepción directa sin turno previo' else 'Reserva creada' end,
    v_uid
  );

  perform private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'appointment.created',
    'appointments',
    v_appt_id::text,
    null,
    jsonb_build_object(
      'status', v_initial_status,
      'is_walk_in', p_is_walk_in,
      'box_id', p_box_id,
      'scheduled_start', p_scheduled_start,
      'total_minor', v_total_minor
    )
  );

  if v_off_hours_reason is not null then
    perform private.record_off_hours(v_appt_id, v_off_hours_reason, 'create');
  end if;

  return v_appt_id;
end;
$function$;
revoke execute on function public.create_appointment(uuid, uuid, uuid, uuid, timestamptz, uuid[], bigint[], boolean, text, text) from public, anon;
grant execute on function public.create_appointment(uuid, uuid, uuid, uuid, timestamptz, uuid[], bigint[], boolean, text, text) to authenticated;

create or replace function public.reschedule_appointment(p_appointment_id uuid, p_expected_version integer, p_scheduled_start timestamp with time zone, p_box_id uuid DEFAULT NULL::uuid, p_off_hours_reason text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_appt public.appointments;
  v_duration interval;
  v_new_version integer;
  v_time_changed boolean;
  v_off_hours_reason text;
begin
  select * into v_appt from public.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'appointment_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_appt.workspace_id, 'appointments.update');

  if v_appt.version <> p_expected_version then
    raise exception 'appointment_version_conflict' using errcode = '40001';
  end if;

  if v_appt.status not in ('reserved', 'received', 'in_progress') then
    raise exception 'appointment_cannot_reschedule_in_status' using errcode = 'P0001';
  end if;

  if p_box_id is not null then
    if not exists (
      select 1 from public.boxes b
      where b.id = p_box_id and b.workspace_id = v_appt.workspace_id and b.is_active = true
    ) then
      raise exception 'box_not_found_or_inactive' using errcode = 'P0002';
    end if;
  end if;

  v_duration := v_appt.scheduled_end - v_appt.scheduled_start;
  v_time_changed := p_scheduled_start is distinct from v_appt.scheduled_start;
  -- Cambiar solo el box conserva la excepción ya autorizada
  if v_time_changed then
    v_off_hours_reason := private.authorize_off_hours(
      v_appt.workspace_id, p_scheduled_start, p_scheduled_start + v_duration, p_off_hours_reason
    );
  end if;

  update public.appointments
     set box_id = p_box_id,
         scheduled_start = p_scheduled_start,
         scheduled_end = p_scheduled_start + v_duration,
         is_off_hours = case when v_time_changed then v_off_hours_reason is not null else is_off_hours end,
         off_hours_reason = case when v_time_changed then v_off_hours_reason else off_hours_reason end,
         off_hours_authorized_by = case
           when not v_time_changed then off_hours_authorized_by
           when v_off_hours_reason is not null then v_uid
         end,
         version = version + 1
   where id = p_appointment_id
   returning version into v_new_version;

  insert into public.appointment_status_events (
    workspace_id, appointment_id, from_status, to_status, actor_user_id, event_type, payload
  ) values (
    v_appt.workspace_id, v_appt.id, v_appt.status, v_appt.status, v_uid, 'rescheduled',
    jsonb_build_object(
      'from_start', v_appt.scheduled_start,
      'to_start', p_scheduled_start,
      'from_box_id', v_appt.box_id,
      'to_box_id', p_box_id
    )
  );

  perform private.write_audit_log(
    v_appt.workspace_id,
    v_uid,
    false,
    'appointment.rescheduled',
    'appointments',
    v_appt.id::text,
    jsonb_build_object('box_id', v_appt.box_id, 'scheduled_start', v_appt.scheduled_start),
    jsonb_build_object('box_id', p_box_id, 'scheduled_start', p_scheduled_start, 'version', v_new_version)
  );

  if v_off_hours_reason is not null then
    perform private.record_off_hours(v_appt.id, v_off_hours_reason, 'reschedule');
  end if;

  return v_new_version;
end;
$function$;
revoke execute on function public.reschedule_appointment(uuid, integer, timestamptz, uuid, text) from public, anon;
grant execute on function public.reschedule_appointment(uuid, integer, timestamptz, uuid, text) to authenticated;

create or replace function public.update_appointment_details(p_appointment_id uuid, p_expected_version integer, p_notes text DEFAULT NULL::text, p_add_service_ids uuid[] DEFAULT NULL::uuid[], p_remove_item_ids uuid[] DEFAULT NULL::uuid[], p_off_hours_reason text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_appt public.appointments;
  v_svc public.services;
  v_service_id uuid;
  v_removed integer := 0;
  v_minutes integer;
  v_total bigint;
  v_new_version integer;
  v_new_end timestamptz;
  v_off_hours_reason text;
begin
  select * into v_appt from public.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'appointment_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_appt.workspace_id, 'appointments.update');

  if v_appt.version <> p_expected_version then
    raise exception 'appointment_version_conflict' using errcode = '40001';
  end if;

  if v_appt.status not in ('reserved', 'received', 'in_progress') then
    raise exception 'appointment_cannot_edit_in_status' using errcode = 'P0001';
  end if;

  if coalesce(array_length(p_remove_item_ids, 1), 0) > 0 then
    -- Conservar el historial de asignaciones hechas sobre el servicio quitado
    if exists (
      select 1 from public.appointment_assignments aa
      where aa.workspace_id = v_appt.workspace_id
        and aa.appointment_service_id = any (p_remove_item_ids)
    ) then
      raise exception 'service_has_assignments' using errcode = 'P0001';
    end if;

    delete from public.appointment_services aps
     where aps.workspace_id = v_appt.workspace_id
       and aps.appointment_id = v_appt.id
       and aps.id = any (p_remove_item_ids);
    get diagnostics v_removed = row_count;
  end if;

  if p_add_service_ids is not null then
    foreach v_service_id in array p_add_service_ids loop
      select * into v_svc
      from public.services s
      where s.id = v_service_id
        and s.workspace_id = v_appt.workspace_id
        and s.is_active = true;
      if not found then
        raise exception 'service_not_found_or_inactive' using errcode = 'P0002';
      end if;

      insert into public.appointment_services (
        workspace_id, appointment_id, service_id, service_name_snapshot,
        unit_price_minor, discount_minor, estimated_minutes_snapshot, complexity_points_snapshot
      ) values (
        v_appt.workspace_id, v_appt.id, v_svc.id, v_svc.name,
        v_svc.price_minor, 0, v_svc.estimated_minutes, v_svc.complexity_points
      );
    end loop;
  end if;

  select sum(aps.estimated_minutes_snapshot)::integer, sum(aps.line_total_minor)::bigint
    into v_minutes, v_total
  from public.appointment_services aps
  where aps.workspace_id = v_appt.workspace_id
    and aps.appointment_id = v_appt.id;

  if v_minutes is null then
    raise exception 'at_least_one_service_required' using errcode = '22023';
  end if;

  -- La duración solo se recalcula si cambiaron los servicios
  v_new_end := case
    when v_removed > 0 or coalesce(array_length(p_add_service_ids, 1), 0) > 0
      then v_appt.scheduled_start + make_interval(mins => v_minutes)
    else v_appt.scheduled_end
  end;
  -- Alargar el turno fuera del horario es una excepción nueva; acortarlo, no
  if v_new_end > v_appt.scheduled_end then
    v_off_hours_reason := private.authorize_off_hours(
      v_appt.workspace_id, v_appt.scheduled_start, v_new_end, p_off_hours_reason
    );
  end if;

  update public.appointments
     set notes = nullif(trim(coalesce(p_notes, '')), ''),
         total_minor = v_total,
         scheduled_end = v_new_end,
         is_off_hours = is_off_hours or v_off_hours_reason is not null,
         off_hours_reason = coalesce(v_off_hours_reason, off_hours_reason),
         off_hours_authorized_by = case when v_off_hours_reason is not null then v_uid else off_hours_authorized_by end,
         version = version + 1
   where id = v_appt.id
   returning version into v_new_version;

  insert into public.appointment_status_events (
    workspace_id, appointment_id, from_status, to_status, actor_user_id, event_type, payload
  ) values (
    v_appt.workspace_id, v_appt.id, v_appt.status, v_appt.status, v_uid, 'details_updated',
    jsonb_build_object(
      'services_added', coalesce(array_length(p_add_service_ids, 1), 0),
      'services_removed', v_removed,
      'from_total_minor', v_appt.total_minor,
      'to_total_minor', v_total
    )
  );

  perform private.write_audit_log(
    v_appt.workspace_id,
    v_uid,
    false,
    'appointment.details_updated',
    'appointments',
    v_appt.id::text,
    jsonb_build_object('total_minor', v_appt.total_minor),
    jsonb_build_object('total_minor', v_total, 'version', v_new_version)
  );

  if v_off_hours_reason is not null then
    perform private.record_off_hours(v_appt.id, v_off_hours_reason, 'extend');
  end if;

  return v_new_version;
end;
$function$;
revoke execute on function public.update_appointment_details(uuid, integer, text, uuid[], uuid[], text) from public, anon;
grant execute on function public.update_appointment_details(uuid, integer, text, uuid[], uuid[], text) to authenticated;

-- Reactivar una reserva vuelve a ocupar el horario: mismo control que al crearla.
create or replace function public.transition_appointment(p_appointment_id uuid, p_to_status text, p_reason text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_appt public.appointments;
  v_trans public.appointment_transitions;
  v_clean_reason text;
  v_is_assigned boolean;
  v_off_hours_reason text;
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

  if p_to_status = 'reserved' then
    if v_appt.box_id is not null and not exists (
      select 1 from public.boxes b
      where b.id = v_appt.box_id and b.workspace_id = v_appt.workspace_id and b.is_active
    ) then
      raise exception 'box_not_found_or_inactive' using errcode = 'P0002';
    end if;
    v_off_hours_reason := private.authorize_off_hours(
      v_appt.workspace_id, v_appt.scheduled_start, v_appt.scheduled_end, v_clean_reason
    );
  end if;

  update public.appointments
     set status = p_to_status,
         is_off_hours = is_off_hours or v_off_hours_reason is not null,
         off_hours_reason = coalesce(v_off_hours_reason, off_hours_reason),
         off_hours_authorized_by = case when v_off_hours_reason is not null then v_uid else off_hours_authorized_by end,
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

  if v_off_hours_reason is not null then
    perform private.record_off_hours(v_appt.id, v_off_hours_reason, 'reactivate');
  end if;

  return p_to_status;
end;
$function$;

create or replace function public.check_availability(p_workspace_id uuid, p_date date, p_duration_minutes integer DEFAULT 30)
 RETURNS TABLE(box_id uuid, box_name text, slot_start timestamp with time zone, slot_end timestamp with time zone, is_available boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tz text;
  v_slot_mins integer;
  v_opens time;
  v_closes time;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_dur interval;
begin
  perform private.assert_permission(p_workspace_id, 'agenda.read');

  select w.timezone, ws.slot_minutes
    into v_tz, v_slot_mins
  from public.workspaces w
  join public.workspace_settings ws on ws.workspace_id = w.id
  where w.id = p_workspace_id;

  v_tz := coalesce(v_tz, 'America/Argentina/Buenos_Aires');
  v_slot_mins := coalesce(v_slot_mins, 15);
  v_dur := make_interval(mins => greatest(5, coalesce(p_duration_minutes, 30)));

  select bw.opens_at, bw.closes_at into v_opens, v_closes
  from private.business_window(p_workspace_id, p_date) bw;

  if v_opens is null or v_closes is null then
    return;
  end if;

  v_day_start := (p_date::timestamp + v_opens) at time zone v_tz;
  v_day_end := (p_date::timestamp + v_closes) at time zone v_tz;

  return query
  with active_boxes as (
    select b.id, b.name, b.sort_order
    from public.boxes b
    where b.workspace_id = p_workspace_id
      and b.is_active = true
  ),
  slots as (
    select
      gs as s_start,
      gs + v_dur as s_end
    from generate_series(
      v_day_start,
      v_day_end - v_dur,
      make_interval(mins => v_slot_mins)
    ) as gs
  )
  select
    ab.id as box_id,
    ab.name as box_name,
    sl.s_start as slot_start,
    sl.s_end as slot_end,
    not exists (
      select 1
      from public.appointments a
      where a.workspace_id = p_workspace_id
        and a.box_id = ab.id
        and a.status in ('reserved', 'received', 'in_progress')
        and tstzrange(a.scheduled_start, a.scheduled_end, '[)') && tstzrange(sl.s_start, sl.s_end, '[)')
    ) as is_available
  from active_boxes ab
  cross join slots sl
  order by sl.s_start asc, ab.sort_order asc, ab.name asc;
end;
$function$;
