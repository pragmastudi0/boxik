begin;
select plan(29);

-- IDs de seed local
-- WS A: 30000000-0000-4000-8000-000000000001
-- WS B: 30000000-0000-4000-8000-000000000002
-- WS C (suspended): 30000000-0000-4000-8000-000000000003
-- Users:
--   superadmin: 40000000-0000-4000-8000-000000000000
--   owner.a:    40000000-0000-4000-8000-000000000001
--   admin.a:    40000000-0000-4000-8000-000000000002
--   recep.a:    40000000-0000-4000-8000-000000000003
--   oper.a:     40000000-0000-4000-8000-000000000004
--   fin.a:      40000000-0000-4000-8000-000000000005
--   revoked:    40000000-0000-4000-8000-000000000006
--   owner.b:    40000000-0000-4000-8000-000000000007
--   multi:      40000000-0000-4000-8000-000000000009
--   nomember:   40000000-0000-4000-8000-000000000010
--   owner.susp: 40000000-0000-4000-8000-000000000011
--   oper.susp:  40000000-0000-4000-8000-000000000012

-- ============================================================================
-- A. AISLAMIENTO HORIZONTAL (como owner.a sobre Workspace B)
-- ============================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);

select is(
  (select count(*)::int from public.workspaces where id = '30000000-0000-4000-8000-000000000002'),
  0,
  'owner.a ve 0 filas de workspace B'
);

select is(
  (select count(*)::int from public.workspace_members where workspace_id = '30000000-0000-4000-8000-000000000002'),
  0,
  'owner.a ve 0 membresías de workspace B'
);

select throws_ok(
  $$ select * from public.list_workspace_members('30000000-0000-4000-8000-000000000002') $$,
  '42501',
  null,
  'owner.a no puede listar miembros de workspace B vía RPC'
);

select throws_ok(
  $$ select * from public.create_invitation('30000000-0000-4000-8000-000000000002', 'x@test.local', '10000000-0000-4000-8000-000000000004', 7) $$,
  '42501',
  null,
  'owner.a no puede crear invitaciones en workspace B'
);

update public.workspace_settings
   set slot_minutes = 30
 where workspace_id = '30000000-0000-4000-8000-000000000002';

reset role;
select is(
  (select slot_minutes from public.workspace_settings where workspace_id = '30000000-0000-4000-8000-000000000002'),
  15,
  'owner.a afecta 0 filas al intentar actualizar workspace_settings de B'
);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);

-- ============================================================================
-- B. ANTI-ESCALAMIENTO Y AISLAMIENTO VERTICAL EN WORKSPACE A
-- ============================================================================
-- 6. owner.a no puede modificar permisos de plataforma ni usar RPC platform
select throws_ok(
  $$ select * from public.platform_metrics() $$,
  '42501',
  'platform_admin_required',
  'owner.a rechazado en RPC platform_metrics'
);

select throws_ok(
  $$ insert into public.platform_admins (user_id) values ('40000000-0000-4000-8000-000000000001') $$,
  '42501',
  null,
  'owner.a no puede insertarse en platform_admins'
);

-- 7. operator (oper.a): sin customers.read ni members.read ni cash.read (D-08)
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}', true);

select ok(
  not exists (
    select 1 from public.get_my_permissions('30000000-0000-4000-8000-000000000001')
    where permission_code in ('customers.read', 'vehicles.read', 'members.read', 'cash.read', 'finance.reports')
  )
  and exists (
    select 1 from public.get_my_permissions('30000000-0000-4000-8000-000000000001')
    where permission_code = 'jobs.read_assigned'
  ),
  'oper.a tiene jobs.read_assigned pero NO PII comercial ni caja ni administración (D-08)'
);

select throws_ok(
  $$ select * from public.list_workspace_members('30000000-0000-4000-8000-000000000001') $$,
  '42501',
  null,
  'oper.a no puede listar miembros de workspace A'
);

-- 8. admin.a no puede invitar/promover Owner, ni modificar a owner.a, ni crear rol con payments.void
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}', true);

select throws_ok(
  $$ select * from public.create_invitation('30000000-0000-4000-8000-000000000001', 'newowner@test.local', '10000000-0000-4000-8000-000000000001', 7) $$,
  '42501',
  null,
  'admin.a no puede invitar rol Owner'
);

select throws_ok(
  $$
    select public.revoke_member(wm.id)
    from public.workspace_members wm
    where wm.workspace_id = '30000000-0000-4000-8000-000000000001'
      and wm.user_id = '40000000-0000-4000-8000-000000000001'
  $$,
  '42501',
  null,
  'admin.a no puede revocar a un Owner'
);

select throws_ok(
  $$ select * from public.create_custom_role('30000000-0000-4000-8000-000000000001', 'escalated', 'Escalado', 'Intento', array['payments.void']) $$,
  '42501',
  null,
  'admin.a no puede crear rol personalizado sin permiso roles.manage / payments.void'
);

-- 9. receptionist (recep.a) y finance (fin.a) no pueden gestionar roles ni miembros
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}', true);
select throws_ok(
  $$ select * from public.create_custom_role('30000000-0000-4000-8000-000000000001', 'recep_custom', 'X', '', array['workspace.read']) $$,
  '42501',
  null,
  'recep.a no puede crear roles personalizados'
);

select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal1"}', true);
select throws_ok(
  $$ select * from public.create_invitation('30000000-0000-4000-8000-000000000001', 'f@test.local', '10000000-0000-4000-8000-000000000004', 7) $$,
  '42501',
  null,
  'fin.a no puede invitar miembros'
);

-- 10. Proteger último Owner activo (multi también es owner en A; revocamos multi temporalmente y probamos dejar sin Owner a owner.a)
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);

-- owner.a no puede cambiar su propio rol ni auto-revocarse directamente
select throws_ok(
  $$
    select public.change_member_role(wm.id, '10000000-0000-4000-8000-000000000002')
    from public.workspace_members wm
    where wm.workspace_id = '30000000-0000-4000-8000-000000000001'
      and wm.user_id = '40000000-0000-4000-8000-000000000001'
  $$,
  '42501',
  'cannot_change_own_role',
  'ningún miembro puede cambiar su propio rol'
);

-- owner.susp es único Owner de WS C; probar en otro workspace creado por superadmin o revocar multi como owner.a y verificar leave_workspace de owner.a
select is(
  (select status from public.revoke_member((select id from public.workspace_members where workspace_id = '30000000-0000-4000-8000-000000000001' and user_id = '40000000-0000-4000-8000-000000000009'))),
  'revoked',
  'owner.a puede revocar al segundo Owner dejando 1 Owner activo'
);

select throws_ok(
  $$ select public.leave_workspace('30000000-0000-4000-8000-000000000001') $$,
  'P0001',
  'last_owner_protected',
  'último Owner activo no puede abandonar el workspace ni dejarlo huérfano'
);

-- Restaurar a multi para las pruebas siguientes (owner.a lo reactiva)
select is(
  (select status from public.reactivate_member((select id from public.workspace_members where workspace_id = '30000000-0000-4000-8000-000000000001' and user_id = '40000000-0000-4000-8000-000000000009'))),
  'active',
  'owner.a reactiva al segundo Owner'
);

-- 11. Inmutabilidad de workspace_id al intentar mover workspace_settings de A hacia B
select throws_ok(
  $$ update public.workspace_settings set workspace_id = '30000000-0000-4000-8000-000000000002' where workspace_id = '30000000-0000-4000-8000-000000000001' $$,
  '42501',
  null,
  'no se puede mutar workspace_id en workspace_settings (privilegio revocado + trigger)'
);

-- ============================================================================
-- C. MULTI-WORKSPACE, REVOCACIÓN, SIN MEMBRESÍA Y SUSPENSIÓN (D-06)
-- ============================================================================
-- Multi tiene Owner en A y Operator en B (sin mezcla)
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000009","role":"authenticated","aal":"aal1"}', true);

select ok(
  exists (select 1 from public.get_my_permissions('30000000-0000-4000-8000-000000000001') where permission_code = 'members.manage')
  and not exists (select 1 from public.get_my_permissions('30000000-0000-4000-8000-000000000002') where permission_code = 'members.manage')
  and exists (select 1 from public.get_my_permissions('30000000-0000-4000-8000-000000000002') where permission_code = 'jobs.read_assigned'),
  'usuario multi-workspace mantiene Owner en A y únicamente Operator en B'
);

-- Revocado: 0 workspaces, 0 permisos
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000006","role":"authenticated","aal":"aal1"}', true);

select is(
  (select count(*)::int from public.get_my_workspaces()) + (select count(*)::int from public.get_my_permissions('30000000-0000-4000-8000-000000000001')),
  0,
  'membresía revocada ve 0 workspaces y 0 permisos aunque tenga JWT'
);

-- Sin membresía: 0 filas en workspaces
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000010","role":"authenticated","aal":"aal1"}', true);

select is(
  (select count(*)::int from public.workspaces) + (select count(*)::int from public.get_my_workspaces()),
  0,
  'usuario sin membresía ve 0 filas de workspaces'
);

-- Workspace C suspendido: oper.suspended ve 0 filas operativas y 0 permisos; owner.suspended tampoco opera pero SÍ exporta (D-06)
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000012","role":"authenticated","aal":"aal1"}', true);

select is(
  (select count(*)::int from public.workspaces) + (select count(*)::int from public.get_my_permissions('30000000-0000-4000-8000-000000000003')),
  0,
  'operador en workspace suspendido no obtiene permisos ni filas de workspaces'
);

select throws_ok(
  $$ select public.export_suspended_workspace_data('30000000-0000-4000-8000-000000000003') $$,
  '42501',
  'owner_required_for_export',
  'operador no puede exportar datos de workspace suspendido'
);

select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000011","role":"authenticated","aal":"aal1"}', true);

select is(
  (select count(*)::int from public.workspaces where id = '30000000-0000-4000-8000-000000000003'),
  0,
  'owner de workspace suspendido no puede consultar tabla operativa workspaces por RLS'
);

select is(
  (select public.export_suspended_workspace_data('30000000-0000-4000-8000-000000000003') #>> '{workspace,status}'),
  'suspended',
  'owner de workspace suspendido puede exportar sus datos propios sin reactivar el espacio (D-06)'
);

-- ============================================================================
-- D. SUPERADMIN: AAL1 BLOQUEADO, AAL2 HABILITADO SIN PRIVILEGIOS OPERATIVOS (D-07 / D-09)
-- ============================================================================
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000000","role":"authenticated","aal":"aal1"}', true);

select throws_ok(
  $$ select * from public.platform_metrics() $$,
  '42501',
  'mfa_required',
  'SUPERADMIN sin AAL2 es bloqueado en backend con mfa_required (D-07)'
);

select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000000","role":"authenticated","aal":"aal2"}', true);

select ok(
  (select total_workspaces >= 3 from public.platform_metrics()),
  'SUPERADMIN con AAL2 accede a métricas agregadas globales'
);

select is(
  (select count(*)::int from public.get_my_permissions('30000000-0000-4000-8000-000000000001')),
  0,
  'SUPERADMIN con AAL2 no obtiene permisos operativos sobre workspaces de clientes (D-09)'
);

select * from finish();
rollback;
