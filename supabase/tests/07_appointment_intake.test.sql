begin;
select no_plan();

create or replace function pg_temp.act_as(p_sub text, p_aal text default 'aal1') returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', p_aal)::text, true);
end $$;
create temp table t (k text primary key, v jsonb);
grant all on t to authenticated;
create or replace function pg_temp.r(p text) returns jsonb language sql as $$ select v from pg_temp.t where k = p $$;
-- Martes hábil lejano a la hora local indicada (Argentina = UTC-3)
create or replace function pg_temp.at_hour(p_hour numeric, p_days int default 0) returns timestamptz language sql as $$
  select (date_trunc('week', now() at time zone 'America/Argentina/Buenos_Aires')
    + make_interval(days => 701 + p_days, secs => (p_hour * 3600)::int)) at time zone 'America/Argentina/Buenos_Aires' $$;
create or replace function pg_temp.intake(
  p_key text,
  p_start timestamptz,
  p_customer uuid default null,
  p_new_customer jsonb default null,
  p_vehicle uuid default null,
  p_new_vehicle jsonb default null,
  p_box uuid default '50000000-0000-4000-8000-000000000001',
  p_ws uuid default '30000000-0000-4000-8000-000000000001',
  p_service uuid default '52000000-0000-4000-8000-000000000001',
  p_walk_in boolean default false
) returns jsonb language sql as $$
  select boxik.create_appointment_with_intake(p_ws, p_key, p_customer, p_new_customer, p_vehicle, p_new_vehicle,
    p_box, p_start, array[p_service], p_walk_in, null, null) $$;
create or replace function pg_temp.counts() returns text language sql as $$
  select (select count(*) from boxik.customers where workspace_id = '30000000-0000-4000-8000-000000000001')::text
    || '/' || (select count(*) from boxik.vehicles where workspace_id = '30000000-0000-4000-8000-000000000001')::text $$;

-- Datos de esta prueba (workspace A = del-parque)
insert into boxik.customers (id, workspace_id, full_name, phone_raw, phone_e164) values
  ('53000000-0000-4000-8000-0000000000f1', '30000000-0000-4000-8000-000000000001', 'Iris Intake', '1155550001', '+5491155550001'),
  ('53000000-0000-4000-8000-0000000000f2', '30000000-0000-4000-8000-000000000001', 'Iris Homónima', '1155550001', '+5491155550001'),
  ('53000000-0000-4000-8000-0000000000f3', '30000000-0000-4000-8000-000000000001', 'Otro Titular', null, null);
insert into boxik.vehicles (id, workspace_id, customer_id, plate_raw, plate_format, brand, model) values
  ('54000000-0000-4000-8000-0000000000f1', '30000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-0000000000f1', 'IK 101 AA', 'mercosur_car', 'Toyota', 'Etios'),
  ('54000000-0000-4000-8000-0000000000f3', '30000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-0000000000f3', 'IK 303 CC', 'mercosur_car', 'VW', 'Gol');

-- Rol personalizado: reserva turnos pero no da altas
insert into boxik.roles (id, workspace_id, key, name) values
  ('6f000000-0000-4000-8000-0000000000f1', '30000000-0000-4000-8000-000000000001', 'agendador', 'Agendador');
insert into boxik.role_permissions (role_id, permission_code)
select '6f000000-0000-4000-8000-0000000000f1', p
from unnest(array['workspace.read', 'agenda.read', 'appointments.create', 'customers.read', 'vehicles.read']) p;
insert into boxik.workspace_members (workspace_id, user_id, role_id)
values ('30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000010', '6f000000-0000-4000-8000-0000000000f1');

-- ============ Estructura y privilegios ============
select has_table('boxik', 'appointment_intake_requests', 'Existe el registro de idempotencia');
select is((select relforcerowsecurity from pg_class where oid = 'boxik.appointment_intake_requests'::regclass), true, 'RLS forzado');
select is(has_table_privilege('authenticated', 'boxik.appointment_intake_requests', 'SELECT'), false, 'Sin lectura directa');
select is(has_table_privilege('authenticated', 'boxik.appointment_intake_requests', 'INSERT'), false, 'Sin escritura directa');
select is(has_function_privilege('anon', 'boxik.create_appointment_with_intake(uuid, text, uuid, jsonb, uuid, jsonb, uuid, timestamptz, uuid[], boolean, text, text)', 'EXECUTE'), false, 'anon no reserva');
select is(has_function_privilege('anon', 'boxik.search_intake(uuid, text, integer)', 'EXECUTE'), false, 'anon no busca');
select is((select prosecdef from pg_proc where oid = 'boxik.search_intake(uuid, text, integer)'::regprocedure), false, 'La búsqueda corre con los permisos del usuario (RLS)');

set local role authenticated;
select pg_temp.act_as('40000000-0000-4000-8000-000000000003'); -- Recepción A

-- ============ Búsqueda ============
select is((select jsonb_array_length(boxik.search_intake('30000000-0000-4000-8000-000000000001', 'ik101aa'))), 1, 'Patente sin formato: una coincidencia');
select is((select boxik.search_intake('30000000-0000-4000-8000-000000000001', 'IK-101 AA') -> 0 ->> 'match'), 'plate_exact', 'Patente exacta marcada');
select is((select boxik.search_intake('30000000-0000-4000-8000-000000000001', 'IK 101 AA') -> 0 -> 'vehicles' -> 0 ->> 'plate_exact'), 'true', 'El vehículo exacto viene marcado');
select is((select jsonb_array_length(boxik.search_intake('30000000-0000-4000-8000-000000000001', '11 5555-0001'))), 2, 'Teléfono compartido: muestra ambos clientes sin elegir');
select is((select boxik.search_intake('30000000-0000-4000-8000-000000000001', 'iris') -> 0 ->> 'match'), 'name', 'Búsqueda por nombre');
select is((select jsonb_array_length(boxik.search_intake('30000000-0000-4000-8000-000000000001', '%'))), 0, 'Comodines solos no listan la cartera');
select is((select jsonb_array_length(boxik.search_intake('30000000-0000-4000-8000-000000000001', 'IK', 50))), 0, 'Términos de menos de 3 caracteres útiles no buscan por patente');

-- ============ Escenario A: cliente y vehículo existentes ============
insert into t values ('base', to_jsonb(pg_temp.counts()));
select lives_ok($$ insert into t values ('a', pg_temp.intake('clave-escenario-a', pg_temp.at_hour(9), '53000000-0000-4000-8000-0000000000f1', null, '54000000-0000-4000-8000-0000000000f1')) $$, 'A: turno con cliente y vehículo existentes');
select is((pg_temp.r('a') ->> 'created_customer')::boolean or (pg_temp.r('a') ->> 'created_vehicle')::boolean, false, 'A: no crea registros');
select is(pg_temp.counts(), pg_temp.r('base') #>> '{}', 'A: mismos clientes y vehículos');

-- Repetir la misma clave (doble clic o reintento) devuelve lo mismo y no reserva dos veces
select is((pg_temp.intake('clave-escenario-a', pg_temp.at_hour(9), '53000000-0000-4000-8000-0000000000f1', null, '54000000-0000-4000-8000-0000000000f1') ->> 'appointment_id'),
  pg_temp.r('a') ->> 'appointment_id', 'Idempotencia: misma clave, mismo turno');
select is((pg_temp.intake('clave-escenario-a', pg_temp.at_hour(9), '53000000-0000-4000-8000-0000000000f1', null, '54000000-0000-4000-8000-0000000000f1') ->> 'replayed'), 'true', 'Idempotencia: marca la repetición');

-- ============ Escenario B: cliente existente con vehículo nuevo ============
select lives_ok($$ insert into t values ('b', pg_temp.intake('clave-escenario-b', pg_temp.at_hour(10), '53000000-0000-4000-8000-0000000000f1', null, null,
  '{"plate_raw":"ik 202 bb","plate_format":"mercosur_car","vehicle_type":"suv","brand":"Jeep","model":"Renegade","color":"Rojo"}')) $$, 'B: turno con vehículo nuevo');
select results_eq(
  format($$ select customer_id::text, plate_normalized, vehicle_type, color from boxik.vehicles where id = %L $$, pg_temp.r('b') ->> 'vehicle_id'),
  $$ values ('53000000-0000-4000-8000-0000000000f1', 'IK202BB', 'suv', 'Rojo') $$,
  'B: el vehículo queda asociado al cliente elegido, con patente normalizada');
select is((select count(*)::int from boxik.customers where full_name like 'Iris Intake%'), 1, 'B: no duplica el cliente');

-- ============ Escenario C: cliente y vehículo nuevos ============
select lives_ok($$ insert into t values ('c', pg_temp.intake('clave-escenario-c', pg_temp.at_hour(11), null,
  '{"full_name":"  Nora Nueva ","phone_raw":"11 5555 0099","phone_e164":"+5491155550099"}', null,
  '{"plate_raw":"AB123CD","plate_format":"mercosur_car","brand":"Renault","model":"Kwid"}')) $$, 'C: cliente, vehículo y turno juntos');
select results_eq(
  format($$ select c.full_name, c.phone_e164, c.created_by::text, v.customer_id = c.id from boxik.customers c join boxik.vehicles v on v.id = %L where c.id = %L $$,
    pg_temp.r('c') ->> 'vehicle_id', pg_temp.r('c') ->> 'customer_id'),
  $$ values ('Nora Nueva', '+5491155550099', '40000000-0000-4000-8000-000000000003', true) $$,
  'C: datos normalizados y relación correcta');
select results_eq(
  format($$ select customer_id::text, vehicle_id::text from boxik.appointments where id = %L $$, pg_temp.r('c') ->> 'appointment_id'),
  format($$ values (%L, %L) $$, pg_temp.r('c') ->> 'customer_id', pg_temp.r('c') ->> 'vehicle_id'),
  'C: el turno usa los registros recién creados');
reset role;
select is((select count(*)::int from boxik.audit_logs where action in ('customer.created', 'vehicle.created') and entity_id in (pg_temp.r('c') ->> 'customer_id', pg_temp.r('c') ->> 'vehicle_id')), 2, 'C: las altas quedan auditadas');
select is((select count(*)::int from boxik.audit_logs where action = 'customer.created' and after::text like '%Nora%'), 0, 'C: la auditoría no guarda datos personales');
set local role authenticated;
select pg_temp.act_as('40000000-0000-4000-8000-000000000003');

-- ============ Sin patente y patente extranjera ============
select lives_ok($$ select pg_temp.intake('clave-sin-patente-1', pg_temp.at_hour(12), '53000000-0000-4000-8000-0000000000f3', null, null,
  '{"plate_format":"unplated","plate_raw":"ignorada","brand":"Zanella","model":"Trailer","vehicle_type":"other"}') $$, 'Vehículo sin patente');
select lives_ok($$ select pg_temp.intake('clave-sin-patente-2', pg_temp.at_hour(13), '53000000-0000-4000-8000-0000000000f3', null, null,
  '{"plate_format":"unplated","brand":"Zanella","model":"Trailer"}') $$, 'Dos vehículos sin patente no chocan entre sí');
select is((select count(*)::int from boxik.vehicles where customer_id = '53000000-0000-4000-8000-0000000000f3' and plate_format = 'unplated' and plate_normalized is null), 2, 'Sin patente se guarda sin patente');
select lives_ok($$ select pg_temp.intake('clave-extranjera', pg_temp.at_hour(14), '53000000-0000-4000-8000-0000000000f3', null, null,
  '{"plate_format":"other_foreign","plate_raw":"BRA2E19","brand":"Fiat","model":"Strada"}') $$, 'Patente extranjera');

-- ============ Validaciones ============
insert into t values ('base2', to_jsonb(pg_temp.counts()));
select throws_ok($$ select pg_temp.intake('clave-patente-mala', pg_temp.at_hour(15), null, '{"full_name":"Pedro Patente"}', null,
  '{"plate_raw":"123","plate_format":"mercosur_car","brand":"Fiat","model":"Uno"}') $$, '22023', 'vehicle_plate_invalid', 'Patente inválida');
select throws_ok($$ select pg_temp.intake('clave-nombre-malo', pg_temp.at_hour(15), null, '{"full_name":" X "}', null,
  '{"plate_raw":"AC111AA","brand":"Fiat","model":"Uno"}') $$, '22023', 'customer_name_invalid', 'Nombre inválido');
select throws_ok($$ select pg_temp.intake('clave-tel-malo', pg_temp.at_hour(15), null, '{"full_name":"Tel Malo","phone_raw":"abc"}', null,
  '{"plate_raw":"AC111AB","brand":"Fiat","model":"Uno"}') $$, '22023', 'customer_phone_invalid', 'Teléfono sin normalizar');
select throws_ok($$ select pg_temp.intake('clave-sin-marca', pg_temp.at_hour(15), '53000000-0000-4000-8000-0000000000f3', null, null,
  '{"plate_raw":"AC111AC","brand":" ","model":"Uno"}') $$, '22023', 'vehicle_brand_model_required', 'Marca obligatoria');
select throws_ok($$ select pg_temp.intake('clave-ambos', pg_temp.at_hour(15), '53000000-0000-4000-8000-0000000000f3', '{"full_name":"Doble"}', '54000000-0000-4000-8000-0000000000f3') $$,
  '22023', 'intake_customer_required', 'Cliente existente o nuevo, no ambos');
select throws_ok($$ select pg_temp.intake('clave-sin-vehiculo', pg_temp.at_hour(15), '53000000-0000-4000-8000-0000000000f3') $$, '22023', 'intake_vehicle_required', 'Falta el vehículo');
select throws_ok($$ select pg_temp.intake('corta', pg_temp.at_hour(15), '53000000-0000-4000-8000-0000000000f1', null, '54000000-0000-4000-8000-0000000000f1') $$, '22023', 'idempotency_key_required', 'Clave de idempotencia obligatoria');
select is(pg_temp.counts(), pg_temp.r('base2') #>> '{}', 'Validaciones: nada queda creado');

-- ============ Escenario E y duplicados: patente ya registrada ============
select throws_ok($$ select pg_temp.intake('clave-duplicada', pg_temp.at_hour(15), null, '{"full_name":"Quiere Duplicar"}', null,
  '{"plate_raw":"IK-303-CC","brand":"VW","model":"Gol"}') $$, 'P0001', 'vehicle_plate_already_registered', 'Patente activa: no se duplica');
select is(pg_temp.counts(), pg_temp.r('base2') #>> '{}', 'Patente duplicada: tampoco queda el cliente nuevo');
select throws_ok($$ select pg_temp.intake('clave-otro-titular', pg_temp.at_hour(15), '53000000-0000-4000-8000-0000000000f1', null, '54000000-0000-4000-8000-0000000000f3') $$,
  'P0001', 'vehicle_belongs_to_another_customer', 'Vehículo de otro titular: no se reserva');
select throws_ok($$ select pg_temp.intake('clave-cliente-nuevo-vehiculo-viejo', pg_temp.at_hour(15), null, '{"full_name":"Nuevo Dueño"}', '54000000-0000-4000-8000-0000000000f3') $$,
  'P0001', 'vehicle_belongs_to_another_customer', 'Un cliente nuevo no se queda con un vehículo registrado');
select is((select customer_id::text from boxik.vehicles where id = '54000000-0000-4000-8000-0000000000f3'), '53000000-0000-4000-8000-0000000000f3', 'La titularidad no cambia');

-- ============ Rollback si falla la reserva ============
select throws_ok($$ select pg_temp.intake('clave-superpuesta', pg_temp.at_hour(9), null, '{"full_name":"Superpuesto Total"}', null,
  '{"plate_raw":"AD222DD","brand":"Peugeot","model":"208"}') $$, '23P01', null, 'Box ocupado: la reserva falla');
select is(pg_temp.counts(), pg_temp.r('base2') #>> '{}', 'Rollback: sin cliente ni vehículo parciales');
select throws_ok($$ select pg_temp.intake('clave-fuera-horario', pg_temp.at_hour(22), null, '{"full_name":"Fuera Horario"}', null,
  '{"plate_raw":"AD222DE","brand":"Peugeot","model":"208"}') $$, '42501', 'off_hours_permission_required', 'Fuera de horario sin permiso: falla');
select throws_ok($$ select pg_temp.intake('clave-servicio-ajeno', pg_temp.at_hour(16), null, '{"full_name":"Servicio Ajeno"}', null,
  '{"plate_raw":"AD222DF","brand":"Peugeot","model":"208"}', '50000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '52000000-0000-4000-8000-000000000011') $$,
  'P0002', 'service_not_found_or_inactive', 'Servicio de otro workspace: falla');
select is(pg_temp.counts(), pg_temp.r('base2') #>> '{}', 'Rollback: ninguna falla deja registros');
select is((select count(*)::int from boxik.customers where full_name in ('Superpuesto Total', 'Fuera Horario', 'Servicio Ajeno')), 0, 'Rollback: los nombres no aparecen');

-- ============ Aislamiento entre empresas ============
select throws_ok($$ select pg_temp.intake('clave-cliente-ajeno', pg_temp.at_hour(16), '53000000-0000-4000-8000-000000000011', null, null,
  '{"plate_raw":"AE333EE","brand":"Fiat","model":"Uno"}') $$, 'P0002', 'customer_not_found_or_archived', 'Cliente de otro workspace: rechazado');
select throws_ok($$ select pg_temp.intake('clave-box-ajeno', pg_temp.at_hour(16), '53000000-0000-4000-8000-0000000000f1', null, '54000000-0000-4000-8000-0000000000f1',
  null, '50000000-0000-4000-8000-000000000003') $$, 'P0002', 'box_not_found_or_inactive', 'Box de otro workspace: rechazado');
select throws_ok($$ select pg_temp.intake('clave-ws-ajeno', pg_temp.at_hour(16), null, '{"full_name":"Intruso"}', null,
  '{"plate_raw":"AE333EF","brand":"Fiat","model":"Uno"}', null, '30000000-0000-4000-8000-000000000002') $$, '42501', null, 'Recepción A no opera en el workspace B');
select is((select jsonb_array_length(boxik.search_intake('30000000-0000-4000-8000-000000000002', 'a'))), 0, 'Búsqueda en otro workspace: vacía');

select pg_temp.act_as('40000000-0000-4000-8000-000000000007'); -- Owner B
select is((select jsonb_array_length(boxik.search_intake('30000000-0000-4000-8000-000000000001', 'iris'))), 0, 'Owner B no encuentra clientes de A');
select is((select jsonb_array_length(boxik.search_intake('30000000-0000-4000-8000-000000000001', 'IK101AA'))), 0, 'Owner B no encuentra patentes de A');
select throws_ok($$ select pg_temp.intake('clave-escenario-a', pg_temp.at_hour(9), '53000000-0000-4000-8000-0000000000f1', null, '54000000-0000-4000-8000-0000000000f1') $$,
  '42501', null, 'Owner B no reutiliza claves ni ve turnos de A');

-- ============ Permisos ============
select pg_temp.act_as('40000000-0000-4000-8000-000000000004'); -- Operador A
select is((select jsonb_array_length(boxik.search_intake('30000000-0000-4000-8000-000000000001', 'iris'))), 0, 'D-08: el Operador no ve clientes');
select throws_ok($$ select pg_temp.intake('clave-operador', pg_temp.at_hour(16), '53000000-0000-4000-8000-0000000000f1', null, '54000000-0000-4000-8000-0000000000f1') $$,
  '42501', 'permission_denied: appointments.create', 'El Operador no reserva');

select pg_temp.act_as('40000000-0000-4000-8000-000000000005'); -- Finanzas A
select throws_ok($$ select pg_temp.intake('clave-finanzas', pg_temp.at_hour(16), null, '{"full_name":"Finanzas Crea"}', null,
  '{"plate_raw":"AF444FF","brand":"Fiat","model":"Uno"}') $$, '42501', 'permission_denied: appointments.create', 'Finanzas no reserva');

select pg_temp.act_as('40000000-0000-4000-8000-000000000010'); -- Rol personalizado sin altas
select is((select jsonb_array_length(boxik.search_intake('30000000-0000-4000-8000-000000000001', 'iris'))), 2, 'Rol personalizado: busca con su permiso de lectura');
select lives_ok($$ select pg_temp.intake('clave-agendador-ok', pg_temp.at_hour(16), '53000000-0000-4000-8000-0000000000f1', null, '54000000-0000-4000-8000-0000000000f1') $$,
  'Rol personalizado: reserva con registros existentes');
select throws_ok($$ select pg_temp.intake('clave-agendador-cliente', pg_temp.at_hour(17), null, '{"full_name":"No Autorizado"}', null,
  '{"plate_raw":"AG555GG","brand":"Fiat","model":"Uno"}') $$, '42501', 'permission_denied: customers.write', 'Reservar no habilita a crear clientes');
select throws_ok($$ select pg_temp.intake('clave-agendador-vehiculo', pg_temp.at_hour(17), '53000000-0000-4000-8000-0000000000f1', null, null,
  '{"plate_raw":"AG555GH","brand":"Fiat","model":"Uno"}') $$, '42501', 'permission_denied: vehicles.write', 'Reservar no habilita a crear vehículos');
select is(pg_temp.counts(), pg_temp.r('base2') #>> '{}', 'Permisos insuficientes: nada creado');

-- La clave es de quien la usó: otro usuario del mismo workspace no recibe ese resultado
select throws_ok($$ select pg_temp.intake('clave-escenario-a', pg_temp.at_hour(9), '53000000-0000-4000-8000-0000000000f1', null, '54000000-0000-4000-8000-0000000000f1') $$,
  'P0001', 'idempotency_key_conflict', 'Clave ajena: conflicto, sin revelar el turno');

-- ============ Recepción directa con alta ============
select pg_temp.act_as('40000000-0000-4000-8000-000000000003');
select lives_ok($$ insert into t values ('walk', pg_temp.intake('clave-recepcion', pg_temp.at_hour(11, 1), null, '{"full_name":"Llega Sin Turno"}', null,
  '{"plate_raw":"AH666HH","brand":"Chevrolet","model":"Onix"}', null, '30000000-0000-4000-8000-000000000001', '52000000-0000-4000-8000-000000000001', true)) $$,
  'Recepción directa con cliente y vehículo nuevos');
select is((select status from boxik.appointments where id = (pg_temp.r('walk') ->> 'appointment_id')::uuid), 'received', 'Entra como Recibido');

select * from finish();
rollback;
