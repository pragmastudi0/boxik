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
  insert into public.platform_admins (user_id, granted_by, note)
  values (v_u_superadmin, v_u_superadmin, 'Seed local Fase 2 — PRAGMA Studio')
  on conflict (user_id) do nothing;

  -- 3. Organizaciones y suscripciones base
  select id into v_plan_base from public.plans where code = 'base' limit 1;

  insert into public.organizations (id, display_name, legal_name, country_code, status, created_by) values
    (v_org_a, 'Lavadero Del Parque S.R.L.', 'Lavadero Del Parque S.R.L.', 'AR', 'active', v_u_superadmin),
    (v_org_b, 'AutoSpa Norte S.A.', 'AutoSpa Norte S.A.', 'AR', 'active', v_u_superadmin),
    (v_org_c, 'Lavadero Suspendido Demo', 'Lavadero Suspendido Demo', 'AR', 'active', v_u_superadmin)
  on conflict (id) do nothing;

  insert into public.organization_subscriptions (organization_id, plan_id, status) values
    (v_org_a, v_plan_base, 'active'),
    (v_org_b, v_plan_base, 'active'),
    (v_org_c, v_plan_base, 'active')
  on conflict do nothing;

  -- 4. Workspaces (A activo, B activo, C suspendido)
  insert into public.workspaces (
    id, organization_id, name, slug, status, timezone, country_code, currency_code,
    brand_color, contact_email, suspended_at, suspended_reason
  ) values
    (v_ws_a, v_org_a, 'Lavadero Del Parque', 'del-parque', 'active', 'America/Argentina/Buenos_Aires', 'AR', 'ARS', '#FF5A1F', 'hola@delparque.test.local', null, null),
    (v_ws_b, v_org_b, 'AutoSpa Norte', 'autospa-norte', 'active', 'America/Argentina/Buenos_Aires', 'AR', 'ARS', '#1F9E68', 'contacto@autospanorte.test.local', null, null),
    (v_ws_c, v_org_c, 'Lavadero Suspendido', 'suspendido-demo', 'suspended', 'America/Argentina/Buenos_Aires', 'AR', 'ARS', '#D97706', 'soporte@suspendido.test.local', now(), 'Suspensión administrativa de prueba (D-06)')
  on conflict (id) do nothing;

  insert into public.workspace_settings (workspace_id) values
    (v_ws_a),
    (v_ws_b),
    (v_ws_c)
  on conflict (workspace_id) do nothing;

  -- 5. Membresías multi-workspace
  insert into public.workspace_members (workspace_id, user_id, role_id, status, invited_by) values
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

  update public.workspace_members
     set revoked_at = now(),
         revoked_by = v_u_owner_a
   where workspace_id = v_ws_a
     and user_id = v_u_revoked_a
     and revoked_at is null;
end;
$$;
