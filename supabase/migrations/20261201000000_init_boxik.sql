-- Boxik · Esquema inicial multi-workspace (Supabase / PostgreSQL)
-- Cubre todos los módulos de la propuesta comercial:
-- Espacios, Boxes, Equipo, Servicios, Clientes, Vehículos, Turnos/Trabajos,
-- Plantillas WhatsApp, Fidelización y Caja/Finanzas.

create extension if not exists "pgcrypto";

-- 1. Workspaces (lavaderos / sedes)
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  branch text not null default 'Sede Central',
  initials text not null default 'BX',
  brand_color text not null default '#3A5263',
  logo_url text,
  phone text,
  address text,
  opening_hour text not null default '08:30',
  closing_hour text not null default '19:30',
  loyalty_recover_days int not null default 31,
  loyalty_inactive_days int not null default 61,
  loyalty_lost_days int not null default 91,
  owner_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 2. Miembros / Empleados del espacio
create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  name text not null,
  initials text not null,
  role text not null check (role in ('owner', 'admin', 'manager', 'washer')),
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. Boxes del lavadero
create table if not exists public.boxes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  category text not null default 'Lavado',
  sort_order int not null default 1,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 4. Catálogo de servicios
create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  category text not null default 'Lavado',
  duration_minutes int not null default 45,
  price_ars int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 5. Clientes
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  phone text not null,
  email text,
  notes text,
  loyalty_status text not null default 'pendiente' check (loyalty_status in ('pendiente', 'contactado', 'respondio', 'recuperado')),
  last_contact_at timestamptz,
  next_followup_at date,
  created_at timestamptz not null default now()
);

-- 6. Vehículos
create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  plate text not null,
  brand_model text not null,
  color text,
  vehicle_type text not null default 'Auto',
  observations text,
  created_at timestamptz not null default now(),
  unique (workspace_id, plate)
);

-- 7. Turnos y trabajos en tiempo real
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  box_id uuid references public.boxes(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  scheduled_date date not null,
  start_time text not null, -- HH:mm en pasos de 15 min
  duration_minutes int not null default 45,
  status text not null default 'pendiente' check (
    status in ('pendiente', 'confirmado', 'recibido', 'en_proceso', 'listo', 'entregado', 'cancelado')
  ),
  service_ids uuid[] not null default '{}',
  service_summary text not null,
  total_price int not null default 0,
  received_by uuid references public.team_members(id) on delete set null,
  washed_by uuid references public.team_members(id) on delete set null,
  delivered_by uuid references public.team_members(id) on delete set null,
  observations text,
  paid boolean not null default false,
  payment_method text check (payment_method in ('efectivo', 'transferencia', 'debito', 'credito', 'qr')),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

-- 8. Plantillas de WhatsApp (wa.me/)
create table if not exists public.whatsapp_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  action_key text not null,
  label text not null,
  body text not null,
  sort_order int not null default 1,
  unique (workspace_id, action_key)
);

-- 9. Sesiones de caja (apertura y cierre diario)
create table if not exists public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  session_date date not null,
  status text not null default 'abierta' check (status in ('abierta', 'cerrada')),
  opening_balance int not null default 0,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  opened_by text,
  closed_by text,
  notes text
);

-- 10. Movimientos de caja (ingresos y egresos)
create table if not exists public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  session_id uuid references public.cash_sessions(id) on delete set null,
  appointment_id uuid references public.appointments(id) on delete set null,
  movement_type text not null check (movement_type in ('ingreso', 'egreso')),
  concept text not null,
  payment_method text not null check (payment_method in ('efectivo', 'transferencia', 'debito', 'credito', 'qr')),
  amount int not null check (amount >= 0),
  invoiced boolean not null default false,
  created_at timestamptz not null default now()
);

-- Índices útiles
create index if not exists idx_appointments_workspace_date on public.appointments(workspace_id, scheduled_date);
create index if not exists idx_vehicles_plate on public.vehicles(workspace_id, plate);
create index if not exists idx_cash_movements_workspace on public.cash_movements(workspace_id, created_at desc);

-- RLS habilitado
alter table public.workspaces enable row level security;
alter table public.team_members enable row level security;
alter table public.boxes enable row level security;
alter table public.services enable row level security;
alter table public.customers enable row level security;
alter table public.vehicles enable row level security;
alter table public.appointments enable row level security;
alter table public.whatsapp_templates enable row level security;
alter table public.cash_sessions enable row level security;
alter table public.cash_movements enable row level security;

-- Helper de pertenencia al workspace
create or replace function public.is_workspace_member(ws_id uuid)
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from public.workspaces w
    where w.id = ws_id and w.owner_id = auth.uid()
  ) or exists (
    select 1 from public.team_members tm
    where tm.workspace_id = ws_id and tm.user_id = auth.uid() and tm.active = true
  );
$$;

-- Políticas por workspace
create policy "workspaces_member_select" on public.workspaces
  for select using (owner_id = auth.uid() or public.is_workspace_member(id));
create policy "workspaces_owner_all" on public.workspaces
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "team_members_ws" on public.team_members
  for all using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "boxes_ws" on public.boxes
  for all using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "services_ws" on public.services
  for all using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "customers_ws" on public.customers
  for all using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "vehicles_ws" on public.vehicles
  for all using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "appointments_ws" on public.appointments
  for all using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "whatsapp_templates_ws" on public.whatsapp_templates
  for all using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "cash_sessions_ws" on public.cash_sessions
  for all using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "cash_movements_ws" on public.cash_movements
  for all using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
