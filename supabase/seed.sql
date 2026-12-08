-- Seed de desarrollo local y pruebas de aislamiento de Boxik (Fase 2).
-- NUNCA ejecutar en staging ni producción. Todas las credenciales pertenecen exclusivamente al entorno local.

do $$
declare
  -- Organizaciones y workspaces de prueba
  v_org_a uuid := '20000000-0000-4000-8000-000000000001';
  v_org_b uuid := '20000000-0000-4000-8000-000000000002';
  v_org_c uuid := '20000000-0000-4000-8000-000000000003';

  v_ws_a uuid := '30000000-0000-4000-8000-000000000001';
  v_ws_b uuid := '30000000-0000-4000-8000-000000000002';
  v_ws_c uuid := '30000000-0000-4000-8000-000000000003';

  v_plan_base uuid;

  -- Roles de sistema
  v_role_owner uuid := '10000000-0000-4000-8000-000000000001';
  v_role_admin uuid := '10000000-0000-4000-8000-000000000002';
  v_role_recep uuid := '10000000-0000-4000-8000-000000000003';
  v_role_oper  uuid := '10000000-0000-4000-8000-000000000004';
  v_role_fin   uuid := '10000000-0000-4000-8000-000000000005';

  -- Usuarios de prueba (*.test.local — contraseña local uniforme: BoxikLocal#2026)
  v_pw_hash text := extensions.crypt('BoxikLocal#2026', extensions.gen_salt('bf'));

  v_u_superadmin uuid := '40000000-0000-4000-8000-000000000000';
  v_u_owner_a    uuid := '40000000-0000-4000-8000-000000000001';
  v_u_admin_a    uuid := '40000000-0000-4000-8000-000000000002';
  v_u_recep_a    uuid := '40000000-0000-4000-8000-000000000003';
  v_u_oper_a     uuid := '40000000-0000-4000-8000-000000000004';
  v_u_fin_a      uuid := '40000000-0000-4000-8000-000000000005';
  v_u_revoked_a  uuid := '40000000-0000-4000-8000-000000000006';
  v_u_owner_b    uuid := '40000000-0000-4000-8000-000000000007';
  v_u_oper_b     uuid := '40000000-0000-4000-8000-000000000008';
  v_u_multi      uuid := '40000000-0000-4000-8000-000000000009';
  v_u_nomember   uuid := '40000000-0000-4000-8000-000000000010';
  v_u_owner_susp uuid := '40000000-0000-4000-8000-000000000011';
  v_u_oper_susp  uuid := '40000000-0000-4000-8000-000000000012';

  v_user_rec record;
begin
  -- 1. Crear usuarios Auth confirmados para pruebas reales por JWT y GoTrue
  for v_user_rec in
    select * from (values
      (v_u_superadmin, 'superadmin@pragma.test.local', 'PRAGMA Superadmin'),
      (v_u_owner_a,    'owner.a@test.local',          'Sofía Propietaria A'),
      (v_u_admin_a,    'admin.a@test.local',          'Martín Admin A'),
      (v_u_recep_a,    'recep.a@test.local',          'Lucía Recepción A'),
      (v_u_oper_a,     'oper.a@test.local',           'Tomás Operador A'),
      (v_u_fin_a,      'fin.a@test.local',            'Valeria Finanzas A'),
      (v_u_revoked_a,  'revoked@test.local',          'Diego Revocado A'),
      (v_u_owner_b,    'owner.b@test.local',          'Camila Propietaria B'),
      (v_u_oper_b,     'oper.b@test.local',           'Bruno Operador B'),
      (v_u_multi,      'multi@test.local',            'Lucas Multi-Espacio'),
      (v_u_nomember,   'nomember@test.local',         'Ana Sin Espacio'),
      (v_u_owner_susp, 'owner.suspended@test.local',  'Elena Owner Suspendida'),
      (v_u_oper_susp,  'oper.suspended@test.local',   'Pablo Operador Suspendido')
    ) as t(id, email, full_name)
  loop
    insert into auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at,
      confirmation_token,
      recovery_token,
      email_change_token_new,
      email_change,
      phone_change,
      phone_change_token,
      email_change_token_current,
      reauthentication_token,
      is_super_admin
    ) values (
      '00000000-0000-0000-0000-000000000000',
      v_user_rec.id,
      'authenticated',
      'authenticated',
      v_user_rec.email,
      v_pw_hash,
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', v_user_rec.full_name),
      now(),
      now(),
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      false
    )
    on conflict (id) do nothing;

    insert into auth.identities (
      id,
      user_id,
      identity_data,
      provider,
      provider_id,
      last_sign_in_at,
      created_at,
      updated_at
    ) values (
      v_user_rec.id,
      v_user_rec.id,
      jsonb_build_object('sub', v_user_rec.id::text, 'email', v_user_rec.email, 'email_verified', true),
      'email',
      v_user_rec.id::text,
      now(),
      now(),
      now()
    )
    on conflict do nothing;
  end loop;

  -- 2. Designar SUPERADMIN de plataforma
  insert into boxik.platform_admins (user_id, granted_by, note)
  values (v_u_superadmin, v_u_superadmin, 'Seed local Fase 2 — PRAGMA Studio')
  on conflict (user_id) do nothing;

  -- 3. Organizaciones y suscripciones base
  select id into v_plan_base from boxik.plans where code = 'base' limit 1;

  insert into boxik.organizations (id, display_name, legal_name, country_code, status, created_by) values
    (v_org_a, 'Lavadero Del Parque S.R.L.', 'Lavadero Del Parque S.R.L.', 'AR', 'active', v_u_superadmin),
    (v_org_b, 'AutoSpa Norte S.A.', 'AutoSpa Norte S.A.', 'AR', 'active', v_u_superadmin),
    (v_org_c, 'Lavadero Suspendido Demo', 'Lavadero Suspendido Demo', 'AR', 'active', v_u_superadmin)
  on conflict (id) do nothing;

  insert into boxik.organization_subscriptions (organization_id, plan_id, status) values
    (v_org_a, v_plan_base, 'active'),
    (v_org_b, v_plan_base, 'active'),
    (v_org_c, v_plan_base, 'active')
  on conflict do nothing;

  -- 4. Workspaces (A activo, B activo, C suspendido)
  insert into boxik.workspaces (
    id, organization_id, name, slug, status, timezone, country_code, currency_code,
    brand_color, contact_email, suspended_at, suspended_reason
  ) values
    (v_ws_a, v_org_a, 'Lavadero Del Parque', 'del-parque', 'active', 'America/Argentina/Buenos_Aires', 'AR', 'ARS', '#FF5A1F', 'hola@delparque.test.local', null, null),
    (v_ws_b, v_org_b, 'AutoSpa Norte', 'autospa-norte', 'active', 'America/Argentina/Buenos_Aires', 'AR', 'ARS', '#1F9E68', 'contacto@autospanorte.test.local', null, null),
    (v_ws_c, v_org_c, 'Lavadero Suspendido', 'suspendido-demo', 'suspended', 'America/Argentina/Buenos_Aires', 'AR', 'ARS', '#D97706', 'soporte@suspendido.test.local', now(), 'Suspensión administrativa de prueba (D-06)')
  on conflict (id) do nothing;

  insert into boxik.workspace_settings (workspace_id) values
    (v_ws_a),
    (v_ws_b),
    (v_ws_c)
  on conflict (workspace_id) do nothing;

  -- 5. Membresías multi-workspace
  insert into boxik.workspace_members (workspace_id, user_id, role_id, status, invited_by) values
    -- Workspace A
    (v_ws_a, v_u_owner_a,   v_role_owner, 'active',  v_u_superadmin),
    (v_ws_a, v_u_admin_a,   v_role_admin, 'active',  v_u_owner_a),
    (v_ws_a, v_u_recep_a,   v_role_recep, 'active',  v_u_owner_a),
    (v_ws_a, v_u_oper_a,    v_role_oper,  'active',  v_u_owner_a),
    (v_ws_a, v_u_fin_a,     v_role_fin,   'active',  v_u_owner_a),
    (v_ws_a, v_u_revoked_a, v_role_recep, 'revoked', v_u_owner_a),
    (v_ws_a, v_u_multi,     v_role_owner, 'active',  v_u_owner_a),
    -- Workspace B
    (v_ws_b, v_u_owner_b,   v_role_owner, 'active',  v_u_superadmin),
    (v_ws_b, v_u_oper_b,    v_role_oper,  'active',  v_u_owner_b),
    (v_ws_b, v_u_multi,     v_role_oper,  'active',  v_u_owner_b),
    -- Workspace C (suspendido)
    (v_ws_c, v_u_owner_susp, v_role_owner, 'active', v_u_superadmin),
    (v_ws_c, v_u_oper_susp,  v_role_oper,  'active', v_u_owner_susp)
  on conflict (workspace_id, user_id) do nothing;

  update boxik.workspace_members
     set revoked_at = now(),
         revoked_by = v_u_owner_a
   where workspace_id = v_ws_a
     and user_id = v_u_revoked_a
     and revoked_at is null;
end;
$$;

-- Datos operativos locales Fases 3–7 (Org A y Org B, idempotente)
do $$
declare
  v_ws_a uuid := '30000000-0000-4000-8000-000000000001';
  v_ws_b uuid := '30000000-0000-4000-8000-000000000002';
  v_u_owner_a uuid := '40000000-0000-4000-8000-000000000001';
  v_u_recep_a uuid := '40000000-0000-4000-8000-000000000003';
  v_u_oper_a  uuid := '40000000-0000-4000-8000-000000000004';
  v_u_fin_a   uuid := '40000000-0000-4000-8000-000000000005';
  v_u_owner_b uuid := '40000000-0000-4000-8000-000000000007';
  v_u_oper_b  uuid := '40000000-0000-4000-8000-000000000008';

  v_loc_a uuid;
  v_loc_b uuid;
  v_reg_a uuid;
  v_pm_cash_a uuid;
  v_pm_mp_a uuid;
  v_exp_cat_a uuid;
  v_inc_cat_a uuid;
  v_mem_oper_a uuid;
  v_mem_oper_b uuid;

  v_box_a1 uuid := '50000000-0000-4000-8000-000000000001';
  v_box_a2 uuid := '50000000-0000-4000-8000-000000000002';
  v_box_b1 uuid := '50000000-0000-4000-8000-000000000011';

  v_cat_a1 uuid := '51000000-0000-4000-8000-000000000001';
  v_cat_a2 uuid := '51000000-0000-4000-8000-000000000002';
  v_svc_a1 uuid := '52000000-0000-4000-8000-000000000001';
  v_svc_a2 uuid := '52000000-0000-4000-8000-000000000002';
  v_svc_b1 uuid := '52000000-0000-4000-8000-000000000011';

  v_cust_a1 uuid := '53000000-0000-4000-8000-000000000001';
  v_cust_a2 uuid := '53000000-0000-4000-8000-000000000002';
  v_cust_a3 uuid := '53000000-0000-4000-8000-000000000003';
  v_cust_b1 uuid := '53000000-0000-4000-8000-000000000011';

  v_veh_a1 uuid := '54000000-0000-4000-8000-000000000001';
  v_veh_a2 uuid := '54000000-0000-4000-8000-000000000002';
  v_veh_a3 uuid := '54000000-0000-4000-8000-000000000003';
  v_veh_b1 uuid := '54000000-0000-4000-8000-000000000011';

  v_emp_a1 uuid := '55000000-0000-4000-8000-000000000001';
  v_emp_a2 uuid := '55000000-0000-4000-8000-000000000002';
  v_emp_b1 uuid := '55000000-0000-4000-8000-000000000011';

  v_appt_a1 uuid := '56000000-0000-4000-8000-000000000001';
  v_appt_a2 uuid := '56000000-0000-4000-8000-000000000002';
  v_appt_a3 uuid := '56000000-0000-4000-8000-000000000003';
  v_appt_b1 uuid := '56000000-0000-4000-8000-000000000011';

  v_sess_a1 uuid := '57000000-0000-4000-8000-000000000001';
  v_foll_a1 uuid := '58000000-0000-4000-8000-000000000001';
  v_today date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  select id into v_loc_a from boxik.locations where workspace_id = v_ws_a and is_default = true limit 1;
  select id into v_loc_b from boxik.locations where workspace_id = v_ws_b and is_default = true limit 1;
  select id into v_reg_a from boxik.cash_registers where workspace_id = v_ws_a limit 1;
  select id into v_pm_cash_a from boxik.payment_methods where workspace_id = v_ws_a and code = 'cash' limit 1;
  select id into v_pm_mp_a from boxik.payment_methods where workspace_id = v_ws_a and code = 'qr' limit 1;
  select id into v_exp_cat_a from boxik.expense_categories where workspace_id = v_ws_a limit 1;
  select id into v_inc_cat_a from boxik.income_categories where workspace_id = v_ws_a limit 1;
  select id into v_mem_oper_a from boxik.workspace_members where workspace_id = v_ws_a and user_id = v_u_oper_a limit 1;
  select id into v_mem_oper_b from boxik.workspace_members where workspace_id = v_ws_b and user_id = v_u_oper_b limit 1;

  -- Boxes y horarios comerciales
  insert into boxik.boxes (id, workspace_id, location_id, name, sort_order) values
    (v_box_a1, v_ws_a, v_loc_a, 'Box 1 · Express', 1),
    (v_box_a2, v_ws_a, v_loc_a, 'Box 2 · Detailing', 2),
    (v_box_b1, v_ws_b, v_loc_b, 'Box A · Principal', 1)
  on conflict (id) do nothing;

  insert into boxik.business_hours (workspace_id, weekday, opens_at, closes_at, is_closed)
  select ws.id, d.wd, '08:30:00'::time, '19:30:00'::time, (d.wd = 0)
  from (values (v_ws_a), (v_ws_b)) as ws(id)
  cross join generate_series(0, 6) as d(wd)
  on conflict (workspace_id, weekday) do nothing;

  -- Categorías y servicios (importes en centavos ARS)
  insert into boxik.service_categories (id, workspace_id, name, sort_order) values
    (v_cat_a1, v_ws_a, 'Lavados', 1),
    (v_cat_a2, v_ws_a, 'Estética vehicular', 2)
  on conflict (id) do nothing;

  insert into boxik.services (id, workspace_id, category_id, name, description, price_minor, estimated_minutes, complexity_points) values
    (v_svc_a1, v_ws_a, v_cat_a1, 'Lavado completo + cera', 'Carrocería, interior completo y protección rápida', 2200000, 45, 1.50),
    (v_svc_a2, v_ws_a, v_cat_a2, 'Limpieza profunda interior', 'Tapizados, plásticos y ozono', 3800000, 90, 2.50),
    (v_svc_b1, v_ws_b, null,     'Lavado Norte Full', 'Servicio integral AutoSpa Norte', 2500000, 50, 1.50)
  on conflict (id) do nothing;

  -- Clientes y vehículos
  insert into boxik.customers (id, workspace_id, full_name, phone_raw, phone_e164, email, notes, created_by) values
    (v_cust_a1, v_ws_a, 'Juan Pérez', '11 4455 6677', '+5491144556677', 'juan.perez@test.local', 'Prefiere aromatizador cítrico', v_u_recep_a),
    (v_cust_a2, v_ws_a, 'María Gómez', '11 5588 1122', '+5491155881122', 'maria.gomez@test.local', null, v_u_recep_a),
    (v_cust_a3, v_ws_a, 'Carlos Rodríguez', '11 6677 9900', '+5491166779900', null, 'Cliente a recuperar', v_u_owner_a),
    (v_cust_b1, v_ws_b, 'Cliente Privado B', '11 3322 1100', '+5491133221100', 'privado.b@test.local', 'Dato exclusivo de Org B', v_u_owner_b)
  on conflict (id) do nothing;

  insert into boxik.vehicles (id, workspace_id, customer_id, plate_raw, plate_format, vehicle_type, brand, model, color, year) values
    (v_veh_a1, v_ws_a, v_cust_a1, 'AE 456 BC', 'mercosur_car', 'suv',    'Toyota',     'Corolla Cross', 'Blanco', 2023),
    (v_veh_a2, v_ws_a, v_cust_a2, 'AD 123 XY', 'mercosur_car', 'car',    'Volkswagen', 'Golf',          'Gris',   2021),
    (v_veh_a3, v_ws_a, v_cust_a3, 'ABC 987',   'old_1995',     'pickup', 'Ford',       'Ranger',        'Negro',  2018),
    (v_veh_b1, v_ws_b, v_cust_b1, 'AF 999 ZZ', 'mercosur_car', 'car',    'Peugeot',    '208',           'Azul',   2024)
  on conflict (id) do nothing;

  -- Empleados vinculados a operadores
  -- El puesto es el rol: los vinculados toman el de su cuenta y Mateo, sin cuenta, el de Operador
  insert into boxik.employees (id, workspace_id, member_id, full_name, phone_e164, role_id, hired_at) values
    (v_emp_a1, v_ws_a, v_mem_oper_a, 'Tomás Operador A', '+5491140000004', '10000000-0000-4000-8000-000000000004', '2025-03-01'),
    (v_emp_a2, v_ws_a, null,         'Mateo Detailing',  '+5491140000099', '10000000-0000-4000-8000-000000000004', '2025-06-15'),
    (v_emp_b1, v_ws_b, v_mem_oper_b, 'Bruno Operador B', '+5491140000008', '10000000-0000-4000-8000-000000000004', '2025-04-10')
  on conflict (id) do nothing;

  -- Turnos en distintos estados (Org A + Org B)
  insert into boxik.appointments (
    id, workspace_id, customer_id, vehicle_id, box_id, status, is_walk_in,
    scheduled_start, scheduled_end, received_at, started_at, ready_at, delivered_at, total_minor, created_by
  ) values
    (
      v_appt_a1, v_ws_a, v_cust_a1, v_veh_a1, v_box_a1, 'delivered', false,
      (v_today::timestamp + time '09:00') at time zone 'America/Argentina/Buenos_Aires',
      (v_today::timestamp + time '09:45') at time zone 'America/Argentina/Buenos_Aires',
      now() - interval '3 hours', now() - interval '2 hours 45 minutes', now() - interval '2 hours', now() - interval '1 hour 30 minutes',
      2200000, v_u_recep_a
    ),
    (
      v_appt_a2, v_ws_a, v_cust_a2, v_veh_a2, v_box_a2, 'in_progress', true,
      (v_today::timestamp + time '11:00') at time zone 'America/Argentina/Buenos_Aires',
      (v_today::timestamp + time '12:30') at time zone 'America/Argentina/Buenos_Aires',
      now() - interval '40 minutes', now() - interval '20 minutes', null, null,
      3800000, v_u_recep_a
    ),
    (
      v_appt_a3, v_ws_a, v_cust_a3, v_veh_a3, v_box_a1, 'delivered', false,
      ((v_today - 65)::timestamp + time '10:00') at time zone 'America/Argentina/Buenos_Aires',
      ((v_today - 65)::timestamp + time '10:45') at time zone 'America/Argentina/Buenos_Aires',
      now() - interval '65 days', now() - interval '65 days', now() - interval '65 days', now() - interval '65 days',
      2200000, v_u_owner_a
    ),
    (
      v_appt_b1, v_ws_b, v_cust_b1, v_veh_b1, v_box_b1, 'received', false,
      (v_today::timestamp + time '10:00') at time zone 'America/Argentina/Buenos_Aires',
      (v_today::timestamp + time '10:50') at time zone 'America/Argentina/Buenos_Aires',
      now() - interval '15 minutes', null, null, null,
      2500000, v_u_owner_b
    )
  on conflict (id) do nothing;

  insert into boxik.appointment_services (
    id, workspace_id, appointment_id, service_id, service_name_snapshot,
    unit_price_minor, discount_minor, estimated_minutes_snapshot, complexity_points_snapshot
  ) values
    ('56100000-0000-4000-8000-000000000001', v_ws_a, v_appt_a1, v_svc_a1, 'Lavado completo + cera',    2200000, 0, 45, 1.50),
    ('56100000-0000-4000-8000-000000000002', v_ws_a, v_appt_a2, v_svc_a2, 'Limpieza profunda interior', 3800000, 0, 90, 2.50),
    ('56100000-0000-4000-8000-000000000003', v_ws_a, v_appt_a3, v_svc_a1, 'Lavado completo + cera',    2200000, 0, 45, 1.50),
    ('56100000-0000-4000-8000-000000000011', v_ws_b, v_appt_b1, v_svc_b1, 'Lavado Norte Full',         2500000, 0, 50, 1.50)
  on conflict (id) do nothing;

  insert into boxik.appointment_assignments (
    id, workspace_id, appointment_id, employee_id, assignment_role, assigned_by
  ) values
    ('56200000-0000-4000-8000-000000000001', v_ws_a, v_appt_a1, v_emp_a1, 'worker', v_u_recep_a),
    ('56200000-0000-4000-8000-000000000002', v_ws_a, v_appt_a2, v_emp_a1, 'worker', v_u_recep_a),
    ('56200000-0000-4000-8000-000000000003', v_ws_a, v_appt_a2, v_emp_a2, 'worker', v_u_recep_a),
    ('56200000-0000-4000-8000-000000000011', v_ws_b, v_appt_b1, v_emp_b1, 'worker', v_u_owner_b)
  on conflict (id) do nothing;

  -- Caja abierta + cobro + egreso en Org A
  insert into boxik.cash_sessions (id, workspace_id, cash_register_id, status, opening_float_minor, opened_by)
  values (v_sess_a1, v_ws_a, v_reg_a, 'open', 1000000, v_u_fin_a)
  on conflict (id) do nothing;

  insert into boxik.payments (
    id, workspace_id, appointment_id, customer_id, cash_session_id, payment_method_id, income_category_id,
    kind, amount_minor, status, idempotency_key, recorded_by
  ) values
    ('57100000-0000-4000-8000-000000000001', v_ws_a, v_appt_a1, v_cust_a1, v_sess_a1, v_pm_cash_a, v_inc_cat_a, 'payment', 2200000, 'confirmed', 'seed-pay-a1', v_u_recep_a),
    ('57100000-0000-4000-8000-000000000002', v_ws_a, v_appt_a2, v_cust_a2, v_sess_a1, v_pm_mp_a,   v_inc_cat_a, 'payment', 1500000, 'confirmed', 'seed-pay-a2', v_u_recep_a)
  on conflict (id) do nothing;

  insert into boxik.expenses (
    id, workspace_id, cash_session_id, payment_method_id, expense_category_id,
    amount_minor, description, status, idempotency_key, recorded_by
  ) values (
    '57200000-0000-4000-8000-000000000001', v_ws_a, v_sess_a1, v_pm_cash_a, v_exp_cat_a,
    450000, 'Bidón shampoo neutro 5L', 'confirmed', 'seed-exp-a1', v_u_fin_a
  ) on conflict (id) do nothing;

  -- Seguimiento CRM en cliente inactivo Carlos Rodríguez
  insert into boxik.customer_followups (id, workspace_id, customer_id, status, reason, opened_by)
  values (v_foll_a1, v_ws_a, v_cust_a3, 'pending', 'Más de 60 días sin visita', v_u_owner_a)
  on conflict (id) do nothing;

  insert into boxik.followup_activities (id, workspace_id, followup_id, activity_type, body, actor_user_id)
  values ('58100000-0000-4000-8000-000000000001', v_ws_a, v_foll_a1, 'note', 'Preparar mensaje de recuperación con descuento sugerido.', v_u_owner_a)
  on conflict (id) do nothing;
end;
$$;
