-- Fase 3: Clientes, vehículos, servicios, sucursal por defecto (D-05), disponibilidad y agenda.
-- Incremental respecto de las migraciones 000001..000006.

-- ============================================================================
-- 1. Triggers y utilidades privadas reutilizables
-- ============================================================================

create or replace function private.prevent_append_only_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = '42501';
end;
$$;

revoke execute on function private.prevent_append_only_mutation() from public, anon, authenticated;

create or replace function private.sync_vehicle_normalized_plate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.plate_format = 'unplated' then
    new.plate_raw := null;
    new.plate_normalized := null;
  else
    new.plate_normalized := private.normalize_plate(coalesce(new.plate_raw, new.plate_normalized));
  end if;
  return new;
end;
$$;

revoke execute on function private.sync_vehicle_normalized_plate() from public, anon, authenticated;

-- ============================================================================
-- 2. Sucursal por defecto (D-05), boxes y disponibilidad horaria
-- ============================================================================

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null default 'Sucursal principal' check (length(trim(name)) between 2 and 120),
  address text,
  phone_e164 text check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create unique index idx_locations_one_default
  on public.locations (workspace_id)
  where is_default = true;

create trigger trg_locations_set_updated_at
  before update on public.locations
  for each row execute function private.set_updated_at();

create trigger trg_locations_immutable_ws
  before update on public.locations
  for each row execute function private.prevent_workspace_change();

create or replace function private.provision_default_location()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.locations (workspace_id, name, address, phone_e164, is_default, is_active)
  values (new.id, 'Sucursal principal', new.address, new.contact_phone_e164, true, true)
  on conflict do nothing;
  return new;
end;
$$;

revoke execute on function private.provision_default_location() from public, anon, authenticated;

create trigger trg_workspaces_default_location
  after insert on public.workspaces
  for each row execute function private.provision_default_location();

-- Backfill de sucursal por defecto para workspaces ya existentes
insert into public.locations (workspace_id, name, address, phone_e164, is_default, is_active)
select w.id, 'Sucursal principal', w.address, w.contact_phone_e164, true, true
from public.workspaces w
where not exists (
  select 1 from public.locations l where l.workspace_id = w.id and l.is_default = true
);

create table public.boxes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  location_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 80),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, name),
  foreign key (workspace_id, location_id)
    references public.locations (workspace_id, id) on delete cascade
);

create index idx_boxes_ws_sort on public.boxes (workspace_id, sort_order, name);

create trigger trg_boxes_set_updated_at
  before update on public.boxes
  for each row execute function private.set_updated_at();

create trigger trg_boxes_immutable_ws
  before update on public.boxes
  for each row execute function private.prevent_workspace_change();

create table public.business_hours (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  opens_at time not null default '08:00:00',
  closes_at time not null default '19:00:00',
  is_closed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (is_closed or closes_at > opens_at),
  unique (workspace_id, id),
  unique (workspace_id, weekday)
);

create trigger trg_business_hours_set_updated_at
  before update on public.business_hours
  for each row execute function private.set_updated_at();

create trigger trg_business_hours_immutable_ws
  before update on public.business_hours
  for each row execute function private.prevent_workspace_change();

create table public.schedule_exceptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  exception_date date not null,
  is_closed boolean not null default true,
  opens_at time,
  closes_at time,
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (is_closed or (opens_at is not null and closes_at is not null and closes_at > opens_at)),
  unique (workspace_id, id),
  unique (workspace_id, exception_date)
);

create trigger trg_schedule_exceptions_set_updated_at
  before update on public.schedule_exceptions
  for each row execute function private.set_updated_at();

create trigger trg_schedule_exceptions_immutable_ws
  before update on public.schedule_exceptions
  for each row execute function private.prevent_workspace_change();

-- ============================================================================
-- 3. Clientes y vehículos
-- ============================================================================

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  full_name text not null check (length(trim(full_name)) between 2 and 140),
  phone_raw text,
  phone_e164 text check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  email extensions.citext,
  notes text,
  archived_at timestamptz,
  anonymized_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create index idx_customers_ws_phone
  on public.customers (workspace_id, phone_e164)
  where phone_e164 is not null and archived_at is null;

create index idx_customers_full_name_trgm
  on public.customers using gin (full_name extensions.gin_trgm_ops);

create index idx_customers_ws_archived
  on public.customers (workspace_id, archived_at, full_name);

create trigger trg_customers_set_updated_at
  before update on public.customers
  for each row execute function private.set_updated_at();

create trigger trg_customers_immutable_ws
  before update on public.customers
  for each row execute function private.prevent_workspace_change();

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  customer_id uuid not null,
  plate_raw text,
  plate_normalized text,
  plate_format text not null default 'mercosur_car'
    check (plate_format in ('unplated', 'mercosur_car', 'mercosur_moto', 'old_1995', 'other_foreign')),
  vehicle_type text not null default 'car'
    check (vehicle_type in ('car', 'suv', 'pickup', 'van', 'motorcycle', 'truck', 'other')),
  brand text not null check (length(trim(brand)) between 1 and 80),
  model text not null check (length(trim(model)) between 1 and 80),
  color text,
  year smallint check (year is null or year between 1900 and 2100),
  notes text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, customer_id)
    references public.customers (workspace_id, id) on delete restrict,
  check (private.validate_plate(plate_normalized, plate_format))
);

create unique index idx_vehicles_ws_plate_active
  on public.vehicles (workspace_id, plate_normalized)
  where archived_at is null and plate_normalized is not null;

create index idx_vehicles_ws_customer
  on public.vehicles (workspace_id, customer_id)
  where archived_at is null;

create trigger trg_vehicles_sync_plate
  before insert or update of plate_raw, plate_normalized, plate_format on public.vehicles
  for each row execute function private.sync_vehicle_normalized_plate();

create trigger trg_vehicles_set_updated_at
  before update on public.vehicles
  for each row execute function private.set_updated_at();

create trigger trg_vehicles_immutable_ws
  before update on public.vehicles
  for each row execute function private.prevent_workspace_change();

-- ============================================================================
-- 4. Catálogo de servicios e historial de precios
-- ============================================================================

create table public.service_categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 80),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, name)
);

create trigger trg_service_categories_set_updated_at
  before update on public.service_categories
  for each row execute function private.set_updated_at();

create trigger trg_service_categories_immutable_ws
  before update on public.service_categories
  for each row execute function private.prevent_workspace_change();

create table public.services (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  category_id uuid,
  name text not null check (length(trim(name)) between 2 and 120),
  description text,
  price_minor bigint not null check (price_minor >= 0),
  estimated_minutes integer not null check (estimated_minutes between 5 and 1440),
  complexity_points numeric(5,2) not null default 1.00 check (complexity_points > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, name),
  foreign key (workspace_id, category_id)
    references public.service_categories (workspace_id, id) on delete set null
);

create index idx_services_ws_active on public.services (workspace_id, is_active, name);

create trigger trg_services_set_updated_at
  before update on public.services
  for each row execute function private.set_updated_at();

create trigger trg_services_immutable_ws
  before update on public.services
  for each row execute function private.prevent_workspace_change();

create table public.service_price_history (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  service_id uuid not null,
  price_minor bigint not null check (price_minor >= 0),
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz not null default now(),
  foreign key (workspace_id, service_id)
    references public.services (workspace_id, id) on delete cascade
);

create index idx_service_price_history_lookup
  on public.service_price_history (workspace_id, service_id, changed_at desc);

create trigger trg_service_price_history_immutable
  before update or delete on public.service_price_history
  for each row execute function private.prevent_append_only_mutation();

create or replace function private.record_service_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.price_minor is distinct from old.price_minor then
    insert into public.service_price_history (workspace_id, service_id, price_minor, changed_by)
    values (new.workspace_id, new.id, new.price_minor, (select auth.uid()));
  end if;
  return new;
end;
$$;

revoke execute on function private.record_service_price() from public, anon, authenticated;

create trigger trg_services_record_price
  after insert or update of price_minor on public.services
  for each row execute function private.record_service_price();

-- ============================================================================
-- 5. Transiciones, turnos, servicios por turno e historial de estados
-- ============================================================================

create table public.appointment_transitions (
  from_status text not null,
  to_status text not null,
  required_permission text not null references public.permissions (code) on delete restrict,
  requires_reason boolean not null default false,
  primary key (from_status, to_status)
);

insert into public.appointment_transitions (from_status, to_status, required_permission, requires_reason) values
  ('reserved',    'received',    'appointments.receive', false),
  ('reserved',    'cancelled',   'appointments.cancel',  true),
  ('reserved',    'no_show',     'appointments.cancel',  false),
  ('received',    'in_progress', 'appointments.work',    false),
  ('received',    'cancelled',   'appointments.cancel',  true),
  ('in_progress', 'ready',       'appointments.work',    false),
  ('in_progress', 'received',    'appointments.update',  true),
  ('ready',       'delivered',   'appointments.deliver', false),
  ('ready',       'in_progress', 'appointments.work',    true),
  ('cancelled',   'reserved',    'appointments.update',  true),
  ('no_show',     'reserved',    'appointments.update',  true)
on conflict (from_status, to_status) do nothing;

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  customer_id uuid not null,
  vehicle_id uuid not null,
  box_id uuid,
  status text not null default 'reserved'
    check (status in ('reserved', 'received', 'in_progress', 'ready', 'delivered', 'cancelled', 'no_show')),
  is_walk_in boolean not null default false,
  scheduled_start timestamptz not null,
  scheduled_end timestamptz not null,
  received_at timestamptz,
  started_at timestamptz,
  ready_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  cancellation_reason text,
  notes text,
  total_minor bigint not null default 0 check (total_minor >= 0),
  version integer not null default 1,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (scheduled_end > scheduled_start),
  unique (workspace_id, id),
  foreign key (workspace_id, customer_id)
    references public.customers (workspace_id, id) on delete restrict,
  foreign key (workspace_id, vehicle_id)
    references public.vehicles (workspace_id, id) on delete restrict,
  foreign key (workspace_id, box_id)
    references public.boxes (workspace_id, id) on delete restrict,
  exclude using gist (
    workspace_id extensions.gist_uuid_ops with =,
    box_id extensions.gist_uuid_ops with =,
    tstzrange(scheduled_start, scheduled_end, '[)') with &&
  ) where (box_id is not null and status in ('reserved', 'received', 'in_progress'))
);

create index idx_appointments_ws_schedule
  on public.appointments (workspace_id, scheduled_start, status);

create index idx_appointments_ws_customer
  on public.appointments (workspace_id, customer_id, scheduled_start desc);

create index idx_appointments_ws_vehicle
  on public.appointments (workspace_id, vehicle_id, scheduled_start desc);

create trigger trg_appointments_set_updated_at
  before update on public.appointments
  for each row execute function private.set_updated_at();

create trigger trg_appointments_immutable_ws
  before update on public.appointments
  for each row execute function private.prevent_workspace_change();

create table public.appointment_services (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  appointment_id uuid not null,
  service_id uuid,
  service_name_snapshot text not null,
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  estimated_minutes_snapshot integer not null check (estimated_minutes_snapshot > 0),
  complexity_points_snapshot numeric(5,2) not null default 1.00 check (complexity_points_snapshot > 0),
  line_total_minor bigint generated always as (unit_price_minor - discount_minor) stored,
  created_at timestamptz not null default now(),
  check (discount_minor <= unit_price_minor),
  unique (workspace_id, id),
  foreign key (workspace_id, appointment_id)
    references public.appointments (workspace_id, id) on delete cascade,
  foreign key (workspace_id, service_id)
    references public.services (workspace_id, id) on delete set null
);

create index idx_appointment_services_lookup
  on public.appointment_services (workspace_id, appointment_id);

create trigger trg_appointment_services_immutable_ws
  before update on public.appointment_services
  for each row execute function private.prevent_workspace_change();

create table public.appointment_status_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  appointment_id uuid not null,
  from_status text,
  to_status text not null,
  reason text,
  actor_user_id uuid references auth.users (id) on delete set null,
  occurred_at timestamptz not null default now(),
  foreign key (workspace_id, appointment_id)
    references public.appointments (workspace_id, id) on delete cascade
);

create index idx_appointment_status_events_lookup
  on public.appointment_status_events (workspace_id, appointment_id, occurred_at asc);

create trigger trg_appointment_status_events_immutable
  before update or delete on public.appointment_status_events
  for each row execute function private.prevent_append_only_mutation();

-- Vista base de estadísticas de clientes (en Fase 5 suma pagos confirmados)
create or replace view public.customer_stats
with (security_invoker = true)
as
select
  c.workspace_id,
  c.id as customer_id,
  count(a.id)::bigint as total_visits,
  count(a.id) filter (where a.status = 'delivered')::bigint as completed_visits,
  max(coalesce(a.delivered_at, a.scheduled_start)) filter (where a.status not in ('cancelled', 'no_show')) as last_visit_at,
  coalesce(sum(a.total_minor) filter (where a.status not in ('cancelled', 'no_show')), 0)::bigint as total_billed_minor,
  0::bigint as total_paid_minor
from public.customers c
left join public.appointments a
  on a.workspace_id = c.workspace_id
 and a.customer_id = c.id
group by c.workspace_id, c.id;

-- ============================================================================
-- 6. RLS y privilegios mínimos explícitos en todas las tablas Fase 3
-- ============================================================================

do $$
declare
  t text;
begin
  foreach t in array array[
    'locations',
    'boxes',
    'business_hours',
    'schedule_exceptions',
    'customers',
    'vehicles',
    'service_categories',
    'services',
    'service_price_history',
    'appointment_transitions',
    'appointments',
    'appointment_services',
    'appointment_status_events'
  ]
  loop
    execute format('alter table public.%I enable row level security;', t);
    execute format('alter table public.%I force row level security;', t);
    execute format('revoke all on table public.%I from public, anon, authenticated;', t);
  end loop;
end;
$$;

grant select on public.customer_stats to authenticated;

-- locations
grant select on public.locations to authenticated;
create policy locations_select on public.locations
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('workspace.read')));

-- boxes
grant select on public.boxes to authenticated;
grant insert (workspace_id, location_id, name, sort_order, is_active) on public.boxes to authenticated;
grant update (name, sort_order, is_active) on public.boxes to authenticated;
grant delete on public.boxes to authenticated;

create policy boxes_select on public.boxes
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('workspace.read')));

create policy boxes_insert on public.boxes
  for insert to authenticated
  with check (workspace_id in (select private.workspaces_with_permission('availability.manage')));

create policy boxes_update on public.boxes
  for update to authenticated
  using (workspace_id in (select private.workspaces_with_permission('availability.manage')))
  with check (workspace_id in (select private.workspaces_with_permission('availability.manage')));

create policy boxes_delete on public.boxes
  for delete to authenticated
  using (workspace_id in (select private.workspaces_with_permission('availability.manage')));

-- business_hours
grant select on public.business_hours to authenticated;
grant insert (workspace_id, weekday, opens_at, closes_at, is_closed) on public.business_hours to authenticated;
grant update (opens_at, closes_at, is_closed) on public.business_hours to authenticated;
grant delete on public.business_hours to authenticated;

create policy business_hours_select on public.business_hours
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('workspace.read')));

create policy business_hours_insert on public.business_hours
  for insert to authenticated
  with check (workspace_id in (select private.workspaces_with_permission('availability.manage')));

create policy business_hours_update on public.business_hours
  for update to authenticated
  using (workspace_id in (select private.workspaces_with_permission('availability.manage')))
  with check (workspace_id in (select private.workspaces_with_permission('availability.manage')));

create policy business_hours_delete on public.business_hours
  for delete to authenticated
  using (workspace_id in (select private.workspaces_with_permission('availability.manage')));

-- schedule_exceptions
grant select on public.schedule_exceptions to authenticated;
grant insert (workspace_id, exception_date, is_closed, opens_at, closes_at, reason) on public.schedule_exceptions to authenticated;
grant update (exception_date, is_closed, opens_at, closes_at, reason) on public.schedule_exceptions to authenticated;
grant delete on public.schedule_exceptions to authenticated;

create policy schedule_exceptions_select on public.schedule_exceptions
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('workspace.read')));

create policy schedule_exceptions_insert on public.schedule_exceptions
  for insert to authenticated
  with check (workspace_id in (select private.workspaces_with_permission('availability.manage')));

create policy schedule_exceptions_update on public.schedule_exceptions
  for update to authenticated
  using (workspace_id in (select private.workspaces_with_permission('availability.manage')))
  with check (workspace_id in (select private.workspaces_with_permission('availability.manage')));

create policy schedule_exceptions_delete on public.schedule_exceptions
  for delete to authenticated
  using (workspace_id in (select private.workspaces_with_permission('availability.manage')));

-- customers (sin DELETE directo; archivar/anonimizar vía RPC)
grant select on public.customers to authenticated;
grant insert (workspace_id, full_name, phone_raw, phone_e164, email, notes, created_by) on public.customers to authenticated;
grant update (full_name, phone_raw, phone_e164, email, notes) on public.customers to authenticated;

create policy customers_select on public.customers
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('customers.read')));

create policy customers_insert on public.customers
  for insert to authenticated
  with check (workspace_id in (select private.workspaces_with_permission('customers.write')));

create policy customers_update on public.customers
  for update to authenticated
  using (
    workspace_id in (select private.workspaces_with_permission('customers.write'))
    and anonymized_at is null
  )
  with check (
    workspace_id in (select private.workspaces_with_permission('customers.write'))
    and anonymized_at is null
  );

-- vehicles (sin DELETE directo; archivar o transferir vía RPC)
grant select on public.vehicles to authenticated;
grant insert (workspace_id, customer_id, plate_raw, plate_format, vehicle_type, brand, model, color, year, notes) on public.vehicles to authenticated;
grant update (plate_raw, plate_format, vehicle_type, brand, model, color, year, notes) on public.vehicles to authenticated;

create policy vehicles_select on public.vehicles
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('vehicles.read')));

create policy vehicles_insert on public.vehicles
  for insert to authenticated
  with check (workspace_id in (select private.workspaces_with_permission('vehicles.write')));

create policy vehicles_update on public.vehicles
  for update to authenticated
  using (workspace_id in (select private.workspaces_with_permission('vehicles.write')))
  with check (workspace_id in (select private.workspaces_with_permission('vehicles.write')));

-- service_categories
grant select on public.service_categories to authenticated;
grant insert (workspace_id, name, sort_order, is_active) on public.service_categories to authenticated;
grant update (name, sort_order, is_active) on public.service_categories to authenticated;
grant delete on public.service_categories to authenticated;

create policy service_categories_select on public.service_categories
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('services.read')));

create policy service_categories_insert on public.service_categories
  for insert to authenticated
  with check (workspace_id in (select private.workspaces_with_permission('services.manage')));

create policy service_categories_update on public.service_categories
  for update to authenticated
  using (workspace_id in (select private.workspaces_with_permission('services.manage')))
  with check (workspace_id in (select private.workspaces_with_permission('services.manage')));

create policy service_categories_delete on public.service_categories
  for delete to authenticated
  using (workspace_id in (select private.workspaces_with_permission('services.manage')));

-- services
grant select on public.services to authenticated;
grant insert (workspace_id, category_id, name, description, price_minor, estimated_minutes, complexity_points, is_active) on public.services to authenticated;
grant update (category_id, name, description, price_minor, estimated_minutes, complexity_points, is_active) on public.services to authenticated;

create policy services_select on public.services
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('services.read')));

create policy services_insert on public.services
  for insert to authenticated
  with check (workspace_id in (select private.workspaces_with_permission('services.manage')));

create policy services_update on public.services
  for update to authenticated
  using (workspace_id in (select private.workspaces_with_permission('services.manage')))
  with check (workspace_id in (select private.workspaces_with_permission('services.manage')));

-- service_price_history (solo lectura)
grant select on public.service_price_history to authenticated;

create policy service_price_history_select on public.service_price_history
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('services.read')));

-- appointment_transitions (catálogo solo lectura)
grant select on public.appointment_transitions to authenticated;

create policy appointment_transitions_select on public.appointment_transitions
  for select to authenticated
  using (true);

-- appointments, appointment_services, appointment_status_events (lectura por agenda.read; mutaciones por RPC)
grant select on public.appointments to authenticated;
grant select on public.appointment_services to authenticated;
grant select on public.appointment_status_events to authenticated;

create policy appointments_select on public.appointments
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('agenda.read')));

create policy appointment_services_select on public.appointment_services
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('agenda.read')));

create policy appointment_status_events_select on public.appointment_status_events
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('agenda.read')));

-- ============================================================================
-- 7. RPCs operativas Fase 3 (clientes, vehículos y agenda)
-- ============================================================================

create or replace function public.archive_customer(p_customer_id uuid)
returns public.customers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.customers;
begin
  select * into v_row from public.customers where id = p_customer_id for update;
  if not found then
    raise exception 'customer_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_row.workspace_id, 'customers.archive');

  if v_row.archived_at is not null then
    return v_row;
  end if;

  update public.customers
     set archived_at = now()
   where id = p_customer_id
   returning * into v_row;

  perform private.write_audit_log(
    v_row.workspace_id,
    v_uid,
    false,
    'customer.archived',
    'customers',
    v_row.id::text,
    null,
    jsonb_build_object('archived_at', v_row.archived_at)
  );

  return v_row;
end;
$$;

revoke execute on function public.archive_customer(uuid) from public, anon;
grant execute on function public.archive_customer(uuid) to authenticated;

create or replace function public.anonymize_customer(p_customer_id uuid)
returns public.customers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.customers;
begin
  select * into v_row from public.customers where id = p_customer_id for update;
  if not found then
    raise exception 'customer_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_row.workspace_id, 'customers.anonymize');

  if v_row.anonymized_at is not null then
    return v_row;
  end if;

  update public.customers
     set full_name = 'Cliente anonimizado',
         phone_raw = null,
         phone_e164 = null,
         email = null,
         notes = null,
         anonymized_at = now(),
         archived_at = coalesce(archived_at, now())
   where id = p_customer_id
   returning * into v_row;

  -- Archiva vehículos asociados para liberar patentes activas sin perder trazabilidad de turnos/pagos
  update public.vehicles
     set archived_at = coalesce(archived_at, now()),
         notes = null
   where workspace_id = v_row.workspace_id
     and customer_id = v_row.id
     and archived_at is null;

  perform private.write_audit_log(
    v_row.workspace_id,
    v_uid,
    false,
    'customer.anonymized',
    'customers',
    v_row.id::text,
    null,
    jsonb_build_object('anonymized_at', v_row.anonymized_at, 'law', '25326')
  );

  return v_row;
end;
$$;

revoke execute on function public.anonymize_customer(uuid) from public, anon;
grant execute on function public.anonymize_customer(uuid) to authenticated;

create or replace function public.archive_vehicle(p_vehicle_id uuid)
returns public.vehicles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.vehicles;
begin
  select * into v_row from public.vehicles where id = p_vehicle_id for update;
  if not found then
    raise exception 'vehicle_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_row.workspace_id, 'vehicles.archive');

  if v_row.archived_at is not null then
    return v_row;
  end if;

  update public.vehicles
     set archived_at = now()
   where id = p_vehicle_id
   returning * into v_row;

  perform private.write_audit_log(
    v_row.workspace_id,
    v_uid,
    false,
    'vehicle.archived',
    'vehicles',
    v_row.id::text,
    null,
    jsonb_build_object('plate_normalized', v_row.plate_normalized)
  );

  return v_row;
end;
$$;

revoke execute on function public.archive_vehicle(uuid) from public, anon;
grant execute on function public.archive_vehicle(uuid) to authenticated;

create or replace function public.transfer_vehicle_owner(
  p_vehicle_id uuid,
  p_new_customer_id uuid,
  p_reason text default null
)
returns public.vehicles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.vehicles;
  v_old_customer_id uuid;
  v_new_cust_ws uuid;
begin
  select * into v_row from public.vehicles where id = p_vehicle_id for update;
  if not found then
    raise exception 'vehicle_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_row.workspace_id, 'vehicles.write');

  select workspace_id into v_new_cust_ws
  from public.customers
  where id = p_new_customer_id and archived_at is null and anonymized_at is null;

  if not found or v_new_cust_ws <> v_row.workspace_id then
    raise exception 'target_customer_invalid_for_workspace' using errcode = 'P0001';
  end if;

  v_old_customer_id := v_row.customer_id;

  update public.vehicles
     set customer_id = p_new_customer_id
   where id = p_vehicle_id
   returning * into v_row;

  perform private.write_audit_log(
    v_row.workspace_id,
    v_uid,
    false,
    'vehicle.owner_transferred',
    'vehicles',
    v_row.id::text,
    jsonb_build_object('customer_id', v_old_customer_id),
    jsonb_build_object('customer_id', p_new_customer_id, 'reason', nullif(trim(coalesce(p_reason, '')), ''))
  );

  return v_row;
end;
$$;

revoke execute on function public.transfer_vehicle_owner(uuid, uuid, text) from public, anon;
grant execute on function public.transfer_vehicle_owner(uuid, uuid, text) to authenticated;

create or replace function public.create_appointment(
  p_workspace_id uuid,
  p_customer_id uuid,
  p_vehicle_id uuid,
  p_box_id uuid,
  p_scheduled_start timestamptz,
  p_service_ids uuid[],
  p_discounts_minor bigint[] default null,
  p_is_walk_in boolean default false,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
    created_by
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
    v_uid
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

  return v_appt_id;
end;
$$;

revoke execute on function public.create_appointment(uuid, uuid, uuid, uuid, timestamptz, uuid[], bigint[], boolean, text) from public, anon;
grant execute on function public.create_appointment(uuid, uuid, uuid, uuid, timestamptz, uuid[], bigint[], boolean, text) to authenticated;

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

revoke execute on function public.reschedule_appointment(uuid, integer, timestamptz, uuid) from public, anon;
grant execute on function public.reschedule_appointment(uuid, integer, timestamptz, uuid) to authenticated;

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

revoke execute on function public.transition_appointment(uuid, text, text) from public, anon;
grant execute on function public.transition_appointment(uuid, text, text) to authenticated;

create or replace function public.cancel_appointment(
  p_appointment_id uuid,
  p_reason text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  return public.transition_appointment(p_appointment_id, 'cancelled', p_reason);
end;
$$;

revoke execute on function public.cancel_appointment(uuid, text) from public, anon;
grant execute on function public.cancel_appointment(uuid, text) to authenticated;

create or replace function public.check_availability(
  p_workspace_id uuid,
  p_date date,
  p_duration_minutes integer default 30
)
returns table (
  box_id uuid,
  box_name text,
  slot_start timestamptz,
  slot_end timestamptz,
  is_available boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_slot_mins integer;
  v_weekday smallint;
  v_opens time;
  v_closes time;
  v_is_closed boolean := false;
  v_exc public.schedule_exceptions;
  v_bh public.business_hours;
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
  v_weekday := extract(dow from p_date)::smallint;
  v_dur := make_interval(mins => greatest(5, coalesce(p_duration_minutes, 30)));

  select * into v_exc
  from public.schedule_exceptions se
  where se.workspace_id = p_workspace_id
    and se.exception_date = p_date;

  if found then
    v_is_closed := v_exc.is_closed;
    v_opens := v_exc.opens_at;
    v_closes := v_exc.closes_at;
  else
    select * into v_bh
    from public.business_hours bh
    where bh.workspace_id = p_workspace_id
      and bh.weekday = v_weekday;

    if found then
      v_is_closed := v_bh.is_closed;
      v_opens := v_bh.opens_at;
      v_closes := v_bh.closes_at;
    else
      v_is_closed := (v_weekday = 0);
      v_opens := '08:00:00'::time;
      v_closes := '19:00:00'::time;
    end if;
  end if;

  if v_is_closed or v_opens is null or v_closes is null then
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
$$;

revoke execute on function public.check_availability(uuid, date, integer) from public, anon;
grant execute on function public.check_availability(uuid, date, integer) to authenticated;

-- Restaurar privilegios para service_role en objetos de Fase 3
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
