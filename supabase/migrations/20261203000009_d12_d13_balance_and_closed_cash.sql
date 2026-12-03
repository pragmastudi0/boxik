-- D-12: un cobro no puede superar el saldo del turno.
-- D-13: una caja cerrada es inmutable; se corrige con operaciones compensatorias posteriores.
--
-- Corrección de registro: fila nueva, vinculada al original, sin sesión de caja (no mueve efectivo).
--   payments: kind = 'refund' + is_correction, para que todos los saldos la resten igual que una devolución.
--   expenses / cash_movements: correction_of_*; los reportes la restan del original.
-- Devolución efectiva: register_refund, con sesión abierta si el medio afecta el cajón.

alter table public.payments
  add column is_correction boolean not null default false,
  add constraint payments_correction_check check (
    not is_correction
    or (kind = 'refund' and refund_of_payment_id is not null and cash_session_id is null)
  );

alter table public.expenses
  add column correction_of_expense_id uuid,
  add constraint expenses_correction_fkey foreign key (workspace_id, correction_of_expense_id)
    references public.expenses (workspace_id, id) on delete restrict,
  add constraint expenses_correction_check check (
    correction_of_expense_id is null or (cash_session_id is null and correction_of_expense_id <> id)
  );
create index idx_expenses_correction on public.expenses (workspace_id, correction_of_expense_id)
  where correction_of_expense_id is not null;

alter table public.cash_movements
  alter column cash_session_id drop not null,
  add column correction_of_movement_id uuid,
  add constraint cash_movements_correction_fkey foreign key (workspace_id, correction_of_movement_id)
    references public.cash_movements (workspace_id, id) on delete restrict,
  add constraint cash_movements_correction_check check (
    (correction_of_movement_id is null and cash_session_id is not null)
    or (correction_of_movement_id is not null and cash_session_id is null and correction_of_movement_id <> id)
  );
create index idx_cash_movements_correction on public.cash_movements (workspace_id, correction_of_movement_id)
  where correction_of_movement_id is not null;

-- Nada entra en una sesión cerrada, ni siquiera si se cierra mientras se registra.
create or replace function private.require_open_cash_session()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_status text;
begin
  if new.cash_session_id is not null then
    select cs.status into v_status
    from public.cash_sessions cs
    where cs.id = new.cash_session_id and cs.workspace_id = new.workspace_id
    for share;
    if v_status is distinct from 'open' then
      raise exception 'cash_session_not_open' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
create trigger trg_payments_open_session before insert on public.payments
  for each row execute function private.require_open_cash_session();
create trigger trg_expenses_open_session before insert on public.expenses
  for each row execute function private.require_open_cash_session();
create trigger trg_cash_movements_open_session before insert on public.cash_movements
  for each row execute function private.require_open_cash_session();

create or replace function private.prevent_financial_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_session_status text;
begin
  if tg_op = 'DELETE' then
    raise exception 'financial records cannot be deleted' using errcode = '42501';
  end if;

  if tg_table_name = 'cash_sessions' then
    if old.status = 'closed' then
      raise exception 'closed cash session is immutable' using errcode = '42501';
    end if;
    return new;
  end if;

  -- payments, expenses, cash_movements: solo se admite transición confirmed -> voided sin alterar importes ni referencias
  if old.status = 'voided' then
    raise exception 'already_voided' using errcode = '42501';
  end if;

  -- D-13: anular dentro de una caja cerrada alteraría un arqueo histórico
  if old.cash_session_id is not null then
    select cs.status into v_session_status
    from public.cash_sessions cs
    where cs.id = old.cash_session_id and cs.workspace_id = old.workspace_id
    for share;
    if v_session_status = 'closed' then
      raise exception 'cash_session_closed_use_correction' using errcode = 'P0001';
    end if;
  end if;

  if new.status <> 'voided'
     or nullif(trim(coalesce(new.void_reason, '')), '') is null
     or new.voided_by is null
     or new.voided_at is null then
    raise exception 'financial records can only be voided with reason and actor' using errcode = '42501';
  end if;

  if new.workspace_id is distinct from old.workspace_id
     or new.amount_minor is distinct from old.amount_minor
     or new.idempotency_key is distinct from old.idempotency_key
     or new.cash_session_id is distinct from old.cash_session_id
     or new.occurred_at is distinct from old.occurred_at then
    raise exception 'immutable financial columns cannot change' using errcode = '42501';
  end if;

  return new;
end;
$function$;

-- Cobrado neto: cobros confirmados - devoluciones y correcciones confirmadas.
create or replace function private.appointment_net_paid(p_workspace_id uuid, p_appointment_id uuid)
returns bigint
language sql
volatile
security definer
set search_path = ''
as $$
  select coalesce(sum(case when p.kind = 'payment' then p.amount_minor else -p.amount_minor end), 0)::bigint
  from public.payments p
  where p.workspace_id = p_workspace_id
    and p.appointment_id = p_appointment_id
    and p.status = 'confirmed'
$$;
revoke all on function private.appointment_net_paid(uuid, uuid) from public, anon, authenticated;

create or replace function public.register_payment(p_workspace_id uuid, p_payment_method_id uuid, p_amount_minor bigint, p_idempotency_key text, p_appointment_id uuid DEFAULT NULL::uuid, p_customer_id uuid DEFAULT NULL::uuid, p_income_category_id uuid DEFAULT NULL::uuid, p_reference text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_clean_key text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_existing_id uuid;
  v_pm public.payment_methods;
  v_session_id uuid;
  v_resolved_customer_id uuid := p_customer_id;
  v_appt_customer_id uuid;
  v_payment_id uuid;
  v_total bigint;
  v_net bigint;
begin
  perform private.assert_permission(p_workspace_id, 'payments.create');

  if v_clean_key is null then
    raise exception 'idempotency_key_required' using errcode = '22023';
  end if;

  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'invalid_payment_amount' using errcode = '22023';
  end if;

  select id into v_existing_id
  from public.payments
  where workspace_id = p_workspace_id
    and idempotency_key = v_clean_key;

  if found then
    return v_existing_id;
  end if;

  select * into v_pm
  from public.payment_methods
  where id = p_payment_method_id
    and workspace_id = p_workspace_id
    and is_active = true;

  if not found then
    raise exception 'payment_method_not_found' using errcode = 'P0002';
  end if;

  if p_appointment_id is not null then
    -- El bloqueo del turno serializa los cobros simultáneos
    select a.customer_id, a.total_minor into v_appt_customer_id, v_total
    from public.appointments a
    where a.id = p_appointment_id
      and a.workspace_id = p_workspace_id
    for update;
    if not found then
      raise exception 'appointment_not_found' using errcode = 'P0002';
    end if;
    -- Un reintento con la misma clave pudo confirmarse mientras esperábamos el bloqueo
    select id into v_existing_id
    from public.payments
    where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
    if found then
      return v_existing_id;
    end if;

    v_net := private.appointment_net_paid(p_workspace_id, p_appointment_id);
    if p_amount_minor > v_total - v_net then
      raise exception 'payment_exceeds_balance' using errcode = 'P0001';
    end if;
    v_resolved_customer_id := coalesce(v_resolved_customer_id, v_appt_customer_id);
  elsif v_resolved_customer_id is not null then
    if not exists (
      select 1 from public.customers c
      where c.id = v_resolved_customer_id and c.workspace_id = p_workspace_id
    ) then
      raise exception 'customer_not_found' using errcode = 'P0002';
    end if;
  end if;

  if p_income_category_id is not null then
    if not exists (
      select 1 from public.income_categories ic
      where ic.id = p_income_category_id and ic.workspace_id = p_workspace_id and ic.is_active = true
    ) then
      raise exception 'income_category_not_found' using errcode = 'P0002';
    end if;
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
    workspace_id,
    appointment_id,
    customer_id,
    cash_session_id,
    payment_method_id,
    income_category_id,
    kind,
    amount_minor,
    status,
    idempotency_key,
    reference,
    notes,
    recorded_by
  ) values (
    p_workspace_id,
    p_appointment_id,
    v_resolved_customer_id,
    v_session_id,
    p_payment_method_id,
    p_income_category_id,
    'payment',
    p_amount_minor,
    'confirmed',
    v_clean_key,
    nullif(trim(coalesce(p_reference, '')), ''),
    nullif(trim(coalesce(p_notes, '')), ''),
    v_uid
  )
  on conflict (workspace_id, idempotency_key) do nothing
  returning id into v_payment_id;

  if v_payment_id is null then
    select id into v_payment_id
    from public.payments
    where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
    return v_payment_id;
  end if;

  perform private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'payment.recorded',
    'payments',
    v_payment_id::text,
    null,
    jsonb_build_object(
      'amount_minor', p_amount_minor,
      'payment_method', v_pm.name,
      'appointment_id', p_appointment_id,
      'cash_session_id', v_session_id
    )
  );

  return v_payment_id;
end;
$function$;

create or replace function public.register_refund(p_workspace_id uuid, p_payment_method_id uuid, p_amount_minor bigint, p_idempotency_key text, p_appointment_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text, p_refund_of_payment_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

    -- Un reintento con la misma clave pudo confirmarse mientras esperábamos el bloqueo
    select id into v_existing_id
    from public.payments
    where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
    if found then
      return v_existing_id;
    end if;

    if nullif(trim(coalesce(p_notes, '')), '') is null and exists (
      select 1 from public.cash_sessions cs
      where cs.id = v_original.cash_session_id
        and cs.workspace_id = p_workspace_id
        and cs.status = 'closed'
    ) then
      raise exception 'refund_reason_required' using errcode = '22023';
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

    select id into v_existing_id
    from public.payments
    where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
    if found then
      return v_existing_id;
    end if;

    -- D-13: lo cobrado en una caja cerrada se devuelve contra su cobro original
    if p_refund_of_payment_id is null and exists (
      select 1
      from public.payments p
      join public.cash_sessions cs on cs.id = p.cash_session_id and cs.workspace_id = p.workspace_id
      where p.workspace_id = p_workspace_id
        and p.appointment_id = v_appointment_id
        and p.kind = 'payment' and p.status = 'confirmed' and cs.status = 'closed'
    ) then
      raise exception 'refund_target_required' using errcode = '22023';
    end if;

    v_available := private.appointment_net_paid(p_workspace_id, v_appointment_id);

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
$function$;

create or replace function public.void_payment(p_payment_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_pay public.payments;
  v_net bigint;
  v_total bigint;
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

  -- Anular una devolución o corrección vuelve a sumar el cobro: tampoco puede exceder el total
  if v_pay.kind = 'refund' and v_pay.status = 'confirmed' and v_pay.appointment_id is not null then
    select a.total_minor into v_total
    from public.appointments a where a.id = v_pay.appointment_id for update;
    if private.appointment_net_paid(v_pay.workspace_id, v_pay.appointment_id) + v_pay.amount_minor > v_total then
      raise exception 'payment_exceeds_balance' using errcode = 'P0001';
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
$function$;

-- Quitar servicios no puede dejar un turno cobrado por encima de su total.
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

  if v_total < v_appt.total_minor
     and private.appointment_net_paid(v_appt.workspace_id, v_appt.id) > v_total then
    raise exception 'total_below_paid' using errcode = 'P0001';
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

-- Corrección de un error de registro sobre un movimiento de una caja cerrada.
create or replace function public.register_correction(
  p_source_type text,
  p_source_id uuid,
  p_amount_minor bigint,
  p_reason text,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_key text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_pay public.payments;
  v_exp public.expenses;
  v_mov public.cash_movements;
  v_ws uuid;
  v_session uuid;
  v_original bigint;
  v_reversed bigint;
  v_id uuid;
begin
  if p_source_type = 'payment' then
    select * into v_pay from public.payments where id = p_source_id for update;
    v_ws := v_pay.workspace_id; v_session := v_pay.cash_session_id; v_original := v_pay.amount_minor;
  elsif p_source_type = 'expense' then
    select * into v_exp from public.expenses where id = p_source_id for update;
    v_ws := v_exp.workspace_id; v_session := v_exp.cash_session_id; v_original := v_exp.amount_minor;
  elsif p_source_type = 'cash_movement' then
    select * into v_mov from public.cash_movements where id = p_source_id for update;
    v_ws := v_mov.workspace_id; v_session := v_mov.cash_session_id; v_original := v_mov.amount_minor;
  else
    raise exception 'invalid_correction_source' using errcode = '22023';
  end if;
  if v_ws is null then
    raise exception 'correction_source_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_ws, case p_source_type
    when 'payment' then 'payments.void' when 'expense' then 'expenses.manage' else 'cash.operate' end);

  if v_key is null then
    raise exception 'idempotency_key_required' using errcode = '22023';
  end if;
  if v_reason is null or length(v_reason) < 3 then
    raise exception 'correction_reason_required' using errcode = '22023';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'invalid_correction_amount' using errcode = '22023';
  end if;

  v_id := case p_source_type
    when 'payment' then (select p.id from public.payments p where p.workspace_id = v_ws and p.idempotency_key = v_key)
    when 'expense' then (select e.id from public.expenses e where e.workspace_id = v_ws and e.idempotency_key = v_key)
    else (select m.id from public.cash_movements m where m.workspace_id = v_ws and m.idempotency_key = v_key)
  end;
  if v_id is not null then
    return v_id;
  end if;

  if coalesce(v_pay.status, v_exp.status, v_mov.status) <> 'confirmed' then
    raise exception 'already_voided' using errcode = 'P0001';
  end if;
  if v_pay.kind = 'refund'
     or v_exp.correction_of_expense_id is not null
     or v_mov.correction_of_movement_id is not null then
    raise exception 'invalid_correction_source' using errcode = '22023';
  end if;
  -- Con la caja abierta (o sin caja) corresponde anular
  if not exists (
    select 1 from public.cash_sessions cs
    where cs.id = v_session and cs.workspace_id = v_ws and cs.status = 'closed'
  ) then
    raise exception 'correction_requires_closed_session' using errcode = 'P0001';
  end if;

  if p_source_type = 'payment' then
    select coalesce(sum(r.amount_minor), 0) into v_reversed from public.payments r
    where r.workspace_id = v_ws and r.refund_of_payment_id = v_pay.id and r.status = 'confirmed';
  elsif p_source_type = 'expense' then
    select coalesce(sum(r.amount_minor), 0) into v_reversed from public.expenses r
    where r.workspace_id = v_ws and r.correction_of_expense_id = v_exp.id and r.status = 'confirmed';
  else
    select coalesce(sum(r.amount_minor), 0) into v_reversed from public.cash_movements r
    where r.workspace_id = v_ws and r.correction_of_movement_id = v_mov.id and r.status = 'confirmed';
  end if;
  if p_amount_minor > v_original - v_reversed then
    raise exception 'correction_exceeds_available' using errcode = 'P0001';
  end if;

  if p_source_type = 'payment' then
    if v_pay.appointment_id is not null then
      perform 1 from public.appointments a where a.id = v_pay.appointment_id for update;
      if p_amount_minor > private.appointment_net_paid(v_ws, v_pay.appointment_id) then
        raise exception 'correction_exceeds_available' using errcode = 'P0001';
      end if;
    end if;
    insert into public.payments (
      workspace_id, appointment_id, customer_id, cash_session_id, payment_method_id, income_category_id,
      kind, amount_minor, status, idempotency_key, notes, recorded_by, refund_of_payment_id, is_correction
    ) values (
      v_ws, v_pay.appointment_id, v_pay.customer_id, null, v_pay.payment_method_id, v_pay.income_category_id,
      'refund', p_amount_minor, 'confirmed', v_key, v_reason, v_uid, v_pay.id, true
    ) returning id into v_id;
  elsif p_source_type = 'expense' then
    insert into public.expenses (
      workspace_id, cash_session_id, payment_method_id, expense_category_id, amount_minor,
      description, status, idempotency_key, recorded_by, correction_of_expense_id
    ) values (
      v_ws, null, v_exp.payment_method_id, v_exp.expense_category_id, p_amount_minor,
      v_reason, 'confirmed', v_key, v_uid, v_exp.id
    ) returning id into v_id;
  else
    insert into public.cash_movements (
      workspace_id, cash_session_id, movement_type, amount_minor, reason, status,
      idempotency_key, recorded_by, correction_of_movement_id
    ) values (
      v_ws, null, v_mov.movement_type, p_amount_minor, v_reason, 'confirmed', v_key, v_uid, v_mov.id
    ) returning id into v_id;
  end if;

  perform private.write_audit_log(
    v_ws, v_uid, false, p_source_type || '.correction_recorded',
    case p_source_type when 'payment' then 'payments' when 'expense' then 'expenses' else 'cash_movements' end,
    v_id::text, null,
    jsonb_build_object(
      'correction_of', p_source_id, 'closed_session_id', v_session,
      'amount_minor', p_amount_minor, 'reason', v_reason
    )
  );
  return v_id;
end;
$$;
revoke execute on function public.register_correction(text, uuid, bigint, text, text) from public, anon;
grant execute on function public.register_correction(text, uuid, bigint, text, text) to authenticated;

-- Solo informa: no modifica ningún registro histórico.
create or replace function public.finance_inconsistencies(p_workspace_id uuid)
returns table (
  issue text, record_id uuid, amount_minor bigint, occurred_at timestamptz, suggestion text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_permission(p_workspace_id, 'finance.reports');
  return query
  select 'overpaid_appointment'::text, ab.appointment_id, ab.net_paid_minor - ab.total_minor, a.scheduled_start,
         'refund_or_correct_excess'::text
  from public.appointment_balances ab
  join public.appointments a on a.id = ab.appointment_id and a.workspace_id = ab.workspace_id
  where ab.workspace_id = p_workspace_id and ab.net_paid_minor > ab.total_minor
  union all
  select 'voided_after_close'::text, x.id, x.amount, x.voided_at, 'review_closed_session'::text
  from (
    select p.workspace_id, p.id, p.amount_minor as amount, p.voided_at, p.cash_session_id from public.payments p where p.status = 'voided'
    union all
    select e.workspace_id, e.id, e.amount_minor, e.voided_at, e.cash_session_id from public.expenses e where e.status = 'voided'
    union all
    select m.workspace_id, m.id, m.amount_minor, m.voided_at, m.cash_session_id from public.cash_movements m where m.status = 'voided'
  ) x
  join public.cash_sessions cs on cs.id = x.cash_session_id and cs.workspace_id = x.workspace_id
  where x.workspace_id = p_workspace_id and cs.status = 'closed' and x.voided_at > cs.closed_at
  order by 4 desc;
end;
$$;
revoke execute on function public.finance_inconsistencies(uuid) from public, anon;
grant execute on function public.finance_inconsistencies(uuid) to authenticated;

-- Reportes: devoluciones y correcciones por separado; egresos netos de correcciones.
create or replace function public.finance_report(p_workspace_id uuid, p_period text DEFAULT 'day'::text, p_ref_date date DEFAULT CURRENT_DATE)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tz text;
  v_start timestamptz;
  v_end timestamptz;
  v_gross_revenue bigint := 0;
  v_refunds bigint := 0;
  v_corrections bigint := 0;
  v_net_revenue bigint := 0;
  v_expenses bigint := 0;
  v_by_method jsonb;
  v_by_expense_cat jsonb;
  v_cash_deposits bigint := 0;
  v_cash_withdrawals bigint := 0;
begin
  perform private.assert_permission(p_workspace_id, 'finance.reports');

  select coalesce(timezone, 'America/Argentina/Buenos_Aires') into v_tz
  from public.workspaces where id = p_workspace_id;

  if p_period = 'week' then
    v_start := (date_trunc('week', p_ref_date::timestamp) at time zone v_tz);
    v_end := v_start + interval '7 days';
  elsif p_period = 'month' then
    v_start := (date_trunc('month', p_ref_date::timestamp) at time zone v_tz);
    v_end := ((date_trunc('month', p_ref_date::timestamp) + interval '1 month') at time zone v_tz);
  else
    v_start := (p_ref_date::timestamp at time zone v_tz);
    v_end := v_start + interval '1 day';
  end if;

  select
    coalesce(sum(p.amount_minor) filter (where p.kind = 'payment'), 0),
    coalesce(sum(p.amount_minor) filter (where p.kind = 'refund' and not p.is_correction), 0),
    coalesce(sum(p.amount_minor) filter (where p.is_correction), 0)
    into v_gross_revenue, v_refunds, v_corrections
  from public.payments p
  where p.workspace_id = p_workspace_id
    and p.status = 'confirmed'
    and p.occurred_at >= v_start
    and p.occurred_at < v_end;

  v_net_revenue := v_gross_revenue - v_refunds - v_corrections;

  select coalesce(sum(case when e.correction_of_expense_id is null then e.amount_minor else -e.amount_minor end), 0)
    into v_expenses
  from public.expenses e
  where e.workspace_id = p_workspace_id
    and e.status = 'confirmed'
    and e.occurred_at >= v_start
    and e.occurred_at < v_end;

  select coalesce(jsonb_agg(jsonb_build_object(
    'method_id', pm.id,
    'method_name', pm.name,
    'net_minor', coalesce(t.net_minor, 0)
  ) order by pm.sort_order asc), '[]'::jsonb)
    into v_by_method
  from public.payment_methods pm
  left join (
    select
      p.payment_method_id,
      sum(case when p.kind = 'payment' then p.amount_minor else -p.amount_minor end) as net_minor
    from public.payments p
    where p.workspace_id = p_workspace_id
      and p.status = 'confirmed'
      and p.occurred_at >= v_start
      and p.occurred_at < v_end
    group by p.payment_method_id
  ) t on t.payment_method_id = pm.id
  where pm.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'category_id', ec.id,
    'category_name', ec.name,
    'total_minor', coalesce(t.total_minor, 0)
  ) order by coalesce(t.total_minor, 0) desc, ec.name asc), '[]'::jsonb)
    into v_by_expense_cat
  from public.expense_categories ec
  left join (
    select e.expense_category_id, sum(case when e.correction_of_expense_id is null then e.amount_minor else -e.amount_minor end) as total_minor
    from public.expenses e
    where e.workspace_id = p_workspace_id
      and e.status = 'confirmed'
      and e.occurred_at >= v_start
      and e.occurred_at < v_end
    group by e.expense_category_id
  ) t on t.expense_category_id = ec.id
  where ec.workspace_id = p_workspace_id;

  select
    coalesce(sum(case when cm.correction_of_movement_id is null then cm.amount_minor else -cm.amount_minor end)
      filter (where cm.movement_type in ('deposit', 'adjustment_in')), 0),
    coalesce(sum(case when cm.correction_of_movement_id is null then cm.amount_minor else -cm.amount_minor end)
      filter (where cm.movement_type in ('withdrawal', 'adjustment_out')), 0)
    into v_cash_deposits, v_cash_withdrawals
  from public.cash_movements cm
  where cm.workspace_id = p_workspace_id
    and cm.status = 'confirmed'
    and cm.occurred_at >= v_start
    and cm.occurred_at < v_end;

  return jsonb_build_object(
    'period', p_period,
    'range_start', v_start,
    'range_end', v_end,
    'gross_revenue_minor', v_gross_revenue,
    'refunds_minor', v_refunds,
    'corrections_minor', v_corrections,
    'net_revenue_minor', v_net_revenue,
    'expenses_minor', v_expenses,
    'net_result_minor', v_net_revenue - v_expenses,
    'by_payment_method', v_by_method,
    'by_expense_category', v_by_expense_cat,
    'cash_movements_summary', jsonb_build_object(
      'deposits_minor', v_cash_deposits,
      'withdrawals_minor', v_cash_withdrawals
    )
  );
end;
$function$;

create or replace function public.revenue_series(p_workspace_id uuid, p_period text DEFAULT 'month'::text, p_ref_date date DEFAULT CURRENT_DATE)
 RETURNS TABLE(bucket_date date, revenue_minor bigint, expenses_minor bigint, net_minor bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tz text;
  v_date_from date;
  v_date_to date;
begin
  perform private.assert_permission(p_workspace_id, 'dashboard.finance');

  select coalesce(timezone, 'America/Argentina/Buenos_Aires') into v_tz
  from public.workspaces where id = p_workspace_id;

  if p_period = 'week' then
    v_date_from := date_trunc('week', p_ref_date::timestamp)::date;
    v_date_to := v_date_from + 6;
  elsif p_period = 'day' then
    v_date_from := p_ref_date - 6;
    v_date_to := p_ref_date;
  else
    v_date_from := date_trunc('month', p_ref_date::timestamp)::date;
    v_date_to := (date_trunc('month', p_ref_date::timestamp) + interval '1 month - 1 day')::date;
  end if;

  return query
  with days as (
    select gs::date as d
    from generate_series(v_date_from::timestamp, v_date_to::timestamp, interval '1 day') as gs
  ),
  rev as (
    select
      (p.occurred_at at time zone v_tz)::date as d,
      sum(case when p.kind = 'payment' then p.amount_minor else -p.amount_minor end)::bigint as total
    from public.payments p
    where p.workspace_id = p_workspace_id
      and p.status = 'confirmed'
      and (p.occurred_at at time zone v_tz)::date between v_date_from and v_date_to
    group by 1
  ),
  exp as (
    select
      (e.occurred_at at time zone v_tz)::date as d,
      sum(case when e.correction_of_expense_id is null then e.amount_minor else -e.amount_minor end)::bigint as total
    from public.expenses e
    where e.workspace_id = p_workspace_id
      and e.status = 'confirmed'
      and (e.occurred_at at time zone v_tz)::date between v_date_from and v_date_to
    group by 1
  )
  select
    days.d as bucket_date,
    coalesce(rev.total, 0)::bigint as revenue_minor,
    coalesce(exp.total, 0)::bigint as expenses_minor,
    (coalesce(rev.total, 0) - coalesce(exp.total, 0))::bigint as net_minor
  from days
  left join rev on rev.d = days.d
  left join exp on exp.d = days.d
  order by days.d asc;
end;
$function$;
