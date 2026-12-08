begin;
select no_plan();

create or replace function pg_temp.act_as(p_sub text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', 'aal1')::text, true);
end $$;

-- Seed: A = 30..01 (del-parque), B = 30..02 (autospa-norte)
-- owner.a ...01 · admin.a ...02 · recep.a ...03 · oper.a ...04 · owner.b ...07 · nomember ...10
-- Ficha a1 = Tomás (vinculado a oper.a) · a2 = Mateo (sin cuenta) · b1 = Bruno (B)
-- Roles: owner ...01 · admin ...02 · receptionist ...03 · operator ...04

insert into boxik.roles (id, workspace_id, key, name, description, is_system)
values ('61000000-0000-4000-8000-0000000000b1', '30000000-0000-4000-8000-000000000002', 'lavador_b', 'Lavador B', 'Rol de prueba de B', false);

-- Estructura y privilegios
select col_not_null('boxik', 'employees', 'role_id', 'Toda ficha tiene puesto');
select is(has_column_privilege('authenticated', 'boxik.employees', 'position', 'UPDATE'), false, 'El puesto de texto libre ya no se escribe');
select is(has_column_privilege('authenticated', 'boxik.employees', 'position', 'INSERT'), false, 'El puesto de texto libre no se carga');
select is(has_column_privilege('authenticated', 'boxik.employees', 'role_id', 'UPDATE'), true, 'El puesto se escribe como rol');
select is(has_column_privilege('authenticated', 'boxik.workspace_invitations', 'employee_id', 'SELECT'), true, 'La pantalla lee a qué ficha va cada invitación');
select is(has_column_privilege('authenticated', 'boxik.workspace_invitations', 'token_hash', 'SELECT'), false, 'El hash del token sigue sin leerse');
select is(has_function_privilege('anon', 'boxik.create_invitation(uuid, text, uuid, integer, uuid)', 'EXECUTE'), false, 'anon no invita');
select is(
  (select role_id from boxik.employees where id = '55000000-0000-4000-8000-000000000001'),
  '10000000-0000-4000-8000-000000000004'::uuid,
  'La ficha vinculada tiene el rol de su cuenta');

set local role authenticated;

-- Admin A carga y edita fichas sin cuenta
select pg_temp.act_as('40000000-0000-4000-8000-000000000002');
select lives_ok(
  $$ insert into boxik.employees (workspace_id, full_name, role_id)
     values ('30000000-0000-4000-8000-000000000001', 'Puesto Recepción', '10000000-0000-4000-8000-000000000003') $$,
  'Admin A carga una persona sin cuenta con puesto Recepción');
select lives_ok(
  $$ insert into boxik.employees (workspace_id, full_name)
     values ('30000000-0000-4000-8000-000000000001', 'Sin puesto elegido') $$,
  'Sin puesto explícito la ficha se carga');
select is(
  (select role_id from boxik.employees where full_name = 'Sin puesto elegido'),
  '10000000-0000-4000-8000-000000000004'::uuid,
  'El puesto por defecto es Operador');
select throws_ok(
  $$ update boxik.employees set role_id = '61000000-0000-4000-8000-0000000000b1' where full_name = 'Puesto Recepción' $$,
  '42501', 'invalid_role_for_workspace',
  'Un rol de otro workspace no se usa como puesto');
select throws_ok(
  $$ insert into boxik.employees (workspace_id, full_name, role_id)
     values ('30000000-0000-4000-8000-000000000001', 'Otro dueño', '10000000-0000-4000-8000-000000000001') $$,
  '42501', 'only_owner_can_assign_owner',
  'Un Admin no asigna el puesto Propietario');
select lives_ok(
  $$ update boxik.employees set role_id = '10000000-0000-4000-8000-000000000003' where id = '55000000-0000-4000-8000-000000000001' $$,
  'Admin A intenta cambiar el puesto de una persona con cuenta');
select is(
  (select role_id from boxik.employees where id = '55000000-0000-4000-8000-000000000001'),
  '10000000-0000-4000-8000-000000000004'::uuid,
  'El puesto de una persona con cuenta sigue siendo el rol de la cuenta');

-- Permiso negativo: Recepción ve pero no edita
select pg_temp.act_as('40000000-0000-4000-8000-000000000003');
select is(
  (select count(*)::int from boxik.employees where id = '55000000-0000-4000-8000-000000000002'),
  1,
  'Recepción ve la ficha y su puesto');
update boxik.employees set role_id = '10000000-0000-4000-8000-000000000002'
 where id = '55000000-0000-4000-8000-000000000002';
select throws_ok(
  $$ insert into boxik.employees (workspace_id, full_name) values ('30000000-0000-4000-8000-000000000001', 'Recepción carga') $$,
  '42501', null,
  'Recepción no carga personas');

-- Aislamiento: Owner B no toca ni ve fichas de A
select pg_temp.act_as('40000000-0000-4000-8000-000000000007');
select is(
  (select count(*)::int from boxik.employees where workspace_id = '30000000-0000-4000-8000-000000000001'),
  0,
  'Owner B no ve el personal de A');
update boxik.employees set role_id = '10000000-0000-4000-8000-000000000003'
 where id = '55000000-0000-4000-8000-000000000002';
select throws_ok(
  $$ select boxik.create_invitation('30000000-0000-4000-8000-000000000002', 'cruce@test.local', '10000000-0000-4000-8000-000000000004', 7, '55000000-0000-4000-8000-000000000002') $$,
  '42501', 'employee_invalid_for_invitation',
  'Owner B no asocia una invitación de B a una ficha de A');

-- Owner A: cambio de rol de la cuenta arrastra el puesto
select pg_temp.act_as('40000000-0000-4000-8000-000000000001');
select is(
  (select role_id from boxik.employees where id = '55000000-0000-4000-8000-000000000002'),
  '10000000-0000-4000-8000-000000000004'::uuid,
  'Recepción y Owner B no cambiaron el puesto de Mateo');
select lives_ok(
  $$ select boxik.change_member_role(
       (select id from boxik.workspace_members where workspace_id = '30000000-0000-4000-8000-000000000001' and user_id = '40000000-0000-4000-8000-000000000004'),
       '10000000-0000-4000-8000-000000000003') $$,
  'Owner A cambia el rol de oper.a a Recepción');
select is(
  (select role_id from boxik.employees where id = '55000000-0000-4000-8000-000000000001'),
  '10000000-0000-4000-8000-000000000003'::uuid,
  'El puesto de la ficha sigue el nuevo rol de la cuenta');

-- Invitación asociada a la ficha
select throws_ok(
  $$ select boxik.create_invitation('30000000-0000-4000-8000-000000000001', 'tomas2@test.local', '10000000-0000-4000-8000-000000000004', 7, '55000000-0000-4000-8000-000000000001') $$,
  '42501', 'employee_invalid_for_invitation',
  'No se invita a una ficha que ya tiene cuenta');

create temp table t_inv on commit drop as
select * from boxik.create_invitation(
  '30000000-0000-4000-8000-000000000001', 'nomember@test.local',
  '10000000-0000-4000-8000-000000000004', 7, '55000000-0000-4000-8000-000000000002');

select is(
  (select employee_id from boxik.workspace_invitations where id = (select invitation_id from t_inv)),
  '55000000-0000-4000-8000-000000000002'::uuid,
  'La invitación queda asociada a la ficha de Mateo');
select throws_ok(
  $$ select boxik.create_invitation('30000000-0000-4000-8000-000000000001', 'mateo.otro@test.local', '10000000-0000-4000-8000-000000000004', 7, '55000000-0000-4000-8000-000000000002') $$,
  '23505', 'employee_invitation_pending',
  'Una sola invitación pendiente por ficha');

-- Aceptar la invitación vincula la ficha con la nueva cuenta
select pg_temp.act_as('40000000-0000-4000-8000-000000000010');
select lives_ok(
  $$ select boxik.accept_invitation((select token from t_inv)) $$,
  'nomember acepta la invitación');

reset role;

select is(
  (select wm.user_id
     from boxik.employees e
     join boxik.workspace_members wm on wm.id = e.member_id
    where e.id = '55000000-0000-4000-8000-000000000002'),
  '40000000-0000-4000-8000-000000000010'::uuid,
  'La ficha de Mateo queda vinculada a la cuenta que aceptó');
select is(
  (select role_id from boxik.employees where id = '55000000-0000-4000-8000-000000000002'),
  '10000000-0000-4000-8000-000000000004'::uuid,
  'El puesto de Mateo es el rol de la invitación');
select is(
  (select count(*)::int from boxik.audit_logs
    where action = 'employee.member_linked'
      and entity_id = '55000000-0000-4000-8000-000000000002'),
  1,
  'La vinculación queda auditada');
select * from finish();
rollback;
