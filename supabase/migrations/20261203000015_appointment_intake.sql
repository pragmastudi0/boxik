-- Alta rápida integrada al turno: buscar cliente y vehículo, y registrar los que falten en la misma
-- operación que reserva el turno o recibe el vehículo.
-- La reserva sigue en boxik.create_appointment: esta RPC solo orquesta las altas, en una única
-- transacción. Si la reserva falla, no quedan cliente ni vehículo creados.

-- ============================================================================
-- 1. Idempotencia de la operación completa (doble clic, reintentos, red inestable)
-- ============================================================================

create table boxik.appointment_intake_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references boxik.workspaces (id) on delete cascade,
  idempotency_key text not null check (length(idempotency_key) between 8 and 100),
  appointment_id uuid not null,
  customer_id uuid not null,
  vehicle_id uuid not null,
  created_customer boolean not null,
  created_vehicle boolean not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint appointment_intake_requests_key unique (workspace_id, idempotency_key),
  foreign key (workspace_id, appointment_id) references boxik.appointments (workspace_id, id) on delete cascade,
  foreign key (workspace_id, customer_id) references boxik.customers (workspace_id, id) on delete cascade,
  foreign key (workspace_id, vehicle_id) references boxik.vehicles (workspace_id, id) on delete cascade
);

create index appointment_intake_requests_appointment_idx
  on boxik.appointment_intake_requests (workspace_id, appointment_id);

create trigger trg_appointment_intake_requests_immutable_ws
  before update on boxik.appointment_intake_requests
  for each row execute function boxik_private.prevent_workspace_change();

alter table boxik.appointment_intake_requests enable row level security;
alter table boxik.appointment_intake_requests force row level security;
-- Sin acceso directo: solo la RPC la usa
revoke all on table boxik.appointment_intake_requests from public, anon, authenticated;

-- ============================================================================
-- 2. Búsqueda por patente, teléfono o nombre (dentro del workspace, con RLS del usuario)
-- ============================================================================

create or replace function boxik.search_intake(p_workspace_id uuid, p_term text, p_limit integer default 8)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_term text := trim(coalesce(p_term, ''));
  v_plate text := upper(regexp_replace(coalesce(p_term, ''), '[^A-Za-z0-9]', '', 'g'));
  v_digits text := regexp_replace(coalesce(p_term, ''), '[^0-9]', '', 'g');
  v_name text;
  v_limit integer := least(greatest(coalesce(p_limit, 8), 1), 20);
  v_result jsonb;
begin
  if p_workspace_id is null or length(v_term) < 2 then
    return '[]'::jsonb;
  end if;

  -- Comodines del usuario escapados para ilike
  v_name := '%' || replace(replace(replace(v_term, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  with plate_hits as (
    select v.customer_id, min(case when v.plate_normalized = v_plate then 0 else 1 end) as rank
    from boxik.vehicles v
    where v.workspace_id = p_workspace_id
      and v.archived_at is null
      and length(v_plate) >= 3
      and v.plate_normalized like v_plate || '%'
    group by v.customer_id
  ),
  phone_hits as (
    select c.id as customer_id, 2 as rank
    from boxik.customers c
    where c.workspace_id = p_workspace_id
      and length(v_digits) >= 6
      and c.phone_e164 is not null
      and position(v_digits in regexp_replace(c.phone_e164, '[^0-9]', '', 'g')) > 0
  ),
  name_hits as (
    select c.id as customer_id, 3 as rank
    from boxik.customers c
    where c.workspace_id = p_workspace_id
      and c.full_name ilike v_name
  ),
  hits as (
    select h.customer_id, min(h.rank) as rank
    from (
      select * from plate_hits
      union all select * from phone_hits
      union all select * from name_hits
    ) h
    group by h.customer_id
  ),
  picked as (
    select c.id, c.full_name, c.phone_e164, h.rank
    from hits h
    join boxik.customers c on c.id = h.customer_id and c.workspace_id = p_workspace_id
    where c.archived_at is null and c.anonymized_at is null
    order by h.rank, c.full_name
    limit v_limit
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'customer_id', p.id,
      'full_name', p.full_name,
      'phone_e164', p.phone_e164,
      'match', case p.rank when 0 then 'plate_exact' when 1 then 'plate' when 2 then 'phone' else 'name' end,
      'vehicles', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', v.id,
            'plate_normalized', v.plate_normalized,
            'plate_format', v.plate_format,
            'vehicle_type', v.vehicle_type,
            'brand', v.brand,
            'model', v.model,
            'color', v.color,
            'plate_exact', length(v_plate) >= 3 and v.plate_normalized = v_plate
          )
          order by (v.plate_normalized = v_plate) desc nulls last, v.created_at desc
        )
        from boxik.vehicles v
        where v.workspace_id = p_workspace_id and v.customer_id = p.id and v.archived_at is null
      ), '[]'::jsonb)
    )
    order by p.rank, p.full_name
  ), '[]'::jsonb)
  into v_result
  from picked p;

  return v_result;
end;
$$;

revoke execute on function boxik.search_intake(uuid, text, integer) from public, anon;
grant execute on function boxik.search_intake(uuid, text, integer) to authenticated;

-- ============================================================================
-- 3. Turno o recepción con alta de cliente y vehículo, atómico e idempotente
-- ============================================================================

create or replace function boxik.create_appointment_with_intake(
  p_workspace_id uuid,
  p_idempotency_key text,
  p_customer_id uuid default null,
  p_new_customer jsonb default null,
  p_vehicle_id uuid default null,
  p_new_vehicle jsonb default null,
  p_box_id uuid default null,
  p_scheduled_start timestamptz default null,
  p_service_ids uuid[] default null,
  p_is_walk_in boolean default false,
  p_notes text default null,
  p_off_hours_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_prev boxik.appointment_intake_requests;
  v_customer_id uuid := p_customer_id;
  v_vehicle_id uuid := p_vehicle_id;
  v_appt_id uuid;
  v_full_name text;
  v_phone_raw text;
  v_phone_e164 text;
  v_plate_raw text;
  v_plate_format text;
  v_vehicle_type text;
  v_brand text;
  v_model text;
  v_color text;
begin
  if v_uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  perform boxik_private.assert_permission(p_workspace_id, 'appointments.create');

  if length(v_key) < 8 or length(v_key) > 100 then
    raise exception 'idempotency_key_required' using errcode = '22023';
  end if;

  -- Una misma clave se procesa de a una: el segundo intento espera y recibe el mismo resultado
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('appointment_intake:' || p_workspace_id::text || ':' || v_key, 0)
  );

  select * into v_prev
  from boxik.appointment_intake_requests r
  where r.workspace_id = p_workspace_id and r.idempotency_key = v_key;

  if found then
    if v_prev.created_by is distinct from v_uid then
      raise exception 'idempotency_key_conflict' using errcode = 'P0001';
    end if;
    return jsonb_build_object(
      'appointment_id', v_prev.appointment_id,
      'customer_id', v_prev.customer_id,
      'vehicle_id', v_prev.vehicle_id,
      'created_customer', v_prev.created_customer,
      'created_vehicle', v_prev.created_vehicle,
      'replayed', true
    );
  end if;

  if (p_customer_id is null) = (p_new_customer is null) then
    raise exception 'intake_customer_required' using errcode = '22023';
  end if;
  if (p_vehicle_id is null) = (p_new_vehicle is null) then
    raise exception 'intake_vehicle_required' using errcode = '22023';
  end if;
  -- Un vehículo ya registrado tiene titular: no se le asigna un cliente nuevo
  if p_new_customer is not null and p_vehicle_id is not null then
    raise exception 'vehicle_belongs_to_another_customer' using errcode = 'P0001';
  end if;

  -- Reservar turnos no habilita dar altas: cada alta exige su propio permiso
  if p_new_customer is not null then
    perform boxik_private.assert_permission(p_workspace_id, 'customers.write');
  end if;
  if p_new_vehicle is not null then
    perform boxik_private.assert_permission(p_workspace_id, 'vehicles.write');
  end if;

  if p_new_customer is not null then
    if jsonb_typeof(p_new_customer) <> 'object' then
      raise exception 'intake_customer_required' using errcode = '22023';
    end if;
    v_full_name := nullif(trim(p_new_customer ->> 'full_name'), '');
    v_phone_raw := nullif(trim(p_new_customer ->> 'phone_raw'), '');
    v_phone_e164 := nullif(trim(p_new_customer ->> 'phone_e164'), '');

    if v_full_name is null or length(v_full_name) not between 2 and 140 then
      raise exception 'customer_name_invalid' using errcode = '22023';
    end if;
    if v_phone_e164 is not null and v_phone_e164 !~ '^\+[1-9][0-9]{6,14}$' then
      raise exception 'customer_phone_invalid' using errcode = '22023';
    end if;
    if v_phone_raw is not null and v_phone_e164 is null then
      raise exception 'customer_phone_invalid' using errcode = '22023';
    end if;

    insert into boxik.customers (workspace_id, full_name, phone_raw, phone_e164, created_by)
    values (p_workspace_id, v_full_name, v_phone_raw, v_phone_e164, v_uid)
    returning id into v_customer_id;

    perform boxik_private.write_audit_log(
      p_workspace_id, v_uid, false, 'customer.created', 'customers', v_customer_id::text,
      null,
      jsonb_build_object('has_phone', v_phone_e164 is not null),
      jsonb_build_object('source', 'appointment_intake')
    );
  else
    -- Mismas condiciones que create_appointment, pero antes de dar de alta el vehículo
    perform 1 from boxik.customers c
    where c.id = v_customer_id
      and c.workspace_id = p_workspace_id
      and c.archived_at is null
      and c.anonymized_at is null;
    if not found then
      raise exception 'customer_not_found_or_archived' using errcode = 'P0002';
    end if;
  end if;

  if p_new_vehicle is not null then
    if jsonb_typeof(p_new_vehicle) <> 'object' then
      raise exception 'intake_vehicle_required' using errcode = '22023';
    end if;
    v_plate_format := coalesce(nullif(trim(p_new_vehicle ->> 'plate_format'), ''), 'mercosur_car');
    v_plate_raw := nullif(trim(p_new_vehicle ->> 'plate_raw'), '');
    v_vehicle_type := coalesce(nullif(trim(p_new_vehicle ->> 'vehicle_type'), ''), 'car');
    v_brand := nullif(trim(p_new_vehicle ->> 'brand'), '');
    v_model := nullif(trim(p_new_vehicle ->> 'model'), '');
    v_color := nullif(trim(p_new_vehicle ->> 'color'), '');

    if v_plate_format not in ('unplated', 'mercosur_car', 'mercosur_moto', 'old_1995', 'other_foreign') then
      raise exception 'vehicle_plate_invalid' using errcode = '22023';
    end if;
    if v_plate_format = 'unplated' then
      v_plate_raw := null;
    elsif v_plate_raw is null
      or not boxik_private.validate_plate(boxik_private.normalize_plate(v_plate_raw), v_plate_format) then
      raise exception 'vehicle_plate_invalid' using errcode = '22023';
    end if;
    if v_vehicle_type not in ('car', 'suv', 'pickup', 'van', 'motorcycle', 'truck', 'other') then
      raise exception 'vehicle_type_invalid' using errcode = '22023';
    end if;
    if v_brand is null or v_model is null or length(v_brand) > 80 or length(v_model) > 80 then
      raise exception 'vehicle_brand_model_required' using errcode = '22023';
    end if;

    begin
      insert into boxik.vehicles (workspace_id, customer_id, plate_raw, plate_format, vehicle_type, brand, model, color)
      values (p_workspace_id, v_customer_id, v_plate_raw, v_plate_format, v_vehicle_type, v_brand, v_model, v_color)
      returning id into v_vehicle_id;
    exception when unique_violation then
      -- Nunca se duplica una patente activa ni se cambia su titular desde acá
      raise exception 'vehicle_plate_already_registered' using errcode = 'P0001';
    end;

    perform boxik_private.write_audit_log(
      p_workspace_id, v_uid, false, 'vehicle.created', 'vehicles', v_vehicle_id::text,
      null,
      jsonb_build_object('customer_id', v_customer_id, 'plate_format', v_plate_format, 'vehicle_type', v_vehicle_type),
      jsonb_build_object('source', 'appointment_intake')
    );
  end if;

  -- Reglas de reserva, recepción, disponibilidad, titularidad y auditoría del turno: sin duplicarlas
  v_appt_id := boxik.create_appointment(
    p_workspace_id,
    v_customer_id,
    v_vehicle_id,
    p_box_id,
    p_scheduled_start,
    p_service_ids,
    null,
    coalesce(p_is_walk_in, false),
    p_notes,
    p_off_hours_reason
  );

  insert into boxik.appointment_intake_requests (
    workspace_id, idempotency_key, appointment_id, customer_id, vehicle_id,
    created_customer, created_vehicle, created_by
  )
  values (
    p_workspace_id, v_key, v_appt_id, v_customer_id, v_vehicle_id,
    p_new_customer is not null, p_new_vehicle is not null, v_uid
  );

  return jsonb_build_object(
    'appointment_id', v_appt_id,
    'customer_id', v_customer_id,
    'vehicle_id', v_vehicle_id,
    'created_customer', p_new_customer is not null,
    'created_vehicle', p_new_vehicle is not null,
    'replayed', false
  );
end;
$$;

revoke execute on function boxik.create_appointment_with_intake(uuid, text, uuid, jsonb, uuid, jsonb, uuid, timestamptz, uuid[], boolean, text, text) from public, anon;
grant execute on function boxik.create_appointment_with_intake(uuid, text, uuid, jsonb, uuid, jsonb, uuid, timestamptz, uuid[], boolean, text, text) to authenticated;
