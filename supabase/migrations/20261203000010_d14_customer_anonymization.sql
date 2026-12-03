-- D-14: anonimización integral de clientes.
--
-- Las tablas append-only solo admiten reescribir columnas de texto libre, dentro de una operación
-- privilegiada que abre exclusivamente anonymize_customer: exige la marca de la transacción y que
-- la sentencia corra como dueño de la tabla (función security definer). Ningún rol de API cumple ambas.

create or replace function private.privileged_op(p_relid oid, p_op text)
returns boolean
language sql
volatile
set search_path = ''
as $$
  select coalesce(current_setting('boxik.privileged_op', true), '') = p_op
     and (select c.relowner from pg_catalog.pg_class c where c.oid = p_relid)
       = (select r.oid from pg_catalog.pg_roles r where r.rolname = current_user)
$$;
revoke all on function private.privileged_op(oid, text) from public, anon, authenticated;

create or replace function private.prevent_append_only_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and private.privileged_op(tg_relid, 'redaction')
     and (to_jsonb(new) - array['body', 'reason']) = (to_jsonb(old) - array['body', 'reason']) then
    return new;
  end if;
  raise exception '% is append-only', tg_table_name using errcode = '42501';
end;
$$;

create or replace function private.prevent_audit_log_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and private.privileged_op(tg_relid, 'redaction')
     and (to_jsonb(new) - array['before', 'after', 'metadata'])
       = (to_jsonb(old) - array['before', 'after', 'metadata']) then
    return new;
  end if;
  raise exception 'audit_logs is append-only' using errcode = '42501';
end;
$$;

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

  -- D-14: solo notas y motivos; importes, fechas, estados y relaciones quedan intactos
  if tg_table_name = 'payments'
     and private.privileged_op(tg_relid, 'redaction')
     and (to_jsonb(new) - array['notes', 'void_reason'])
       = (to_jsonb(old) - array['notes', 'void_reason']) then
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

-- Reemplaza claves de texto libre o identificatorias y conserva el resto del evento.
create or replace function private.redact_audit_json(p_data jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when p_data is null or jsonb_typeof(p_data) <> 'object' then p_data
    else (
      select coalesce(jsonb_object_agg(
        e.key,
        case
          when e.value <> 'null'::jsonb
            and e.key ~* '^(reason|notes?|body|description|title|reference|full_name|customer_name|phone.*|email|address|plate.*)$'
            then '"[anonimizado]"'::jsonb
          else e.value
        end
      ), '{}'::jsonb)
      from jsonb_each(p_data) as e(key, value)
    )
  end
$$;
revoke all on function private.redact_audit_json(jsonb) from public, anon, authenticated;

create or replace function public.anonymize_customer(p_customer_id uuid)
returns public.customers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.customers;
  v_mark constant text := '[anonimizado]';
  v_first boolean;
  v_appts uuid[];
  v_vehicles uuid[];
  v_followups uuid[];
  v_payments uuid[];
  v_n integer;
  v_total integer := 0;
  v_audit integer := 0;
begin
  select * into v_row from public.customers where id = p_customer_id for update;
  if not found then
    raise exception 'customer_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_row.workspace_id, 'customers.anonymize');
  if not private.actor_has_owner_role(v_row.workspace_id) then
    raise exception 'owner_required' using errcode = '42501';
  end if;

  v_first := v_row.anonymized_at is null;

  -- Es idempotente: repetirla completa lo que haya quedado o se haya cargado después.
  update public.customers
     set full_name = 'Cliente anonimizado',
         phone_raw = null,
         phone_e164 = null,
         email = null,
         notes = null,
         anonymized_at = coalesce(anonymized_at, now()),
         archived_at = coalesce(archived_at, now())
   where id = p_customer_id
     and (v_first or phone_raw is not null or phone_e164 is not null or email is not null
          or notes is not null or full_name <> 'Cliente anonimizado')
   returning * into v_row;
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;
  if v_n = 0 then
    select * into v_row from public.customers where id = p_customer_id;
  end if;

  -- Solo los vehículos cuyo titular actual es este cliente. Los transferidos son de un tercero.
  select coalesce(array_agg(v.id), '{}') into v_vehicles
  from public.vehicles v where v.workspace_id = v_row.workspace_id and v.customer_id = v_row.id;
  select coalesce(array_agg(a.id), '{}') into v_appts
  from public.appointments a where a.workspace_id = v_row.workspace_id and a.customer_id = v_row.id;
  select coalesce(array_agg(f.id), '{}') into v_followups
  from public.customer_followups f where f.workspace_id = v_row.workspace_id and f.customer_id = v_row.id;
  select coalesce(array_agg(p.id), '{}') into v_payments
  from public.payments p
  where p.workspace_id = v_row.workspace_id
    and (p.appointment_id = any (v_appts) or (p.appointment_id is null and p.customer_id = v_row.id));

  update public.vehicles
     set plate_format = 'unplated', plate_raw = null, plate_normalized = null, notes = null,
         archived_at = coalesce(archived_at, now())
   where workspace_id = v_row.workspace_id and id = any (v_vehicles)
     and (plate_format <> 'unplated' or notes is not null or archived_at is null);
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  update public.appointments
     set notes = null,
         cancellation_reason = case when cancellation_reason is not null then v_mark end,
         off_hours_reason = case when off_hours_reason is not null then v_mark end
   where workspace_id = v_row.workspace_id and id = any (v_appts)
     and (notes is not null or cancellation_reason <> v_mark or off_hours_reason <> v_mark);
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  -- Un cliente anonimizado no se puede contactar: se cierra el seguimiento abierto
  update public.customer_followups
     set reason = case when reason is not null then v_mark end,
         next_action_at = null,
         status = case when closed_at is null then 'dismissed' else status end,
         closed_at = coalesce(closed_at, now())
   where workspace_id = v_row.workspace_id and id = any (v_followups)
     and (reason <> v_mark or next_action_at is not null or closed_at is null);
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  perform set_config('boxik.privileged_op', 'redaction', true);

  update public.followup_activities
     set body = v_mark
   where workspace_id = v_row.workspace_id and followup_id = any (v_followups) and body <> v_mark;
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  update public.appointment_status_events
     set reason = v_mark
   where workspace_id = v_row.workspace_id and appointment_id = any (v_appts)
     and reason is not null
     and reason not in (v_mark, 'Reserva creada', 'Recepción directa sin turno previo');
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  update public.payments
     set notes = case when notes is not null then v_mark end,
         void_reason = case when void_reason is not null then v_mark end
   where workspace_id = v_row.workspace_id and id = any (v_payments)
     and (notes <> v_mark or void_reason <> v_mark);
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  -- El evento original conserva actor, acción, entidad, fecha e importes; queda la marca de redacción
  update public.audit_logs al
     set before = private.redact_audit_json(al.before),
         after = private.redact_audit_json(al.after),
         metadata = private.redact_audit_json(al.metadata)
           || jsonb_build_object('redacted_at', now(), 'redaction', 'customer_anonymized')
   where al.workspace_id = v_row.workspace_id
     and (
       (al.entity_type = 'customers' and al.entity_id = v_row.id::text)
       or (al.entity_type = 'vehicles' and al.entity_id = any (v_vehicles::text[])
           and (al.action <> 'vehicle.owner_transferred'
                or v_row.id::text in (al.before ->> 'customer_id', al.after ->> 'customer_id')))
       or (al.entity_type = 'vehicles' and al.action = 'vehicle.owner_transferred'
           and v_row.id::text in (al.before ->> 'customer_id', al.after ->> 'customer_id'))
       or (al.entity_type = 'appointments' and al.entity_id = any (v_appts::text[]))
       or (al.entity_type = 'customer_followups' and al.entity_id = any (v_followups::text[]))
       or (al.entity_type = 'payments' and al.entity_id = any (v_payments::text[]))
     )
     and (
       private.redact_audit_json(al.before) is distinct from al.before
       or private.redact_audit_json(al.after) is distinct from al.after
       or private.redact_audit_json(al.metadata) is distinct from al.metadata
     );
  get diagnostics v_audit = row_count;

  perform set_config('boxik.privileged_op', '', true);

  if v_first or v_total + v_audit > 0 then
    perform private.write_audit_log(
      v_row.workspace_id, v_uid, false, 'customer.anonymized', 'customers', v_row.id::text, null,
      jsonb_build_object(
        'anonymized_at', v_row.anonymized_at, 'law', '25326', 'repeated', not v_first,
        'records_changed', v_total, 'audit_entries_redacted', v_audit
      )
    );
  end if;

  return v_row;
end;
$$;
