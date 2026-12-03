-- Fase 5: Caja, sesiones, arqueo, cobros idempotentes, devoluciones, egresos y movimientos internos.
-- Todo registro financiero se almacena en centavos (bigint) y es inmutable (anulación con motivo, sin DELETE).

-- ============================================================================
-- 1. Medios de pago, cajas, categorías e inmutabilidad financiera
-- ============================================================================

create or replace function private.prevent_financial_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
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
$$;

revoke execute on function private.prevent_financial_mutation() from public, anon, authenticated;

create table public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  code text not null check (code ~ '^[a-z0-9_]{2,32}$'),
  name text not null check (length(trim(name)) between 2 and 60),
  affects_cash_drawer boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, code),
  unique (workspace_id, name)
);

create trigger trg_payment_methods_set_updated_at
  before update on public.payment_methods
  for each row execute function private.set_updated_at();

create trigger trg_payment_methods_immutable_ws
  before update on public.payment_methods
  for each row execute function private.prevent_workspace_change();

create table public.cash_registers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  location_id uuid not null,
  name text not null default 'Caja principal' check (length(trim(name)) between 2 and 80),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, name),
  foreign key (workspace_id, location_id)
    references public.locations (workspace_id, id) on delete cascade
);

create trigger trg_cash_registers_set_updated_at
  before update on public.cash_registers
  for each row execute function private.set_updated_at();

create trigger trg_cash_registers_immutable_ws
  before update on public.cash_registers
  for each row execute function private.prevent_workspace_change();

create table public.income_categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 80),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, name)
);

create trigger trg_income_categories_set_updated_at
  before update on public.income_categories
  for each row execute function private.set_updated_at();

create trigger trg_income_categories_immutable_ws
  before update on public.income_categories
  for each row execute function private.prevent_workspace_change();

create table public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 80),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, name)
);

create trigger trg_expense_categories_set_updated_at
  before update on public.expense_categories
  for each row execute function private.set_updated_at();

create trigger trg_expense_categories_immutable_ws
  before update on public.expense_categories
  for each row execute function private.prevent_workspace_change();

-- Semilla automática por workspace para medios, categorías y caja default
create or replace function private.provision_workspace_finance_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.payment_methods (workspace_id, code, name, affects_cash_drawer, sort_order) values
    (new.id, 'cash',          'Efectivo',      true,  1),
    (new.id, 'transfer',      'Transferencia', false, 2),
    (new.id, 'debit_card',    'Débito',        false, 3),
    (new.id, 'credit_card',   'Crédito',       false, 4),
    (new.id, 'qr',            'QR',            false, 5)
  on conflict do nothing;

  insert into public.income_categories (workspace_id, name) values
    (new.id, 'Servicios de lavado'),
    (new.id, 'Venta de productos'),
    (new.id, 'Otros ingresos')
  on conflict do nothing;

  insert into public.expense_categories (workspace_id, name) values
    (new.id, 'Insumos químicos'),
    (new.id, 'Servicios y alquiler'),
    (new.id, 'Mantenimiento'),
    (new.id, 'Personal'),
    (new.id, 'Otros egresos')
  on conflict do nothing;

  return new;
end;
$$;

revoke execute on function private.provision_workspace_finance_defaults() from public, anon, authenticated;

create trigger trg_workspaces_finance_defaults
  after insert on public.workspaces
  for each row execute function private.provision_workspace_finance_defaults();

create or replace function private.provision_location_cash_register()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_default then
    insert into public.cash_registers (workspace_id, location_id, name, is_active)
    values (new.workspace_id, new.id, 'Caja principal', true)
    on conflict do nothing;
  end if;
  return new;
end;
$$;

revoke execute on function private.provision_location_cash_register() from public, anon, authenticated;

create trigger trg_locations_cash_register
  after insert on public.locations
  for each row execute function private.provision_location_cash_register();

-- Backfill para workspaces y sucursales existentes
insert into public.payment_methods (workspace_id, code, name, affects_cash_drawer, sort_order)
select w.id, pm.code, pm.name, pm.cash, pm.ord
from public.workspaces w
cross join (values
  ('cash',        'Efectivo',      true,  1),
  ('transfer',    'Transferencia', false, 2),
  ('debit_card',  'Débito',        false, 3),
  ('credit_card', 'Crédito',       false, 4),
  ('qr',          'QR',            false, 5)
) as pm(code, name, cash, ord)
on conflict do nothing;

insert into public.income_categories (workspace_id, name)
select w.id, ic.name
from public.workspaces w
cross join (values ('Servicios de lavado'), ('Venta de productos'), ('Otros ingresos')) as ic(name)
on conflict do nothing;

insert into public.expense_categories (workspace_id, name)
select w.id, ec.name
from public.workspaces w
cross join (values ('Insumos químicos'), ('Servicios y alquiler'), ('Mantenimiento'), ('Personal'), ('Otros egresos')) as ec(name)
on conflict do nothing;

insert into public.cash_registers (workspace_id, location_id, name, is_active)
select l.workspace_id, l.id, 'Caja principal', true
from public.locations l
where l.is_default = true
on conflict do nothing;

-- ============================================================================
-- 2. Sesiones de caja, cobros/devoluciones, egresos y movimientos internos
-- ============================================================================

create table public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  cash_register_id uuid not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  opening_float_minor bigint not null check (opening_float_minor >= 0),
  expected_cash_minor bigint,
  counted_cash_minor bigint,
  difference_minor bigint,
  notes text,
  opened_by uuid not null references auth.users (id) on delete restrict,
  opened_at timestamptz not null default now(),
  closed_by uuid references auth.users (id) on delete restrict,
  closed_at timestamptz,
  unique (workspace_id, id),
  foreign key (workspace_id, cash_register_id)
    references public.cash_registers (workspace_id, id) on delete restrict
);

create unique index idx_cash_sessions_one_open
  on public.cash_sessions (workspace_id, cash_register_id)
  where status = 'open';

create index idx_cash_sessions_ws_opened
  on public.cash_sessions (workspace_id, opened_at desc);

create trigger trg_cash_sessions_immutable_ws
  before update on public.cash_sessions
  for each row execute function private.prevent_workspace_change();

create trigger trg_cash_sessions_financial_mutation
  before update or delete on public.cash_sessions
  for each row execute function private.prevent_financial_mutation();

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  appointment_id uuid,
  customer_id uuid,
  cash_session_id uuid,
  payment_method_id uuid not null,
  income_category_id uuid,
  kind text not null default 'payment' check (kind in ('payment', 'refund')),
  amount_minor bigint not null check (amount_minor > 0),
  status text not null default 'confirmed' check (status in ('confirmed', 'voided')),
  idempotency_key text not null,
  reference text,
  notes text,
  void_reason text,
  voided_by uuid references auth.users (id) on delete set null,
  voided_at timestamptz,
  recorded_by uuid not null references auth.users (id) on delete restrict,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, idempotency_key),
  foreign key (workspace_id, appointment_id)
    references public.appointments (workspace_id, id) on delete restrict,
  foreign key (workspace_id, customer_id)
    references public.customers (workspace_id, id) on delete restrict,
  foreign key (workspace_id, cash_session_id)
    references public.cash_sessions (workspace_id, id) on delete restrict,
  foreign key (workspace_id, payment_method_id)
    references public.payment_methods (workspace_id, id) on delete restrict,
  foreign key (workspace_id, income_category_id)
    references public.income_categories (workspace_id, id) on delete restrict
);

create index idx_payments_ws_occurred on public.payments (workspace_id, occurred_at desc);
create index idx_payments_ws_appt on public.payments (workspace_id, appointment_id) where appointment_id is not null;
create index idx_payments_ws_session on public.payments (workspace_id, cash_session_id) where cash_session_id is not null;

create trigger trg_payments_immutable_ws
  before update on public.payments
  for each row execute function private.prevent_workspace_change();

create trigger trg_payments_financial_mutation
  before update or delete on public.payments
  for each row execute function private.prevent_financial_mutation();

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  cash_session_id uuid,
  payment_method_id uuid not null,
  expense_category_id uuid not null,
  amount_minor bigint not null check (amount_minor > 0),
  description text not null check (length(trim(description)) >= 2),
  status text not null default 'confirmed' check (status in ('confirmed', 'voided')),
  idempotency_key text not null,
  void_reason text,
  voided_by uuid references auth.users (id) on delete set null,
  voided_at timestamptz,
  recorded_by uuid not null references auth.users (id) on delete restrict,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, idempotency_key),
  foreign key (workspace_id, cash_session_id)
    references public.cash_sessions (workspace_id, id) on delete restrict,
  foreign key (workspace_id, payment_method_id)
    references public.payment_methods (workspace_id, id) on delete restrict,
  foreign key (workspace_id, expense_category_id)
    references public.expense_categories (workspace_id, id) on delete restrict
);

create index idx_expenses_ws_occurred on public.expenses (workspace_id, occurred_at desc);

create trigger trg_expenses_immutable_ws
  before update on public.expenses
  for each row execute function private.prevent_workspace_change();

create trigger trg_expenses_financial_mutation
  before update or delete on public.expenses
  for each row execute function private.prevent_financial_mutation();

create table public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  cash_session_id uuid not null,
  movement_type text not null check (movement_type in ('deposit', 'withdrawal', 'adjustment_in', 'adjustment_out')),
  amount_minor bigint not null check (amount_minor > 0),
  reason text not null check (length(trim(reason)) >= 2),
  status text not null default 'confirmed' check (status in ('confirmed', 'voided')),
  idempotency_key text not null,
  void_reason text,
  voided_by uuid references auth.users (id) on delete set null,
  voided_at timestamptz,
  recorded_by uuid not null references auth.users (id) on delete restrict,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, idempotency_key),
  foreign key (workspace_id, cash_session_id)
    references public.cash_sessions (workspace_id, id) on delete restrict
);

create index idx_cash_movements_ws_session on public.cash_movements (workspace_id, cash_session_id, occurred_at desc);

create trigger trg_cash_movements_immutable_ws
  before update on public.cash_movements
  for each row execute function private.prevent_workspace_change();

create trigger trg_cash_movements_financial_mutation
  before update or delete on public.cash_movements
  for each row execute function private.prevent_financial_mutation();

-- ============================================================================
-- 3. Vistas de saldos de turno y estadísticas de cliente (con pagos reales)
-- ============================================================================

create or replace view public.appointment_balances
with (security_invoker = true)
as
select
  a.workspace_id,
  a.id as appointment_id,
  a.total_minor,
  coalesce(sum(p.amount_minor) filter (where p.status = 'confirmed' and p.kind = 'payment'), 0)::bigint as paid_minor,
  coalesce(sum(p.amount_minor) filter (where p.status = 'confirmed' and p.kind = 'refund'), 0)::bigint as refunded_minor,
  (
    coalesce(sum(p.amount_minor) filter (where p.status = 'confirmed' and p.kind = 'payment'), 0)
    - coalesce(sum(p.amount_minor) filter (where p.status = 'confirmed' and p.kind = 'refund'), 0)
  )::bigint as net_paid_minor,
  greatest(
    0::bigint,
    a.total_minor - (
      coalesce(sum(p.amount_minor) filter (where p.status = 'confirmed' and p.kind = 'payment'), 0)
      - coalesce(sum(p.amount_minor) filter (where p.status = 'confirmed' and p.kind = 'refund'), 0)
    )
  )::bigint as balance_due_minor,
  case
    when (
      coalesce(sum(p.amount_minor) filter (where p.status = 'confirmed' and p.kind = 'payment'), 0)
      - coalesce(sum(p.amount_minor) filter (where p.status = 'confirmed' and p.kind = 'refund'), 0)
    ) <= 0 then 'unpaid'
    when (
      coalesce(sum(p.amount_minor) filter (where p.status = 'confirmed' and p.kind = 'payment'), 0)
      - coalesce(sum(p.amount_minor) filter (where p.status = 'confirmed' and p.kind = 'refund'), 0)
    ) < a.total_minor then 'partial'
    when (
      coalesce(sum(p.amount_minor) filter (where p.status = 'confirmed' and p.kind = 'payment'), 0)
      - coalesce(sum(p.amount_minor) filter (where p.status = 'confirmed' and p.kind = 'refund'), 0)
    ) = a.total_minor then 'paid'
    else 'overpaid'
  end as payment_status
from public.appointments a
left join public.payments p
  on p.workspace_id = a.workspace_id
 and p.appointment_id = a.id
group by a.workspace_id, a.id, a.total_minor;

create or replace view public.customer_stats
with (security_invoker = true)
as
with pay_agg as (
  select
    p.workspace_id,
    coalesce(p.customer_id, a.customer_id) as customer_id,
    sum(
      case
        when p.kind = 'payment' then p.amount_minor
        when p.kind = 'refund' then -p.amount_minor
        else 0
      end
    )::bigint as net_paid_minor
  from public.payments p
  left join public.appointments a
    on a.id = p.appointment_id
   and a.workspace_id = p.workspace_id
  where p.status = 'confirmed'
    and coalesce(p.customer_id, a.customer_id) is not null
  group by p.workspace_id, coalesce(p.customer_id, a.customer_id)
)
select
  c.workspace_id,
  c.id as customer_id,
  count(a.id)::bigint as total_visits,
  count(a.id) filter (where a.status = 'delivered')::bigint as completed_visits,
  max(coalesce(a.delivered_at, a.scheduled_start)) filter (where a.status not in ('cancelled', 'no_show')) as last_visit_at,
  coalesce(sum(a.total_minor) filter (where a.status not in ('cancelled', 'no_show')), 0)::bigint as total_billed_minor,
  coalesce(max(pa.net_paid_minor), 0)::bigint as total_paid_minor
from public.customers c
left join public.appointments a
  on a.workspace_id = c.workspace_id
 and a.customer_id = c.id
left join pay_agg pa
  on pa.workspace_id = c.workspace_id
 and pa.customer_id = c.id
group by c.workspace_id, c.id;

-- ============================================================================
-- 4. RLS y privilegios mínimos Fase 5
-- ============================================================================

do $$
declare
  t text;
begin
  foreach t in array array[
    'payment_methods',
    'cash_registers',
    'income_categories',
    'expense_categories',
    'cash_sessions',
    'payments',
    'expenses',
    'cash_movements'
  ]
  loop
    execute format('alter table public.%I enable row level security;', t);
    execute format('alter table public.%I force row level security;', t);
    execute format('revoke all on table public.%I from public, anon, authenticated;', t);
  end loop;
end;
$$;

grant select on public.appointment_balances to authenticated;

-- payment_methods
grant select on public.payment_methods to authenticated;
grant insert (workspace_id, code, name, affects_cash_drawer, is_active, sort_order) on public.payment_methods to authenticated;
grant update (name, affects_cash_drawer, is_active, sort_order) on public.payment_methods to authenticated;

create policy payment_methods_select on public.payment_methods
  for select to authenticated
  using (
    workspace_id in (select private.workspaces_with_permission('cash.read'))
    or workspace_id in (select private.workspaces_with_permission('payments.create'))
  );

create policy payment_methods_insert on public.payment_methods
  for insert to authenticated
  with check (workspace_id in (select private.workspaces_with_permission('payment_methods.manage')));

create policy payment_methods_update on public.payment_methods
  for update to authenticated
  using (workspace_id in (select private.workspaces_with_permission('payment_methods.manage')))
  with check (workspace_id in (select private.workspaces_with_permission('payment_methods.manage')));

-- cash_registers & income_categories & expense_categories
grant select on public.cash_registers to authenticated;
create policy cash_registers_select on public.cash_registers
  for select to authenticated
  using (
    workspace_id in (select private.workspaces_with_permission('cash.read'))
    or workspace_id in (select private.workspaces_with_permission('payments.create'))
  );

grant select on public.income_categories to authenticated;
grant insert (workspace_id, name, is_active) on public.income_categories to authenticated;
grant update (name, is_active) on public.income_categories to authenticated;

create policy income_categories_select on public.income_categories
  for select to authenticated
  using (
    workspace_id in (select private.workspaces_with_permission('cash.read'))
    or workspace_id in (select private.workspaces_with_permission('payments.create'))
  );

create policy income_categories_insert on public.income_categories
  for insert to authenticated
  with check (workspace_id in (select private.workspaces_with_permission('expenses.manage')));

create policy income_categories_update on public.income_categories
  for update to authenticated
  using (workspace_id in (select private.workspaces_with_permission('expenses.manage')))
  with check (workspace_id in (select private.workspaces_with_permission('expenses.manage')));

grant select on public.expense_categories to authenticated;
grant insert (workspace_id, name, is_active) on public.expense_categories to authenticated;
grant update (name, is_active) on public.expense_categories to authenticated;

create policy expense_categories_select on public.expense_categories
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('cash.read')));

create policy expense_categories_insert on public.expense_categories
  for insert to authenticated
  with check (workspace_id in (select private.workspaces_with_permission('expenses.manage')));

create policy expense_categories_update on public.expense_categories
  for update to authenticated
  using (workspace_id in (select private.workspaces_with_permission('expenses.manage')))
  with check (workspace_id in (select private.workspaces_with_permission('expenses.manage')));

-- cash_sessions, payments, expenses, cash_movements (solo lectura; mutaciones exclusivas por RPC)
grant select on public.cash_sessions to authenticated;
create policy cash_sessions_select on public.cash_sessions
  for select to authenticated
  using (
    workspace_id in (select private.workspaces_with_permission('cash.read'))
    or workspace_id in (select private.workspaces_with_permission('payments.create'))
  );

grant select on public.payments to authenticated;
create policy payments_select on public.payments
  for select to authenticated
  using (
    workspace_id in (select private.workspaces_with_permission('cash.read'))
    or workspace_id in (select private.workspaces_with_permission('payments.create'))
  );

grant select on public.expenses to authenticated;
create policy expenses_select on public.expenses
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('cash.read')));

grant select on public.cash_movements to authenticated;
create policy cash_movements_select on public.cash_movements
  for select to authenticated
  using (workspace_id in (select private.workspaces_with_permission('cash.read')));

-- ============================================================================
-- 5. RPCs financieras atómicas e idempotentes
-- ============================================================================

create or replace function public.open_cash_session(
  p_workspace_id uuid,
  p_cash_register_id uuid,
  p_opening_float_minor bigint,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session_id uuid;
begin
  perform private.assert_permission(p_workspace_id, 'cash.operate');

  if p_opening_float_minor is null or p_opening_float_minor < 0 then
    raise exception 'invalid_opening_float' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.cash_registers cr
    where cr.id = p_cash_register_id
      and cr.workspace_id = p_workspace_id
      and cr.is_active = true
  ) then
    raise exception 'cash_register_not_found' using errcode = 'P0002';
  end if;

  insert into public.cash_sessions (
    workspace_id,
    cash_register_id,
    status,
    opening_float_minor,
    notes,
    opened_by
  ) values (
    p_workspace_id,
    p_cash_register_id,
    'open',
    p_opening_float_minor,
    nullif(trim(coalesce(p_notes, '')), ''),
    v_uid
  )
  returning id into v_session_id;

  perform private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'cash_session.opened',
    'cash_sessions',
    v_session_id::text,
    null,
    jsonb_build_object('opening_float_minor', p_opening_float_minor, 'cash_register_id', p_cash_register_id)
  );

  return v_session_id;
end;
$$;

revoke execute on function public.open_cash_session(uuid, uuid, bigint, text) from public, anon;
grant execute on function public.open_cash_session(uuid, uuid, bigint, text) to authenticated;

create or replace function public.close_cash_session(
  p_cash_session_id uuid,
  p_counted_cash_minor bigint,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.cash_sessions;
  v_cash_payments bigint := 0;
  v_cash_refunds bigint := 0;
  v_cash_expenses bigint := 0;
  v_deposits bigint := 0;
  v_withdrawals bigint := 0;
  v_expected_cash bigint := 0;
  v_difference bigint := 0;
begin
  select * into v_session
  from public.cash_sessions
  where id = p_cash_session_id
  for update;

  if not found then
    raise exception 'cash_session_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_session.workspace_id, 'cash.operate');

  if v_session.status <> 'open' then
    raise exception 'cash_session_not_open' using errcode = 'P0001';
  end if;

  if p_counted_cash_minor is null or p_counted_cash_minor < 0 then
    raise exception 'invalid_counted_cash' using errcode = '22023';
  end if;

  select
    coalesce(sum(p.amount_minor) filter (where p.kind = 'payment'), 0),
    coalesce(sum(p.amount_minor) filter (where p.kind = 'refund'), 0)
    into v_cash_payments, v_cash_refunds
  from public.payments p
  join public.payment_methods pm on pm.id = p.payment_method_id and pm.workspace_id = p.workspace_id
  where p.workspace_id = v_session.workspace_id
    and p.cash_session_id = v_session.id
    and p.status = 'confirmed'
    and pm.affects_cash_drawer = true;

  select coalesce(sum(e.amount_minor), 0)
    into v_cash_expenses
  from public.expenses e
  join public.payment_methods pm on pm.id = e.payment_method_id and pm.workspace_id = e.workspace_id
  where e.workspace_id = v_session.workspace_id
    and e.cash_session_id = v_session.id
    and e.status = 'confirmed'
    and pm.affects_cash_drawer = true;

  select
    coalesce(sum(cm.amount_minor) filter (where cm.movement_type in ('deposit', 'adjustment_in')), 0),
    coalesce(sum(cm.amount_minor) filter (where cm.movement_type in ('withdrawal', 'adjustment_out')), 0)
    into v_deposits, v_withdrawals
  from public.cash_movements cm
  where cm.workspace_id = v_session.workspace_id
    and cm.cash_session_id = v_session.id
    and cm.status = 'confirmed';

  v_expected_cash := v_session.opening_float_minor + v_cash_payments - v_cash_refunds - v_cash_expenses + v_deposits - v_withdrawals;
  v_difference := p_counted_cash_minor - v_expected_cash;

  update public.cash_sessions
     set status = 'closed',
         expected_cash_minor = v_expected_cash,
         counted_cash_minor = p_counted_cash_minor,
         difference_minor = v_difference,
         notes = coalesce(nullif(trim(coalesce(p_notes, '')), ''), notes),
         closed_by = v_uid,
         closed_at = now()
   where id = v_session.id
   returning * into v_session;

  perform private.write_audit_log(
    v_session.workspace_id,
    v_uid,
    false,
    'cash_session.closed',
    'cash_sessions',
    v_session.id::text,
    jsonb_build_object('status', 'open'),
    jsonb_build_object(
      'status', 'closed',
      'expected_cash_minor', v_expected_cash,
      'counted_cash_minor', p_counted_cash_minor,
      'difference_minor', v_difference
    )
  );

  return jsonb_build_object(
    'session_id', v_session.id,
    'opening_float_minor', v_session.opening_float_minor,
    'cash_payments_minor', v_cash_payments,
    'cash_refunds_minor', v_cash_refunds,
    'cash_expenses_minor', v_cash_expenses,
    'deposits_minor', v_deposits,
    'withdrawals_minor', v_withdrawals,
    'expected_cash_minor', v_expected_cash,
    'counted_cash_minor', p_counted_cash_minor,
    'difference_minor', v_difference
  );
end;
$$;

revoke execute on function public.close_cash_session(uuid, bigint, text) from public, anon;
grant execute on function public.close_cash_session(uuid, bigint, text) to authenticated;

create or replace function public.register_payment(
  p_workspace_id uuid,
  p_payment_method_id uuid,
  p_amount_minor bigint,
  p_idempotency_key text,
  p_appointment_id uuid default null,
  p_customer_id uuid default null,
  p_income_category_id uuid default null,
  p_reference text default null,
  p_notes text default null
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
  v_resolved_customer_id uuid := p_customer_id;
  v_appt_customer_id uuid;
  v_payment_id uuid;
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
    select a.customer_id into v_appt_customer_id
    from public.appointments a
    where a.id = p_appointment_id
      and a.workspace_id = p_workspace_id;
    if not found then
      raise exception 'appointment_not_found' using errcode = 'P0002';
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
$$;

revoke execute on function public.register_payment(uuid, uuid, bigint, text, uuid, uuid, uuid, text, text) from public, anon;
grant execute on function public.register_payment(uuid, uuid, bigint, text, uuid, uuid, uuid, text, text) to authenticated;

create or replace function public.register_refund(
  p_workspace_id uuid,
  p_payment_method_id uuid,
  p_amount_minor bigint,
  p_idempotency_key text,
  p_appointment_id uuid,
  p_notes text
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
  v_appt public.appointments;
  v_net_paid bigint;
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

  select * into v_appt
  from public.appointments
  where id = p_appointment_id
    and workspace_id = p_workspace_id
  for update;

  if not found then
    raise exception 'appointment_not_found' using errcode = 'P0002';
  end if;

  select
    coalesce(sum(p.amount_minor) filter (where p.status = 'confirmed' and p.kind = 'payment'), 0)
    - coalesce(sum(p.amount_minor) filter (where p.status = 'confirmed' and p.kind = 'refund'), 0)
    into v_net_paid
  from public.payments p
  where p.workspace_id = p_workspace_id
    and p.appointment_id = p_appointment_id;

  if p_amount_minor > v_net_paid then
    raise exception 'refund_exceeds_net_paid' using errcode = 'P0001';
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
    workspace_id,
    appointment_id,
    customer_id,
    cash_session_id,
    payment_method_id,
    kind,
    amount_minor,
    status,
    idempotency_key,
    notes,
    recorded_by
  ) values (
    p_workspace_id,
    p_appointment_id,
    v_appt.customer_id,
    v_session_id,
    p_payment_method_id,
    'refund',
    p_amount_minor,
    'confirmed',
    v_clean_key,
    nullif(trim(coalesce(p_notes, '')), ''),
    v_uid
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
    jsonb_build_object('amount_minor', p_amount_minor, 'appointment_id', p_appointment_id)
  );

  return v_refund_id;
end;
$$;

revoke execute on function public.register_refund(uuid, uuid, bigint, text, uuid, text) from public, anon;
grant execute on function public.register_refund(uuid, uuid, bigint, text, uuid, text) to authenticated;

create or replace function public.void_payment(
  p_payment_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pay public.payments;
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

revoke execute on function public.void_payment(uuid, text) from public, anon;
grant execute on function public.void_payment(uuid, text) to authenticated;

create or replace function public.register_expense(
  p_workspace_id uuid,
  p_expense_category_id uuid,
  p_payment_method_id uuid,
  p_amount_minor bigint,
  p_description text,
  p_idempotency_key text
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
  v_expense_id uuid;
begin
  perform private.assert_permission(p_workspace_id, 'expenses.manage');

  if v_clean_key is null then
    raise exception 'idempotency_key_required' using errcode = '22023';
  end if;

  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'invalid_expense_amount' using errcode = '22023';
  end if;

  select id into v_existing_id
  from public.expenses
  where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
  if found then
    return v_existing_id;
  end if;

  if not exists (
    select 1 from public.expense_categories ec
    where ec.id = p_expense_category_id and ec.workspace_id = p_workspace_id and ec.is_active = true
  ) then
    raise exception 'expense_category_not_found' using errcode = 'P0002';
  end if;

  select * into v_pm
  from public.payment_methods
  where id = p_payment_method_id and workspace_id = p_workspace_id and is_active = true;
  if not found then
    raise exception 'payment_method_not_found' using errcode = 'P0002';
  end if;

  if v_pm.affects_cash_drawer then
    select cs.id into v_session_id
    from public.cash_sessions cs
    where cs.workspace_id = p_workspace_id and cs.status = 'open'
    order by cs.opened_at desc
    limit 1
    for share;

    if not found then
      raise exception 'no_open_cash_session' using errcode = 'P0001';
    end if;
  else
    select cs.id into v_session_id
    from public.cash_sessions cs
    where cs.workspace_id = p_workspace_id and cs.status = 'open'
    order by cs.opened_at desc
    limit 1;
  end if;

  insert into public.expenses (
    workspace_id,
    cash_session_id,
    payment_method_id,
    expense_category_id,
    amount_minor,
    description,
    status,
    idempotency_key,
    recorded_by
  ) values (
    p_workspace_id,
    v_session_id,
    p_payment_method_id,
    p_expense_category_id,
    p_amount_minor,
    trim(p_description),
    'confirmed',
    v_clean_key,
    v_uid
  )
  on conflict (workspace_id, idempotency_key) do nothing
  returning id into v_expense_id;

  if v_expense_id is null then
    select id into v_expense_id
    from public.expenses
    where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
    return v_expense_id;
  end if;

  perform private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'expense.recorded',
    'expenses',
    v_expense_id::text,
    null,
    jsonb_build_object('amount_minor', p_amount_minor, 'description', trim(p_description))
  );

  return v_expense_id;
end;
$$;

revoke execute on function public.register_expense(uuid, uuid, uuid, bigint, text, text) from public, anon;
grant execute on function public.register_expense(uuid, uuid, uuid, bigint, text, text) to authenticated;

create or replace function public.void_expense(
  p_expense_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_exp public.expenses;
  v_clean_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  select * into v_exp from public.expenses where id = p_expense_id for update;
  if not found then
    raise exception 'expense_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_exp.workspace_id, 'expenses.manage');

  if v_clean_reason is null or length(v_clean_reason) < 3 then
    raise exception 'void_reason_required' using errcode = '22023';
  end if;

  update public.expenses
     set status = 'voided',
         void_reason = v_clean_reason,
         voided_by = v_uid,
         voided_at = now()
   where id = p_expense_id;

  perform private.write_audit_log(
    v_exp.workspace_id,
    v_uid,
    false,
    'expense.voided',
    'expenses',
    v_exp.id::text,
    jsonb_build_object('status', 'confirmed', 'amount_minor', v_exp.amount_minor),
    jsonb_build_object('status', 'voided', 'reason', v_clean_reason)
  );
end;
$$;

revoke execute on function public.void_expense(uuid, text) from public, anon;
grant execute on function public.void_expense(uuid, text) to authenticated;

create or replace function public.register_cash_movement(
  p_workspace_id uuid,
  p_cash_session_id uuid,
  p_movement_type text,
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
  v_clean_key text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_existing_id uuid;
  v_session_status text;
  v_mov_id uuid;
begin
  perform private.assert_permission(p_workspace_id, 'cash.operate');

  if v_clean_key is null then
    raise exception 'idempotency_key_required' using errcode = '22023';
  end if;

  select id into v_existing_id
  from public.cash_movements
  where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
  if found then
    return v_existing_id;
  end if;

  select cs.status into v_session_status
  from public.cash_sessions cs
  where cs.id = p_cash_session_id and cs.workspace_id = p_workspace_id
  for share;

  if not found then
    raise exception 'cash_session_not_found' using errcode = 'P0002';
  end if;
  if v_session_status <> 'open' then
    raise exception 'cash_session_not_open' using errcode = 'P0001';
  end if;

  insert into public.cash_movements (
    workspace_id,
    cash_session_id,
    movement_type,
    amount_minor,
    reason,
    status,
    idempotency_key,
    recorded_by
  ) values (
    p_workspace_id,
    p_cash_session_id,
    p_movement_type,
    p_amount_minor,
    trim(p_reason),
    'confirmed',
    v_clean_key,
    v_uid
  )
  on conflict (workspace_id, idempotency_key) do nothing
  returning id into v_mov_id;

  if v_mov_id is null then
    select id into v_mov_id
    from public.cash_movements
    where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
    return v_mov_id;
  end if;

  perform private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'cash_movement.recorded',
    'cash_movements',
    v_mov_id::text,
    null,
    jsonb_build_object('movement_type', p_movement_type, 'amount_minor', p_amount_minor, 'reason', trim(p_reason))
  );

  return v_mov_id;
end;
$$;

revoke execute on function public.register_cash_movement(uuid, uuid, text, bigint, text, text) from public, anon;
grant execute on function public.register_cash_movement(uuid, uuid, text, bigint, text, text) to authenticated;

create or replace function public.void_cash_movement(
  p_movement_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_mov public.cash_movements;
  v_clean_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  select * into v_mov from public.cash_movements where id = p_movement_id for update;
  if not found then
    raise exception 'cash_movement_not_found' using errcode = 'P0002';
  end if;

  perform private.assert_permission(v_mov.workspace_id, 'cash.operate');

  if v_clean_reason is null or length(v_clean_reason) < 3 then
    raise exception 'void_reason_required' using errcode = '22023';
  end if;

  update public.cash_movements
     set status = 'voided',
         void_reason = v_clean_reason,
         voided_by = v_uid,
         voided_at = now()
   where id = p_movement_id;

  perform private.write_audit_log(
    v_mov.workspace_id,
    v_uid,
    false,
    'cash_movement.voided',
    'cash_movements',
    v_mov.id::text,
    jsonb_build_object('status', 'confirmed', 'amount_minor', v_mov.amount_minor),
    jsonb_build_object('status', 'voided', 'reason', v_clean_reason)
  );
end;
$$;

revoke execute on function public.void_cash_movement(uuid, text) from public, anon;
grant execute on function public.void_cash_movement(uuid, text) to authenticated;

-- Reporte P&L del workspace (movimientos internos de caja separados del resultado operativo)
create or replace function public.finance_report(
  p_workspace_id uuid,
  p_period text default 'day',
  p_ref_date date default current_date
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
  v_gross_revenue bigint := 0;
  v_refunds bigint := 0;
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
    coalesce(sum(p.amount_minor) filter (where p.kind = 'refund'), 0)
    into v_gross_revenue, v_refunds
  from public.payments p
  where p.workspace_id = p_workspace_id
    and p.status = 'confirmed'
    and p.occurred_at >= v_start
    and p.occurred_at < v_end;

  v_net_revenue := v_gross_revenue - v_refunds;

  select coalesce(sum(e.amount_minor), 0)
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
    select e.expense_category_id, sum(e.amount_minor) as total_minor
    from public.expenses e
    where e.workspace_id = p_workspace_id
      and e.status = 'confirmed'
      and e.occurred_at >= v_start
      and e.occurred_at < v_end
    group by e.expense_category_id
  ) t on t.expense_category_id = ec.id
  where ec.workspace_id = p_workspace_id;

  select
    coalesce(sum(cm.amount_minor) filter (where cm.movement_type in ('deposit', 'adjustment_in')), 0),
    coalesce(sum(cm.amount_minor) filter (where cm.movement_type in ('withdrawal', 'adjustment_out')), 0)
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
$$;

revoke execute on function public.finance_report(uuid, text, date) from public, anon;
grant execute on function public.finance_report(uuid, text, date) to authenticated;

grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
