-- Cierre funcional v1: correcciones y faltantes del alcance original.
-- Solo agrega u optimiza; no borra datos ni modifica migraciones aplicadas.

-- ============================================================================
-- 1. FKs compuestas: "on delete set null" ponía también workspace_id en NULL y
--    hacía imposible borrar, por ejemplo, una categoría con servicios.
-- ============================================================================
alter table public.services
  drop constraint services_workspace_id_category_id_fkey,
  add constraint services_workspace_id_category_id_fkey
    foreign key (workspace_id, category_id)
    references public.service_categories (workspace_id, id)
    on delete set null (category_id);

alter table public.appointment_services
  drop constraint appointment_services_workspace_id_service_id_fkey,
  add constraint appointment_services_workspace_id_service_id_fkey
    foreign key (workspace_id, service_id)
    references public.services (workspace_id, id)
    on delete set null (service_id);

alter table public.employees
  drop constraint employees_workspace_id_member_id_fkey,
  add constraint employees_workspace_id_member_id_fkey
    foreign key (workspace_id, member_id)
    references public.workspace_members (workspace_id, id)
    on delete set null (member_id);

alter table public.customer_followups
  drop constraint customer_followups_workspace_id_assigned_member_id_fkey,
  add constraint customer_followups_workspace_id_assigned_member_id_fkey
    foreign key (workspace_id, assigned_member_id)
    references public.workspace_members (workspace_id, id)
    on delete set null (assigned_member_id);

-- ============================================================================
-- 2. customer_stats: una visita es un vehículo que efectivamente ingresó.
--    Antes contaba reservas futuras, cancelados y ausentes.
-- ============================================================================
create or replace view public.customer_stats
with (security_invoker = true)
as
with pay_agg as (
  select
    p.workspace_id,
    coalesce(p.customer_id, a_1.customer_id) as customer_id,
    sum(
      case
        when p.kind = 'payment' then p.amount_minor
        when p.kind = 'refund' then -p.amount_minor
        else 0::bigint
      end
    )::bigint as net_paid_minor
  from public.payments p
  left join public.appointments a_1
    on a_1.id = p.appointment_id and a_1.workspace_id = p.workspace_id
  where p.status = 'confirmed'
    and coalesce(p.customer_id, a_1.customer_id) is not null
  group by p.workspace_id, coalesce(p.customer_id, a_1.customer_id)
)
select
  c.workspace_id,
  c.id as customer_id,
  count(a.id) filter (
    where a.status in ('received', 'in_progress', 'ready', 'delivered')
  ) as total_visits,
  count(a.id) filter (where a.status = 'delivered') as completed_visits,
  max(coalesce(a.delivered_at, a.received_at, a.scheduled_start)) filter (
    where a.status in ('received', 'in_progress', 'ready', 'delivered')
  ) as last_visit_at,
  coalesce(sum(a.total_minor) filter (
    where a.status in ('received', 'in_progress', 'ready', 'delivered')
  ), 0)::bigint as total_billed_minor,
  coalesce(max(pa.net_paid_minor), 0)::bigint as total_paid_minor
from public.customers c
left join public.appointments a
  on a.workspace_id = c.workspace_id and a.customer_id = c.id
left join pay_agg pa
  on pa.workspace_id = c.workspace_id and pa.customer_id = c.id
group by c.workspace_id, c.id;

-- ============================================================================
-- 3. Agenda: reprogramación y edición en el historial inmutable (FR-AGD-02/06)
-- ============================================================================
alter table public.appointment_status_events
  add column event_type text not null default 'status_change'
    check (event_type in ('status_change', 'rescheduled', 'details_updated')),
  add column payload jsonb;

create or replace function public.reschedule_appointment(
  p_appointment_id uuid,
  p_expected_version integer,
  p_scheduled_start timestamptz,
  p_box_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_appt public.appointments;
  v_duration interval;
  v_new_version integer;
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

  update public.appointments
     set box_id = p_box_id,
         scheduled_start = p_scheduled_start,
         scheduled_end = p_scheduled_start + v_duration,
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

  return v_new_version;
end;
$$;

-- Agrega/quita servicios y edita observaciones. Los servicios que se conservan
-- mantienen su precio congelado (FR-SRV-03).
create or replace function public.update_appointment_details(
  p_appointment_id uuid,
  p_expected_version integer,
  p_notes text default null,
  p_add_service_ids uuid[] default null,
  p_remove_item_ids uuid[] default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_appt public.appointments;
  v_svc public.services;
  v_service_id uuid;
  v_removed integer := 0;
  v_minutes integer;
  v_total bigint;
  v_new_version integer;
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

  update public.appointments
     set notes = nullif(trim(coalesce(p_notes, '')), ''),
         total_minor = v_total,
         -- La duración solo se recalcula si cambiaron los servicios
         scheduled_end = case
           when v_removed > 0 or coalesce(array_length(p_add_service_ids, 1), 0) > 0
             then scheduled_start + make_interval(mins => v_minutes)
           else scheduled_end
         end,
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

  return v_new_version;
end;
$$;

revoke execute on function public.update_appointment_details(uuid, integer, text, uuid[], uuid[]) from public, anon;
grant execute on function public.update_appointment_details(uuid, integer, text, uuid[], uuid[]) to authenticated;

-- ============================================================================
-- 4. Finanzas: devolución vinculada al pago original (FR-FIN-04)
-- ============================================================================
alter table public.payments
  add column refund_of_payment_id uuid,
  add constraint payments_refund_of_payment_fkey
    foreign key (workspace_id, refund_of_payment_id)
    references public.payments (workspace_id, id) on delete restrict,
  add constraint payments_refund_of_only_for_refunds
    check (refund_of_payment_id is null or kind = 'refund');

create index idx_payments_refund_of
  on public.payments (workspace_id, refund_of_payment_id)
  where refund_of_payment_id is not null;

-- Se reemplaza la firma (un overload sería ambiguo para PostgREST). Los
-- argumentos previos conservan su nombre, así que las llamadas existentes siguen funcionando.
drop function public.register_refund(uuid, uuid, bigint, text, uuid, text);

create function public.register_refund(
  p_workspace_id uuid,
  p_payment_method_id uuid,
  p_amount_minor bigint,
  p_idempotency_key text,
  p_appointment_id uuid default null,
  p_notes text default null,
  p_refund_of_payment_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_clean_key text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_existing_id uuid;
  v_pm public.payment_methods;
  v_session_id uuid;
  v_original public.payments;
  v_appointment_id uuid := p_appointment_id;
  v_customer_id uuid;
  v_available bigint;
  v_refund_id uuid;
begin
  perform private.assert_permission(p_workspace_id, 'refunds.create');

  if v_clean_key is null then
    raise exception 'idempotency_key_required' using errcode = '22023';
  end if;

  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'invalid_refund_amount' using errcode = '22023';
  end if;

  select id into v_existing_id
  from public.payments
  where workspace_id = p_workspace_id
    and idempotency_key = v_clean_key;
  if found then
    return v_existing_id;
  end if;

  if p_refund_of_payment_id is not null then
    select * into v_original
    from public.payments p
    where p.id = p_refund_of_payment_id
      and p.workspace_id = p_workspace_id
    for update;

    if not found or v_original.kind <> 'payment' then
      raise exception 'payment_not_found' using errcode = 'P0002';
    end if;
    if v_original.status <> 'confirmed' then
      raise exception 'already_voided' using errcode = 'P0001';
    end if;
    if p_appointment_id is not null
       and p_appointment_id is distinct from v_original.appointment_id then
      raise exception 'refund_payment_mismatch' using errcode = '22023';
    end if;

    v_appointment_id := v_original.appointment_id;
    v_customer_id := v_original.customer_id;

    select v_original.amount_minor - coalesce(sum(r.amount_minor), 0)
      into v_available
    from public.payments r
    where r.workspace_id = p_workspace_id
      and r.refund_of_payment_id = v_original.id
      and r.status = 'confirmed';

    if p_amount_minor > v_available then
      raise exception 'refund_exceeds_original_payment' using errcode = 'P0001';
    end if;
  elsif v_appointment_id is null then
    raise exception 'refund_target_required' using errcode = '22023';
  end if;

  if v_appointment_id is not null then
    select a.customer_id into v_customer_id
    from public.appointments a
    where a.id = v_appointment_id
      and a.workspace_id = p_workspace_id
    for update;
    if not found then
      raise exception 'appointment_not_found' using errcode = 'P0002';
    end if;

    select coalesce(sum(case when p.kind = 'payment' then p.amount_minor else -p.amount_minor end), 0)
      into v_available
    from public.payments p
    where p.workspace_id = p_workspace_id
      and p.appointment_id = v_appointment_id
      and p.status = 'confirmed';

    if p_amount_minor > v_available then
      raise exception 'refund_exceeds_net_paid' using errcode = 'P0001';
    end if;
  end if;

  select * into v_pm
  from public.payment_methods
  where id = p_payment_method_id
    and workspace_id = p_workspace_id
    and is_active = true;
  if not found then
    raise exception 'payment_method_not_found' using errcode = 'P0002';
  end if;

  if v_pm.affects_cash_drawer then
    select cs.id into v_session_id
    from public.cash_sessions cs
    where cs.workspace_id = p_workspace_id
      and cs.status = 'open'
    order by cs.opened_at desc
    limit 1
    for share;
    if not found then
      raise exception 'no_open_cash_session' using errcode = 'P0001';
    end if;
  else
    select cs.id into v_session_id
    from public.cash_sessions cs
    where cs.workspace_id = p_workspace_id
      and cs.status = 'open'
    order by cs.opened_at desc
    limit 1;
  end if;

  insert into public.payments (
    workspace_id, appointment_id, customer_id, cash_session_id, payment_method_id,
    income_category_id, kind, amount_minor, status, idempotency_key, notes,
    recorded_by, refund_of_payment_id
  ) values (
    p_workspace_id, v_appointment_id, v_customer_id, v_session_id, p_payment_method_id,
    v_original.income_category_id, 'refund', p_amount_minor, 'confirmed', v_clean_key,
    nullif(trim(coalesce(p_notes, '')), ''), v_uid, p_refund_of_payment_id
  )
  on conflict (workspace_id, idempotency_key) do nothing
  returning id into v_refund_id;

  if v_refund_id is null then
    select id into v_refund_id
    from public.payments
    where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
    return v_refund_id;
  end if;

  perform private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'payment.refund_recorded',
    'payments',
    v_refund_id::text,
    null,
    jsonb_build_object(
      'amount_minor', p_amount_minor,
      'appointment_id', v_appointment_id,
      'refund_of_payment_id', p_refund_of_payment_id
    )
  );

  return v_refund_id;
end;
$$;

revoke execute on function public.register_refund(uuid, uuid, bigint, text, uuid, text, uuid) from public, anon;
grant execute on function public.register_refund(uuid, uuid, bigint, text, uuid, text, uuid) to authenticated;

-- Anular un cobro ya devuelto dejaba un neto negativo.
create or replace function public.void_payment(p_payment_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pay public.payments;
  v_net bigint;
  v_clean_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  select * into v_pay from public.payments where id = p_payment_id for update;
  if not found then
    raise exception 'payment_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_pay.workspace_id, 'payments.void');

  if v_clean_reason is null or length(v_clean_reason) < 3 then
    raise exception 'void_reason_required' using errcode = '22023';
  end if;

  if v_pay.kind = 'payment' and v_pay.status = 'confirmed' then
    if exists (
      select 1 from public.payments r
      where r.workspace_id = v_pay.workspace_id
        and r.refund_of_payment_id = v_pay.id
        and r.status = 'confirmed'
    ) then
      raise exception 'payment_has_refunds' using errcode = 'P0001';
    end if;

    if v_pay.appointment_id is not null then
      perform 1 from public.appointments a where a.id = v_pay.appointment_id for update;
      select coalesce(sum(case when p.kind = 'payment' then p.amount_minor else -p.amount_minor end), 0)
        into v_net
      from public.payments p
      where p.workspace_id = v_pay.workspace_id
        and p.appointment_id = v_pay.appointment_id
        and p.status = 'confirmed';
      if v_net - v_pay.amount_minor < 0 then
        raise exception 'payment_has_refunds' using errcode = 'P0001';
      end if;
    end if;
  end if;

  update public.payments
     set status = 'voided',
         void_reason = v_clean_reason,
         voided_by = v_uid,
         voided_at = now()
   where id = p_payment_id;

  perform private.write_audit_log(
    v_pay.workspace_id,
    v_uid,
    false,
    'payment.voided',
    'payments',
    v_pay.id::text,
    jsonb_build_object('status', 'confirmed', 'amount_minor', v_pay.amount_minor),
    jsonb_build_object('status', 'voided', 'reason', v_clean_reason)
  );
end;
$$;

-- ============================================================================
-- 5. CRM: cuarto segmento (crm_inactive_max_days), ficha completa e indicadores
-- ============================================================================
drop function public.crm_segmented_customers(uuid);

create function public.crm_segmented_customers(p_workspace_id uuid)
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
  open_followup_status text,
  next_action_at timestamptz,
  last_contact_at timestamptz,
  frequent_services text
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
  with base as (
    select
      c.id,
      c.full_name,
      c.phone_e164,
      coalesce(cs.total_visits, 0)::bigint as visits,
      coalesce(cs.total_paid_minor, 0)::bigint as paid,
      cs.last_visit_at as last_visit,
      greatest(0, extract(day from (now() - cs.last_visit_at))::integer) as days_since
    from public.customers c
    left join public.customer_stats cs
      on cs.workspace_id = c.workspace_id and cs.customer_id = c.id
    where c.workspace_id = p_workspace_id
      and c.archived_at is null
      and c.anonymized_at is null
  )
  select
    b.id,
    b.full_name,
    b.phone_e164,
    case
      when b.last_visit is null then 'new'
      when b.days_since <= v_recent_days and b.visits >= 5 then 'vip'
      when b.days_since <= v_recent_days then 'frequent'
      when b.days_since <= v_recover_days then 'at_risk'
      when b.days_since <= v_inactive_days then 'inactive'
      else 'dormant'
    end,
    case when b.last_visit is null then null::integer else b.days_since end,
    b.visits,
    b.paid,
    b.last_visit,
    pv.plate,
    pv.model_label,
    cf.id,
    cf.status,
    cf.next_action_at,
    lc.last_contact,
    fs.names
  from base b
  left join lateral (
    select
      coalesce(v.plate_normalized, 'SIN PATENTE') as plate,
      trim(v.brand || ' ' || v.model) as model_label
    from public.vehicles v
    where v.workspace_id = p_workspace_id
      and v.customer_id = b.id
      and v.archived_at is null
    order by v.created_at asc
    limit 1
  ) pv on true
  left join public.customer_followups cf
    on cf.workspace_id = p_workspace_id
   and cf.customer_id = b.id
   and cf.status in ('pending', 'contacted', 'responded')
  left join lateral (
    select max(fa.created_at) as last_contact
    from public.customer_followups f
    join public.followup_activities fa
      on fa.workspace_id = f.workspace_id and fa.followup_id = f.id
    where f.workspace_id = p_workspace_id
      and f.customer_id = b.id
      and fa.activity_type in ('whatsapp_link_generated', 'call')
  ) lc on true
  left join lateral (
    select string_agg(t.service_name, ', ' order by t.uses desc, t.service_name) as names
    from (
      select aps.service_name_snapshot as service_name, count(*) as uses
      from public.appointments a
      join public.appointment_services aps
        on aps.workspace_id = a.workspace_id and aps.appointment_id = a.id
      where a.workspace_id = p_workspace_id
        and a.customer_id = b.id
        and a.status in ('received', 'in_progress', 'ready', 'delivered')
      group by aps.service_name_snapshot
      order by uses desc, service_name
      limit 2
    ) t
  ) fs on true
  order by (b.last_visit is null) desc, b.days_since desc, b.full_name asc, b.id;
end;
$$;

revoke execute on function public.crm_segmented_customers(uuid) from public, anon;
grant execute on function public.crm_segmented_customers(uuid) to authenticated;

create or replace function public.set_followup_next_action(
  p_followup_id uuid,
  p_next_action_at timestamptz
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
  if v_cf.status not in ('pending', 'contacted', 'responded') then
    raise exception 'followup_closed' using errcode = 'P0001';
  end if;

  update public.customer_followups
     set next_action_at = p_next_action_at
   where id = v_cf.id;

  perform private.write_audit_log(
    v_cf.workspace_id,
    v_uid,
    false,
    'crm.followup_rescheduled',
    'customer_followups',
    v_cf.id::text,
    jsonb_build_object('next_action_at', v_cf.next_action_at),
    jsonb_build_object('next_action_at', p_next_action_at)
  );
end;
$$;

revoke execute on function public.set_followup_next_action(uuid, timestamptz) from public, anon;
grant execute on function public.set_followup_next_action(uuid, timestamptz) to authenticated;

-- Indicadores de fidelización de la propuesta comercial (p_from / p_to inclusive,
-- en la zona horaria del workspace).
create or replace function public.crm_loyalty_metrics(
  p_workspace_id uuid,
  p_from date,
  p_to date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_start timestamptz;
  v_end timestamptz;
  v_new bigint;
  v_returning bigint;
  v_recovered bigint;
  v_avg_days numeric;
  v_return_rate numeric;
begin
  perform private.assert_permission(p_workspace_id, 'crm.read');

  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'invalid_date_range' using errcode = '22023';
  end if;

  select coalesce(w.timezone, 'America/Argentina/Buenos_Aires') into v_tz
  from public.workspaces w where w.id = p_workspace_id;
  v_start := p_from::timestamp at time zone v_tz;
  v_end := (p_to + 1)::timestamp at time zone v_tz;

  with visits as (
    select
      a.customer_id,
      coalesce(a.received_at, a.scheduled_start) as visited_at,
      lag(coalesce(a.received_at, a.scheduled_start)) over w as previous_at
    from public.appointments a
    where a.workspace_id = p_workspace_id
      and a.status in ('received', 'in_progress', 'ready', 'delivered')
    window w as (partition by a.customer_id order by coalesce(a.received_at, a.scheduled_start), a.id)
  ),
  in_period as (
    select customer_id, bool_or(previous_at is null) as is_new
    from visits
    where visited_at >= v_start and visited_at < v_end
    group by customer_id
  ),
  per_customer as (
    select customer_id, count(*) as visit_count
    from visits
    group by customer_id
  )
  select
    (select count(*) from in_period where is_new),
    (select count(*) from in_period where not is_new),
    (select round(avg(extract(epoch from (visited_at - previous_at)) / 86400)::numeric, 1)
       from visits where previous_at is not null),
    (select round(100.0 * count(*) filter (where visit_count > 1) / nullif(count(*), 0), 1)
       from per_customer)
    into v_new, v_returning, v_avg_days, v_return_rate;

  select count(*) into v_recovered
  from public.customer_followups cf
  where cf.workspace_id = p_workspace_id
    and cf.status = 'converted'
    and cf.closed_at >= v_start
    and cf.closed_at < v_end;

  return jsonb_build_object(
    'new_customers', v_new,
    'returning_customers', v_returning,
    'recovered_customers', v_recovered,
    'avg_days_between_visits', v_avg_days,
    'return_rate_pct', v_return_rate
  );
end;
$$;

revoke execute on function public.crm_loyalty_metrics(uuid, date, date) from public, anon;
grant execute on function public.crm_loyalty_metrics(uuid, date, date) to authenticated;

-- ============================================================================
-- 6. Planes y límites (FR-PLT-08)
-- ============================================================================
create or replace function private.feature_limit(p_workspace_id uuid, p_feature_code text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  -- Una excepción del workspace reemplaza al plan. NULL = sin límite.
  select case
    when exists (
      select 1 from public.workspace_feature_overrides o
      where o.workspace_id = p_workspace_id and o.feature_code = p_feature_code
    ) then (
      select o.limit_value::integer from public.workspace_feature_overrides o
      where o.workspace_id = p_workspace_id and o.feature_code = p_feature_code
    )
    else (
      select pf.limit_value::integer
      from public.workspaces w
      join public.organization_subscriptions os
        on os.organization_id = w.organization_id
       and os.status in ('active', 'trialing')
       and (os.ends_at is null or os.ends_at > now())
      join public.plan_features pf
        on pf.plan_id = os.plan_id and pf.feature_code = p_feature_code
      where w.id = p_workspace_id
      limit 1
    )
  end;
$$;

revoke execute on function private.feature_limit(uuid, text) from public, anon, authenticated;

create or replace function private.enforce_member_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer;
begin
  if new.status <> 'active' or (tg_op = 'UPDATE' and old.status = 'active') then
    return new;
  end if;
  v_limit := private.feature_limit(new.workspace_id, 'max_members');
  if v_limit is null then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('max_members:' || new.workspace_id::text, 0));
  if (
    select count(*) from public.workspace_members wm
    where wm.workspace_id = new.workspace_id
      and wm.status = 'active'
      and wm.user_id <> new.user_id
  ) >= v_limit then
    raise exception 'plan_member_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke execute on function private.enforce_member_limit() from public, anon, authenticated;

create trigger trg_workspace_members_plan_limit
  before insert or update of status on public.workspace_members
  for each row execute function private.enforce_member_limit();

create or replace function private.enforce_box_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer;
begin
  if not new.is_active or (tg_op = 'UPDATE' and old.is_active) then
    return new;
  end if;
  v_limit := private.feature_limit(new.workspace_id, 'max_boxes');
  if v_limit is null then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('max_boxes:' || new.workspace_id::text, 0));
  if (
    select count(*) from public.boxes b
    where b.workspace_id = new.workspace_id
      and b.is_active
      and b.id <> new.id
  ) >= v_limit then
    raise exception 'plan_box_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke execute on function private.enforce_box_limit() from public, anon, authenticated;

create trigger trg_boxes_plan_limit
  before insert or update of is_active on public.boxes
  for each row execute function private.enforce_box_limit();

create or replace function public.platform_save_plan(
  p_code text,
  p_name text,
  p_features jsonb,
  p_is_active boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_plan_id uuid;
  v_unknown text;
begin
  perform private.assert_platform_admin();

  if coalesce(p_code, '') !~ '^[a-z0-9_-]{2,32}$' or length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'invalid_plan' using errcode = '22023';
  end if;
  if jsonb_typeof(p_features) is distinct from 'array' then
    raise exception 'invalid_plan' using errcode = '22023';
  end if;

  select f.code into v_unknown
  from jsonb_to_recordset(p_features) as f(code text, enabled boolean, limit_value integer)
  where f.limit_value < 1
     or not exists (select 1 from public.features ft where ft.code = f.code)
  limit 1;
  if found then
    raise exception 'invalid_plan_feature: %', v_unknown using errcode = '22023';
  end if;

  insert into public.plans (code, name, is_active)
  values (p_code, trim(p_name), coalesce(p_is_active, true))
  on conflict (code) do update
    set name = excluded.name, is_active = excluded.is_active
  returning id into v_plan_id;

  insert into public.plan_features (plan_id, feature_code, enabled, limit_value)
  select
    v_plan_id,
    f.code,
    f.code = 'core' or coalesce(f.enabled, false),
    case when ft.kind = 'limit' then f.limit_value end
  from jsonb_to_recordset(p_features) as f(code text, enabled boolean, limit_value integer)
  join public.features ft on ft.code = f.code
  on conflict (plan_id, feature_code) do update
    set enabled = excluded.enabled, limit_value = excluded.limit_value;

  perform private.write_audit_log(
    null, v_uid, true, 'platform.plan_saved', 'plans', v_plan_id::text, null,
    jsonb_build_object('code', p_code, 'name', trim(p_name), 'features', p_features)
  );
  return v_plan_id;
end;
$$;

revoke execute on function public.platform_save_plan(text, text, jsonb, boolean) from public, anon;
grant execute on function public.platform_save_plan(text, text, jsonb, boolean) to authenticated;

create or replace function public.platform_assign_plan(
  p_organization_id uuid,
  p_plan_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_previous uuid;
begin
  perform private.assert_platform_admin();

  perform 1 from public.organizations o where o.id = p_organization_id for update;
  if not found then
    raise exception 'organization_not_found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.plans p where p.id = p_plan_id and p.is_active) then
    raise exception 'plan_not_found_or_inactive' using errcode = 'P0002';
  end if;

  select os.plan_id into v_previous
  from public.organization_subscriptions os
  where os.organization_id = p_organization_id
    and os.status in ('active', 'trialing');

  update public.organization_subscriptions
     set status = 'cancelled', ends_at = now()
   where organization_id = p_organization_id
     and status in ('active', 'trialing');

  insert into public.organization_subscriptions (organization_id, plan_id, status)
  values (p_organization_id, p_plan_id, 'active');

  perform private.write_audit_log(
    null, v_uid, true, 'platform.plan_assigned', 'organizations', p_organization_id::text,
    jsonb_build_object('plan_id', v_previous),
    jsonb_build_object('plan_id', p_plan_id)
  );
end;
$$;

revoke execute on function public.platform_assign_plan(uuid, uuid) from public, anon;
grant execute on function public.platform_assign_plan(uuid, uuid) to authenticated;

-- service_role mantiene acceso operativo sobre los objetos nuevos
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
