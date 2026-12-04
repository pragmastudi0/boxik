begin;
select no_plan();

create or replace function pg_temp.act_as(p_sub text, p_aal text default 'aal1') returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', p_aal)::text, true);
end $$;

-- Seed: A = del-parque, B = autospa-norte, C = suspendido
-- owner.a ...01 · oper.a ...04 · revoked ...06 · owner.b ...07 · multi ...09 · owner.suspended ...11 · superadmin ...00

select has_table('boxik', 'onboarding_progress', 'Existe la tabla de progreso');
select is((select relforcerowsecurity from pg_class where oid = 'boxik.onboarding_progress'::regclass), true, 'RLS forzado');
select is(has_table_privilege('authenticated', 'boxik.onboarding_progress', 'INSERT'), false, 'Sin INSERT directo');
select is(has_table_privilege('authenticated', 'boxik.onboarding_progress', 'UPDATE'), false, 'Sin UPDATE directo');
select is(has_table_privilege('authenticated', 'boxik.onboarding_progress', 'DELETE'), false, 'Sin DELETE directo');
select is(has_function_privilege('anon', 'boxik.save_onboarding_progress(uuid, text, integer, text, text, integer, boolean)', 'EXECUTE'), false, 'anon no guarda progreso');
select is(has_function_privilege('anon', 'boxik.get_workspace_setup_status(uuid)', 'EXECUTE'), false, 'anon no consulta la puesta en marcha');

set local role authenticated;

-- Primer ingreso: sin filas = no iniciado
select pg_temp.act_as('40000000-0000-4000-8000-000000000001');
select is((select count(*)::int from boxik.onboarding_progress), 0, 'Primer ingreso: sin progreso');

select lives_ok($$ select boxik.save_onboarding_progress('30000000-0000-4000-8000-000000000001', 'general', 1, 'in_progress', 'agenda', 2) $$, 'Owner A inicia el recorrido general');
select results_eq(
  $$ select status, last_step_id, last_step_index, started_at is not null from boxik.onboarding_progress where tour_id = 'general' $$,
  $$ values ('in_progress'::text, 'agenda'::text, 2, true) $$,
  'Queda en progreso con el último paso');

select lives_ok($$ select boxik.save_onboarding_progress('30000000-0000-4000-8000-000000000001', 'general', 1, 'completed', 'fin', 7) $$, 'Owner A completa el recorrido');
select results_eq(
  $$ select status, completed_at is not null, skipped_at is null from boxik.onboarding_progress where tour_id = 'general' $$,
  $$ values ('completed'::text, true, true) $$,
  'Queda completado con fecha de finalización');
select is((select count(*)::int from boxik.onboarding_progress where tour_id = 'general'), 1, 'Una sola fila por usuario, workspace y recorrido');

select lives_ok($$ select boxik.save_onboarding_progress('30000000-0000-4000-8000-000000000001', 'module.agenda', 1, 'skipped') $$, 'Omitir un recorrido');
select is((select skipped_at is not null from boxik.onboarding_progress where tour_id = 'module.agenda'), true, 'Registra la fecha de omisión');
select lives_ok($$ select boxik.save_onboarding_progress('30000000-0000-4000-8000-000000000001', 'module.agenda', 1, 'in_progress', 'agenda-new', 0) $$, 'Retomar un recorrido omitido');
select results_eq(
  $$ select status, skipped_at is null from boxik.onboarding_progress where tour_id = 'module.agenda' $$,
  $$ values ('in_progress'::text, true) $$,
  'Reiniciar limpia la omisión');

select lives_ok($$ select boxik.save_onboarding_progress('30000000-0000-4000-8000-000000000001', 'setup.checklist', 1, 'in_progress', null, 0, true) $$, 'Minimizar el checklist');
select is((select collapsed from boxik.onboarding_progress where tour_id = 'setup.checklist'), true, 'Se guarda minimizado');
select lives_ok($$ select boxik.save_onboarding_progress('30000000-0000-4000-8000-000000000001', 'setup.checklist', 1, 'skipped') $$, 'Ocultar el checklist sin indicar collapsed');
select is((select collapsed from boxik.onboarding_progress where tour_id = 'setup.checklist'), true, 'collapsed null conserva el valor anterior');

-- Validaciones
select throws_ok($$ select boxik.save_onboarding_progress('30000000-0000-4000-8000-000000000001', 'general', 1, 'hecho') $$, '22023', 'onboarding_invalid_status', 'Estado inválido');
select throws_ok($$ select boxik.save_onboarding_progress('30000000-0000-4000-8000-000000000001', 'platform.console', 1, 'in_progress') $$, '22023', 'onboarding_invalid_tour', 'Un recorrido de plataforma no se guarda en un workspace');
select throws_ok($$ select boxik.save_onboarding_progress('30000000-0000-4000-8000-000000000001', 'General; drop', 1, 'in_progress') $$, '23514', null, 'Identificador de recorrido con formato inválido');
select throws_ok($$ select boxik.save_onboarding_progress(null, 'platform.console', 1, 'in_progress') $$, '42501', 'platform_admin_required', 'Un Owner no guarda progreso de plataforma');

-- Aislamiento entre empresas
select throws_ok($$ select boxik.save_onboarding_progress('30000000-0000-4000-8000-000000000002', 'general', 1, 'in_progress') $$, '42501', null, 'Owner A no escribe en el workspace B');

select pg_temp.act_as('40000000-0000-4000-8000-000000000007');
select is((select count(*)::int from boxik.onboarding_progress), 0, 'Owner B no ve el progreso de Owner A');
select lives_ok($$ select boxik.save_onboarding_progress('30000000-0000-4000-8000-000000000002', 'general', 1, 'skipped') $$, 'Owner B guarda el suyo');
select is((select count(*)::int from boxik.onboarding_progress), 1, 'Owner B ve solo lo propio');

-- Multi-workspace: progreso independiente por contexto
select pg_temp.act_as('40000000-0000-4000-8000-000000000009');
select lives_ok($$ select boxik.save_onboarding_progress('30000000-0000-4000-8000-000000000001', 'general', 1, 'completed') $$, 'Multi completa en A (Owner)');
select lives_ok($$ select boxik.save_onboarding_progress('30000000-0000-4000-8000-000000000002', 'general', 1, 'in_progress', 'jobs-list', 1) $$, 'Multi inicia en B (Operador)');
select results_eq(
  $$ select workspace_id::text, status from boxik.onboarding_progress order by workspace_id $$,
  $$ values ('30000000-0000-4000-8000-000000000001'::text, 'completed'::text), ('30000000-0000-4000-8000-000000000002', 'in_progress') $$,
  'Cada workspace conserva su propio estado');

-- Membresía revocada y workspace suspendido
select pg_temp.act_as('40000000-0000-4000-8000-000000000006');
select throws_ok($$ select boxik.save_onboarding_progress('30000000-0000-4000-8000-000000000001', 'general', 1, 'in_progress') $$, '42501', null, 'Membresía revocada no guarda progreso');
select pg_temp.act_as('40000000-0000-4000-8000-000000000011');
select throws_ok($$ select boxik.save_onboarding_progress('30000000-0000-4000-8000-000000000003', 'general', 1, 'in_progress') $$, '42501', null, 'Workspace suspendido no guarda progreso');

reset role;
insert into boxik.onboarding_progress (user_id, workspace_id, tour_id, tour_version, status)
values ('40000000-0000-4000-8000-000000000006', '30000000-0000-4000-8000-000000000001', 'general', 1, 'completed');
set local role authenticated;
select pg_temp.act_as('40000000-0000-4000-8000-000000000006');
select is((select count(*)::int from boxik.onboarding_progress), 0, 'Membresía revocada no lee su progreso anterior');

-- Plataforma: exige SUPERADMIN con aal2
select pg_temp.act_as('40000000-0000-4000-8000-000000000000', 'aal1');
select throws_ok($$ select boxik.save_onboarding_progress(null, 'platform.console', 1, 'in_progress') $$, '42501', 'mfa_required', 'SUPERADMIN sin MFA no guarda progreso');
select pg_temp.act_as('40000000-0000-4000-8000-000000000000', 'aal2');
select lives_ok($$ select boxik.save_onboarding_progress(null, 'platform.console', 1, 'completed') $$, 'SUPERADMIN aal2 guarda su recorrido');
select is((select count(*)::int from boxik.onboarding_progress where workspace_id is null), 1, 'SUPERADMIN aal2 lo lee');
select throws_ok($$ select boxik.save_onboarding_progress(null, 'general', 1, 'in_progress') $$, '22023', 'onboarding_invalid_tour', 'Sin workspace solo hay recorridos de plataforma');
select pg_temp.act_as('40000000-0000-4000-8000-000000000000', 'aal1');
select is((select count(*)::int from boxik.onboarding_progress), 0, 'Sin aal2 no lo lee');

-- Puesta en marcha calculada con datos reales
select pg_temp.act_as('40000000-0000-4000-8000-000000000004');
select throws_ok($$ select boxik.get_workspace_setup_status('30000000-0000-4000-8000-000000000001') $$, '42501', null, 'Operador no consulta la puesta en marcha');
select pg_temp.act_as('40000000-0000-4000-8000-000000000001');
select throws_ok($$ select boxik.get_workspace_setup_status('30000000-0000-4000-8000-000000000002') $$, '42501', null, 'Owner A no consulta la puesta en marcha de B');
select is((boxik.get_workspace_setup_status('30000000-0000-4000-8000-000000000001') ->> 'boxes')::boolean, true, 'Reconoce boxes activos');
select is((boxik.get_workspace_setup_status('30000000-0000-4000-8000-000000000001') ->> 'business_profile')::boolean, false, 'Sin dirección ni teléfono, los datos no están completos');

reset role;
update boxik.workspaces set address = 'Av. Siempre Viva 742', contact_phone_e164 = '+5491144440000'
where id = '30000000-0000-4000-8000-000000000001';
update boxik.boxes set is_active = false where workspace_id = '30000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.act_as('40000000-0000-4000-8000-000000000001');
select is((boxik.get_workspace_setup_status('30000000-0000-4000-8000-000000000001') ->> 'business_profile')::boolean, true, 'Reconoce los datos del lavadero completos');
select is((boxik.get_workspace_setup_status('30000000-0000-4000-8000-000000000001') ->> 'boxes')::boolean, false, 'Sin boxes activos la tarea queda pendiente');

-- Consultar la puesta en marcha no crea registros
reset role;
select is(
  (select count(*)::int from boxik.audit_logs where created_at >= now() - interval '1 minute' and workspace_id = '30000000-0000-4000-8000-000000000001' and action not like 'workspace%'),
  0, 'El onboarding no genera operaciones de negocio');
select is((select count(*)::int from boxik.customers where workspace_id = '30000000-0000-4000-8000-000000000002'), 1, 'No se crean clientes de demostración');

-- workspace_id inmutable
select throws_ok($$ update boxik.onboarding_progress set workspace_id = '30000000-0000-4000-8000-000000000002' where user_id = '40000000-0000-4000-8000-000000000001' and tour_id = 'general' $$,
  '42501', 'workspace_id is immutable', 'workspace_id inmutable');

select * from finish();
rollback;
