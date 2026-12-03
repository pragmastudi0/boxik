begin;
select no_plan();

create or replace function pg_temp.act_as(p_sub text, p_aal text default 'aal1') returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', p_aal)::text, true);
end $$;
create temp table t (k text primary key, id uuid);
grant all on t to authenticated;
create or replace function pg_temp.id(p text) returns uuid language sql as $$ select id from pg_temp.t where k = p $$;
create or replace function pg_temp.pm(p text) returns uuid language sql as $$
  select id from public.payment_methods where workspace_id = '30000000-0000-4000-8000-000000000001' and code = p $$;
-- Martes hábil lejano a la hora local indicada (Argentina = UTC-3)
create or replace function pg_temp.at_hour(p_hour numeric, p_days int default 0) returns timestamptz language sql as $$
  select (date_trunc('week', now() at time zone 'America/Argentina/Buenos_Aires')
    + make_interval(days => 701 + p_days, secs => (p_hour * 3600)::int)) at time zone 'America/Argentina/Buenos_Aires' $$;
create or replace function pg_temp.book(p_start timestamptz, p_box uuid default null, p_reason text default null,
  p_customer uuid default '53000000-0000-4000-8000-0000000000e1', p_vehicle uuid default '54000000-0000-4000-8000-0000000000e1')
returns uuid language sql as $$
  select public.create_appointment('30000000-0000-4000-8000-000000000001', p_customer, p_vehicle, p_box, p_start,
    array['52000000-0000-4000-8000-000000000001'::uuid], null, false, 'Nota con nombre Eva Prueba', p_reason) $$;

insert into public.customers (id, workspace_id, full_name, phone_raw, phone_e164, email, notes) values
  ('53000000-0000-4000-8000-0000000000e1', '30000000-0000-4000-8000-000000000001', 'Eva Prueba', '1144440001', '+5491144440001', 'eva@test.local', 'Vive en Calle 1'),
  ('53000000-0000-4000-8000-0000000000e2', '30000000-0000-4000-8000-000000000001', 'Tercero Titular', '1144440002', '+5491144440002', null, 'Nota del tercero');
insert into public.vehicles (id, workspace_id, customer_id, plate_raw, plate_format, brand, model, notes) values
  ('54000000-0000-4000-8000-0000000000e1', '30000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-0000000000e1', 'AZ 901 ZZ', 'mercosur_car', 'Fiat', 'Cronos', 'Auto de Eva'),
  ('54000000-0000-4000-8000-0000000000e2', '30000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-0000000000e1', 'AZ 902 ZZ', 'mercosur_car', 'Ford', 'Ka', 'Auto vendido');
insert into public.boxes (id, workspace_id, location_id, name, is_active)
select '50000000-0000-4000-8000-0000000000e1', workspace_id, location_id, 'Box apagado D11', false
from public.boxes where id = '50000000-0000-4000-8000-000000000001';

-- ============ D-11 ============
set local role authenticated;
select pg_temp.act_as('40000000-0000-4000-8000-000000000003');
select lives_ok($$ insert into t values ('in', pg_temp.book(pg_temp.at_hour(10))) $$, 'D-11: Recepción reserva dentro del horario');
select is((select is_off_hours from public.appointments where id = pg_temp.id('in')), false, 'D-11: un turno normal no queda marcado');
select throws_ok($$ select pg_temp.book(pg_temp.at_hour(22), null, 'Urgencia') $$, '42501', 'off_hours_permission_required', 'D-11: Recepción no autoriza fuera de horario, aunque dé motivo');
select throws_ok($$ select pg_temp.book(pg_temp.at_hour(19.25), null, 'Urgencia') $$, '42501', 'off_hours_permission_required', 'D-11: cuenta la hora de fin, no solo la de inicio');
select throws_ok(format($$ select public.reschedule_appointment(%L, 1, pg_temp.at_hour(22), null, 'x motivo') $$, pg_temp.id('in')), '42501', 'off_hours_permission_required', 'D-11: tampoco al reprogramar');

select pg_temp.act_as('40000000-0000-4000-8000-000000000002');
select throws_ok($$ select pg_temp.book(pg_temp.at_hour(22)) $$, '22023', 'off_hours_reason_required', 'D-11: Admin necesita motivo');
select lives_ok($$ insert into t values ('off', pg_temp.book(pg_temp.at_hour(22), '50000000-0000-4000-8000-000000000001', 'Pedido de Eva Prueba')) $$, 'D-11: Admin autoriza con motivo');
select is((select is_off_hours and off_hours_authorized_by = '40000000-0000-4000-8000-000000000002' from public.appointments where id = pg_temp.id('off')), true, 'D-11: queda marcado con su responsable');
select is((select count(*)::int from public.audit_logs where action = 'appointment.off_hours_authorized' and entity_id = pg_temp.id('off')::text), 1, 'D-11: queda en auditoría');
select throws_ok($$ select pg_temp.book(pg_temp.at_hour(22.25), '50000000-0000-4000-8000-000000000001', 'Otra urgencia') $$, '23P01', null, 'D-11: la excepción no permite superponer en el box');
select throws_ok($$ select pg_temp.book(pg_temp.at_hour(22, 1), '50000000-0000-4000-8000-0000000000e1', 'Otra urgencia') $$, 'P0002', 'box_not_found_or_inactive', 'D-11: ni usar un box desactivado');
select throws_ok($$ select pg_temp.book(pg_temp.at_hour(22, 1), '50000000-0000-4000-8000-000000000011', 'Otra urgencia') $$, 'P0002', 'box_not_found_or_inactive', 'D-11: ni un box de otro workspace');
select throws_ok($$ select public.reschedule_appointment('56000000-0000-4000-8000-000000000011', 1, pg_temp.at_hour(22), null, 'Motivo') $$, '42501', null, 'D-11: ni tocar turnos de otro workspace');
select is(public.reschedule_appointment(pg_temp.id('off'), 1, pg_temp.at_hour(11), null), 2, 'D-11: volver al horario no pide motivo');
select is((select is_off_hours from public.appointments where id = pg_temp.id('off')), false, 'D-11: y quita la marca');
select is(public.reschedule_appointment(pg_temp.id('off'), 2, pg_temp.at_hour(22), null, 'Vuelve a la noche'), 3, 'D-11: reprogramar fuera de horario con motivo');
reset role;
select is((select string_agg(r.key, ',' order by r.key) from public.role_permissions rp join public.roles r on r.id = rp.role_id where rp.permission_code = 'appointments.schedule_exception' and r.is_system), 'admin,owner', 'D-11: permiso inicial solo en Owner y Admin');
select is((select tgenabled::text from pg_trigger where tgrelid = 'public.role_permissions'::regclass and not tgisinternal limit 1), 'O', 'D-11: la protección de roles de sistema sigue activa');

-- ============ D-12 ============
set local role authenticated;
select pg_temp.act_as('40000000-0000-4000-8000-000000000001');
select throws_ok($$ select public.register_payment('30000000-0000-4000-8000-000000000001', pg_temp.pm('qr'), 2200001, 'd12-1', pg_temp.id('in')) $$, 'P0001', 'payment_exceeds_balance', 'D-12: un cobro no supera el total');
select lives_ok($$ insert into t values ('p1', public.register_payment('30000000-0000-4000-8000-000000000001', pg_temp.pm('qr'), 1200000, 'd12-2', pg_temp.id('in'))) $$, 'D-12: cobro parcial');
select throws_ok($$ select public.register_payment('30000000-0000-4000-8000-000000000001', pg_temp.pm('cash'), 1000001, 'd12-3', pg_temp.id('in')) $$, 'P0001', 'payment_exceeds_balance', 'D-12: el segundo medio respeta el saldo');
select lives_ok($$ insert into t values ('p2', public.register_payment('30000000-0000-4000-8000-000000000001', pg_temp.pm('cash'), 1000000, 'd12-4', pg_temp.id('in'))) $$, 'D-12: completa con otro medio');
select is(public.register_payment('30000000-0000-4000-8000-000000000001', pg_temp.pm('cash'), 1000000, 'd12-4', pg_temp.id('in')), pg_temp.id('p2'), 'D-12: el reintento con la misma clave devuelve el mismo cobro con saldo cero');
select lives_ok($$ insert into t values ('r1', public.register_refund('30000000-0000-4000-8000-000000000001', pg_temp.pm('qr'), 200000, 'd12-5', null, null, pg_temp.id('p1'))) $$, 'D-12: devolución parcial');
select lives_ok($$ insert into t values ('p3', public.register_payment('30000000-0000-4000-8000-000000000001', pg_temp.pm('qr'), 200000, 'd12-6', pg_temp.id('in'))) $$, 'D-12: lo devuelto reabre el saldo');
select throws_ok($$ select public.void_payment(pg_temp.id('r1'), 'Devolución mal cargada') $$, 'P0001', 'payment_exceeds_balance', 'D-12: anular una devolución no puede dejar el turno sobrepagado');
select lives_ok($$ select public.void_payment(pg_temp.id('p3'), 'Cobro mal cargado') $$, 'D-13: con la caja abierta se anula con motivo');
select is((select balance_due_minor from public.appointment_balances where appointment_id = pg_temp.id('in')), 200000::bigint, 'D-12: la anulación reabre el saldo');
select lives_ok($$ select public.update_appointment_details(pg_temp.id('in'), (select version from public.appointments where id = pg_temp.id('in')), 'x', array['52000000-0000-4000-8000-000000000002'::uuid], null) $$, 'D-12: se agrega un servicio');
insert into t values ('p4', public.register_payment('30000000-0000-4000-8000-000000000001', pg_temp.pm('qr'), 4000000, 'd12-7', pg_temp.id('in')));
select throws_ok(format($$ select public.update_appointment_details(%L, %s, 'x', null, array[%L::uuid]) $$, pg_temp.id('in'),
  (select version from public.appointments where id = pg_temp.id('in')),
  (select id from public.appointment_services where appointment_id = pg_temp.id('in') and service_id = '52000000-0000-4000-8000-000000000002')),
  'P0001', 'total_below_paid', 'D-12: quitar servicios no deja el turno sobrepagado');
select lives_ok($$ select public.void_payment(pg_temp.id('p4'), 'Fin del caso') $$, 'D-12: se anula el cobro del caso');
select throws_ok($$ select public.update_appointment_details(pg_temp.id('in'), 99, 'x') $$, '40001', null, 'D-12: la edición sigue protegida por versión');

-- ============ D-13 ============
insert into t values
  ('e1', public.register_expense('30000000-0000-4000-8000-000000000001', (select id from public.expense_categories where workspace_id = '30000000-0000-4000-8000-000000000001' limit 1), pg_temp.pm('cash'), 50000, 'Cera', 'd13-e1')),
  ('m1', public.register_cash_movement('30000000-0000-4000-8000-000000000001', (select id from public.cash_sessions where workspace_id = '30000000-0000-4000-8000-000000000001' and status = 'open'), 'withdrawal', 30000, 'Retiro', 'd13-m1')),
  ('s1', (select id from public.cash_sessions where workspace_id = '30000000-0000-4000-8000-000000000001' and status = 'open'));
select throws_ok($$ select public.register_correction('payment', pg_temp.id('p2'), 1000, 'Error de carga', 'd13-x') $$, 'P0001', 'correction_requires_closed_session', 'D-13: con la caja abierta corresponde anular, no corregir');
select lives_ok($$ select public.close_cash_session(pg_temp.id('s1'), 5000000) $$, 'D-13: se cierra la caja');
create temp table snap as select to_jsonb(cs) j, (select jsonb_agg(to_jsonb(p) order by p.id) from public.payments p where p.cash_session_id = cs.id) pj from public.cash_sessions cs where cs.id = pg_temp.id('s1');

select throws_ok($$ select public.void_payment(pg_temp.id('p2'), 'Error de carga') $$, 'P0001', 'cash_session_closed_use_correction', 'D-13: no se anula un cobro de caja cerrada');
select throws_ok($$ select public.void_expense(pg_temp.id('e1'), 'Error de carga') $$, 'P0001', 'cash_session_closed_use_correction', 'D-13: ni un egreso');
select throws_ok($$ select public.void_cash_movement(pg_temp.id('m1'), 'Error de carga') $$, 'P0001', 'cash_session_closed_use_correction', 'D-13: ni un movimiento interno');
select throws_ok($$ select public.register_refund('30000000-0000-4000-8000-000000000001', pg_temp.pm('cash'), 100000, 'd13-r0', null, 'Cliente disconforme', pg_temp.id('p2')) $$, 'P0001', 'no_open_cash_session', 'D-13: devolver efectivo exige caja abierta');
select throws_ok($$ select public.register_refund('30000000-0000-4000-8000-000000000001', pg_temp.pm('qr'), 100000, 'd13-r1', null, null, pg_temp.id('p1')) $$, '22023', 'refund_reason_required', 'D-13: la devolución posterior al cierre exige motivo');
select throws_ok($$ select public.register_refund('30000000-0000-4000-8000-000000000001', pg_temp.pm('qr'), 100000, 'd13-r2', pg_temp.id('in'), 'Motivo') $$, '22023', 'refund_target_required', 'D-13: y el cobro original');
select throws_ok($$ select public.register_correction('payment', pg_temp.id('p2'), 1000, ' ', 'd13-c0') $$, '22023', 'correction_reason_required', 'D-13: la corrección exige motivo');

insert into t values ('s2', public.open_cash_session('30000000-0000-4000-8000-000000000001', (select cash_register_id from public.cash_sessions where id = pg_temp.id('s1')), 100000));
insert into t values ('c1', public.register_correction('payment', pg_temp.id('p2'), 300000, 'Se cargó de más', 'd13-c1'));
select is(public.register_correction('payment', pg_temp.id('p2'), 300000, 'Se cargó de más', 'd13-c1'), pg_temp.id('c1'), 'D-13: la misma clave no duplica la corrección');
select is((select is_correction and cash_session_id is null and refund_of_payment_id = pg_temp.id('p2') and recorded_by = '40000000-0000-4000-8000-000000000001' from public.payments where id = pg_temp.id('c1')), true, 'D-13: vinculada, con responsable y sin mover efectivo');
select lives_ok($$ insert into t values ('r2', public.register_refund('30000000-0000-4000-8000-000000000001', pg_temp.pm('cash'), 400000, 'd13-r3', null, 'Cliente disconforme', pg_temp.id('p2'))) $$, 'D-13: devolución parcial en efectivo con caja abierta');
select is((select cash_session_id from public.payments where id = pg_temp.id('r2')), pg_temp.id('s2'), 'D-13: se refleja en la sesión actual');
select throws_ok($$ select public.register_correction('payment', pg_temp.id('p2'), 300001, 'Otra vez', 'd13-c2') $$, 'P0001', 'correction_exceeds_available', 'D-13: devoluciones y correcciones comparten el máximo reversible');
select lives_ok($$ select public.register_refund('30000000-0000-4000-8000-000000000001', pg_temp.pm('cash'), 300000, 'd13-r4', null, 'Devolución total', pg_temp.id('p2')) $$, 'D-13: devolución del resto');
select throws_ok($$ select public.register_refund('30000000-0000-4000-8000-000000000001', pg_temp.pm('cash'), 1, 'd13-r5', null, 'De más', pg_temp.id('p2')) $$, 'P0001', 'refund_exceeds_original_payment', 'D-13: no se devuelve dos veces');
select lives_ok($$ select public.register_correction('expense', pg_temp.id('e1'), 50000, 'Egreso inexistente', 'd13-c3') $$, 'D-13: corrección de egreso');
select throws_ok($$ select public.register_correction('expense', pg_temp.id('e1'), 1, 'Otra vez', 'd13-c4') $$, 'P0001', 'correction_exceeds_available', 'D-13: un egreso no se corrige dos veces');
select lives_ok($$ select public.register_correction('cash_movement', pg_temp.id('m1'), 30000, 'Retiro inexistente', 'd13-c5') $$, 'D-13: corrección de movimiento interno');
select is((select to_jsonb(cs) from public.cash_sessions cs where cs.id = pg_temp.id('s1')), (select j from snap), 'D-13: el arqueo cerrado no cambió');
select is((select jsonb_agg(to_jsonb(p) order by p.id) from public.payments p where p.cash_session_id = pg_temp.id('s1')), (select pj from snap), 'D-13: los cobros de esa caja tampoco');
select is((public.close_cash_session(pg_temp.id('s2'), 0) ->> 'expected_cash_minor')::bigint, -600000::bigint, 'D-13: la caja actual solo ve devoluciones reales (100000 - 700000), no correcciones');
select is((select balance_due_minor - 200000 from public.appointment_balances where appointment_id = pg_temp.id('in')),
  (select sum(line_total_minor) - 2200000 + 1000000 from public.appointment_services where appointment_id = pg_temp.id('in'))::bigint, 'D-13: el saldo del turno se reabre');
select is((public.finance_report('30000000-0000-4000-8000-000000000001', 'day', (now() at time zone 'America/Argentina/Buenos_Aires')::date) ->> 'corrections_minor')::bigint, 300000::bigint, 'D-13: el reporte separa correcciones de devoluciones');
select is(
  (select (r ->> 'net_revenue_minor')::bigint - (r ->> 'gross_revenue_minor')::bigint + (r ->> 'refunds_minor')::bigint + (r ->> 'corrections_minor')::bigint
   from public.finance_report('30000000-0000-4000-8000-000000000001', 'day', (now() at time zone 'America/Argentina/Buenos_Aires')::date) r), 0::bigint, 'D-13: neto = bruto - devoluciones - correcciones');
select is(
  (select (r ->> 'expenses_minor')::bigint from public.finance_report('30000000-0000-4000-8000-000000000001', 'day', (now() at time zone 'America/Argentina/Buenos_Aires')::date) r),
  (select (d -> 'finance' ->> 'expenses_minor')::bigint from public.dashboard_summary('30000000-0000-4000-8000-000000000001', 'day', (now() at time zone 'America/Argentina/Buenos_Aires')::date) d), 'D-13: caja y panel informan los mismos egresos');
select pg_temp.act_as('40000000-0000-4000-8000-000000000003');
select throws_ok($$ select public.register_correction('payment', pg_temp.id('p1'), 1, 'Motivo', 'd13-c6') $$, '42501', null, 'D-13: Recepción no corrige');
select pg_temp.act_as('40000000-0000-4000-8000-000000000007');
select throws_ok($$ select public.register_correction('payment', pg_temp.id('p1'), 1, 'Motivo', 'd13-c7') $$, '42501', null, 'D-13: otro workspace no corrige');
reset role;
select throws_ok($$ update public.cash_sessions set status = 'open' where id = pg_temp.id('s1') $$, '42501', null, 'D-13: una caja cerrada no se reabre');
select throws_ok($$ insert into public.payments (workspace_id, cash_session_id, payment_method_id, kind, amount_minor, status, idempotency_key, recorded_by)
  values ('30000000-0000-4000-8000-000000000001', pg_temp.id('s1'), pg_temp.pm('cash'), 'payment', 1, 'confirmed', 'd13-z', '40000000-0000-4000-8000-000000000001') $$, 'P0001', 'cash_session_not_open', 'D-13: nada entra en una caja cerrada');

-- Detección de históricos (se simula un total reducido a mano)
update public.appointments set total_minor = 100 where id = pg_temp.id('in');
set local role authenticated;
select pg_temp.act_as('40000000-0000-4000-8000-000000000001');
select is((select issue from public.finance_inconsistencies('30000000-0000-4000-8000-000000000001') where record_id = pg_temp.id('in')), 'overpaid_appointment', 'D-12: los sobrepagos históricos se informan');
select throws_ok($$ select * from public.finance_inconsistencies('30000000-0000-4000-8000-000000000002') $$, '42501', null, 'D-12: solo del propio workspace');
reset role;
update public.appointments set total_minor = 2200000 where id = pg_temp.id('in');

-- ============ D-15 ============
insert into public.appointments (id, workspace_id, customer_id, vehicle_id, status, scheduled_start, scheduled_end, total_minor)
select ('56000000-0000-4000-8000-0000000000' || x.s)::uuid, '30000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-0000000000e1', '54000000-0000-4000-8000-0000000000e1',
  x.st, x.ts, x.ts + interval '30 min', x.total
from (values
  ('d1', 'delivered', now() - interval '40 days', 1000), ('d2', 'ready', now() - interval '1 hour', 2000),
  ('d3', 'reserved', pg_temp.at_hour(10, 30), 4000), ('d4', 'reserved', pg_temp.at_hour(10, 31), 8000),
  ('d5', 'reserved', now() - interval '3 days', 16000), ('d6', 'cancelled', pg_temp.at_hour(12, 30), 32000),
  ('d7', 'no_show', now() - interval '2 days', 64000)
) as x(s, st, ts, total);
insert into public.payments (workspace_id, appointment_id, payment_method_id, kind, amount_minor, status, idempotency_key, recorded_by)
values ('30000000-0000-4000-8000-000000000001', '56000000-0000-4000-8000-0000000000d3', pg_temp.pm('qr'), 'payment', 1500, 'confirmed', 'd15-a', '40000000-0000-4000-8000-000000000001');
set local role authenticated;
select pg_temp.act_as('40000000-0000-4000-8000-000000000001');
create temp table f15 as select public.dashboard_summary('30000000-0000-4000-8000-000000000001', 'day', (pg_temp.at_hour(10, 30) at time zone 'America/Argentina/Buenos_Aires')::date) -> 'finance' as f;
select is((select f -> 'reservations' from f15), '{"count": 1, "total_minor": 4000, "advance_paid_minor": 1500, "remaining_minor": 2500}'::jsonb, 'D-15: potencial del período, con anticipo separado');
select is((select (f ->> 'pending_balance_minor')::bigint from f15), (select sum(b.balance_due_minor) from public.appointment_balances b join public.appointments a on a.id = b.appointment_id where a.workspace_id = '30000000-0000-4000-8000-000000000001' and a.status = 'delivered')::bigint, 'D-15: pendiente de cobro = solo entregados');
select is((select (f ->> 'in_progress_balance_minor')::bigint from f15), (select sum(b.balance_due_minor) from public.appointment_balances b join public.appointments a on a.id = b.appointment_id where a.workspace_id = '30000000-0000-4000-8000-000000000001' and a.status in ('received', 'in_progress', 'ready'))::bigint, 'D-15: en curso por separado');
select ok((select (f -> 'overdue_reservations' ->> 'total_minor')::bigint >= 16000 from f15), 'D-15: la reserva vencida va a pendientes de resolución');
select is((select (public.dashboard_summary('30000000-0000-4000-8000-000000000001', 'day', ((now() - interval '3 days') at time zone 'America/Argentina/Buenos_Aires')::date) -> 'finance' -> 'reservations' ->> 'count')::int), 0, 'D-15: y no a reservas futuras');
select is((select (public.dashboard_summary('30000000-0000-4000-8000-000000000001', 'month', (pg_temp.at_hour(10, 30) at time zone 'America/Argentina/Buenos_Aires')::date) -> 'finance' -> 'reservations' ->> 'count')::int >= 1), true, 'D-15: el filtro mensual incluye la reserva');
select pg_temp.act_as('40000000-0000-4000-8000-000000000003');
select is(public.dashboard_summary('30000000-0000-4000-8000-000000000001') -> 'finance', 'null'::jsonb, 'D-15: sin permiso financiero no hay saldos');

-- ============ D-14 ============
select pg_temp.act_as('40000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.transfer_vehicle_owner('54000000-0000-4000-8000-0000000000e2', '53000000-0000-4000-8000-0000000000e2', 'Eva Prueba lo vendió') $$, 'D-14: un vehículo se transfiere a un tercero');
insert into t values ('fu', public.open_followup('30000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-0000000000e1', 'Llamar a Eva'));
select lives_ok($$ select public.log_followup_activity(pg_temp.id('fu'), 'note', 'Eva Prueba pidió descuento') $$, 'D-14: actividad de CRM con nombre');
select lives_ok($$ select public.cancel_appointment(pg_temp.id('off'), 'Eva Prueba no puede') $$, 'D-14: cancelación con nombre en el motivo');
reset role;
create temp table money14 as select p.id, p.amount_minor, p.status, p.kind, p.occurred_at, p.cash_session_id, p.customer_id from public.payments p where p.workspace_id = '30000000-0000-4000-8000-000000000001';
create temp table audit14 as select id, action, actor_user_id, created_at, entity_id from public.audit_logs;
set local role authenticated;
select pg_temp.act_as('40000000-0000-4000-8000-000000000002');
select throws_ok($$ select public.anonymize_customer('53000000-0000-4000-8000-0000000000e1') $$, '42501', null, 'D-14: Admin no anonimiza');
select pg_temp.act_as('40000000-0000-4000-8000-000000000007');
select throws_ok($$ select public.anonymize_customer('53000000-0000-4000-8000-0000000000e1') $$, '42501', null, 'D-14: ni el Owner de otro workspace');
select pg_temp.act_as('40000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.anonymize_customer('53000000-0000-4000-8000-0000000000e1') $$, 'D-14: el Owner anonimiza');
reset role;
select is((select count(*)::int from (
    select to_jsonb(x)::text j from public.customers x union all select to_jsonb(x)::text from public.vehicles x
    union all select to_jsonb(x)::text from public.appointments x union all select to_jsonb(x)::text from public.appointment_status_events x
    union all select to_jsonb(x)::text from public.customer_followups x union all select to_jsonb(x)::text from public.followup_activities x
    union all select to_jsonb(x)::text from public.payments x union all select to_jsonb(x)::text from public.audit_logs x
  ) s where j ~* '(eva prueba|llamar a eva|auto de eva|5491144440001|eva@test|AZ ?901 ?ZZ|Calle 1)'), 0, 'D-14: no queda ninguna copia identificatoria');
select is((select plate_normalized || '|' || notes from public.vehicles where id = '54000000-0000-4000-8000-0000000000e2'), 'AZ902ZZ|Auto vendido', 'D-14: el vehículo transferido a un tercero no se toca');
select is((select full_name || '|' || notes from public.customers where id = '53000000-0000-4000-8000-0000000000e2'), 'Tercero Titular|Nota del tercero', 'D-14: ni los datos del tercero');
select is((select count(*)::int from money14 m join public.payments p using (id, amount_minor, status, kind, occurred_at) where p.cash_session_id is not distinct from m.cash_session_id and p.customer_id is not distinct from m.customer_id), (select count(*)::int from money14), 'D-14: los registros financieros quedan intactos');
select is((select count(*)::int from audit14 join public.audit_logs using (id, action, entity_id, created_at)), (select count(*)::int from audit14), 'D-14: ningún evento de auditoría se pierde');
select ok((select count(*) > 0 from public.audit_logs where metadata ->> 'redaction' = 'customer_anonymized'), 'D-14: la redacción deja evidencia');
select is((select count(*)::int from public.appointments where customer_id = '53000000-0000-4000-8000-0000000000e1'), 9, 'D-14: se conserva el historial de turnos');
set local role authenticated;
select lives_ok($$ select public.anonymize_customer('53000000-0000-4000-8000-0000000000e1') $$, 'D-14: repetirla no falla');
reset role;
select is((select count(*)::int from public.audit_logs where action = 'customer.anonymized' and entity_id = '53000000-0000-4000-8000-0000000000e1'), 1, 'D-14: ni genera un segundo evento');
select throws_ok($$ update public.audit_logs set after = '{}' $$, '42501', null, 'D-14: fuera del procedimiento la auditoría sigue inmutable');
select throws_ok($$ update public.followup_activities set body = 'x' $$, '42501', null, 'D-14: y las actividades también');
select set_config('boxik.privileged_op', 'redaction', true);
select throws_ok($$ update public.payments set amount_minor = 1 where id = pg_temp.id('p1') $$, null, null, 'D-14: ni con la marca se cambian importes');
set local role service_role;
select throws_ok($$ update public.payments set notes = 'x' where idempotency_key = 'd12-2' $$, null, null, 'D-14: la marca sola no habilita a otro rol');
reset role;
select set_config('boxik.privileged_op', '', true);

-- ============ D-16 ============
select is((select value ->> 'retention_days' || '/' || (value ->> 'purge_enabled') from public.platform_settings where key = 'audit_retention'), '731/false', 'D-16: 24 meses y limpieza desactivada de fábrica');
insert into public.audit_logs (workspace_id, action, entity_type, entity_id, created_at)
select w.id, a.action, 'tap-d16', a.action, now() - a.age
from (values ('30000000-0000-4000-8000-000000000001'::uuid), ('30000000-0000-4000-8000-000000000002'::uuid)) w(id)
cross join (values
  ('appointment.status_changed', interval '800 days'), ('crm.followup_opened', interval '800 days'),
  ('customer.archived', interval '700 days'), ('payment.recorded', interval '900 days'),
  ('cash_session.closed', interval '900 days'), ('customer.anonymized', interval '900 days'),
  ('member.revoked', interval '900 days'), ('accion.desconocida', interval '900 days')
) a(action, age);
set local role authenticated;
select pg_temp.act_as('40000000-0000-4000-8000-000000000001');
select throws_ok($$ select public.platform_audit_retention_preview() $$, '42501', null, 'D-16: un Owner no accede a la limpieza');
select throws_ok($$ select public.platform_run_audit_retention(10) $$, '42501', null, 'D-16: ni la ejecuta');
select throws_ok($$ delete from public.audit_logs $$, '42501', null, 'D-16: ni borra auditoría');
select throws_ok($$ select private.run_audit_retention('schedule', 10) $$, '42501', null, 'D-16: ni llama a la función interna');
select pg_temp.act_as('40000000-0000-4000-8000-000000000000');
select throws_ok($$ select public.platform_audit_retention_preview() $$, '42501', null, 'D-16: SUPERADMIN sin MFA tampoco');
select pg_temp.act_as('40000000-0000-4000-8000-000000000000', 'aal2');
select is((select (public.platform_audit_retention_preview() ->> 'eligible_count')::int), 4, 'D-16: la simulación cuenta solo operativos vencidos');
select is(public.platform_run_audit_retention(10) ->> 'detail', 'purge_disabled', 'D-16: desactivada no borra');
select throws_ok($$ select public.platform_update_audit_retention(179) $$, '22023', null, 'D-16: mínimo 180 días');
select throws_ok($$ select public.platform_update_audit_retention(null) $$, '22023', null, 'D-16: el plazo no puede quedar vacío');
select is(public.platform_update_audit_retention(750) ->> 'purge_enabled', 'false', 'D-16: cambiar el plazo no activa la limpieza');
select lives_ok($$ select public.platform_set_audit_purge_enabled(true) $$, 'D-16: se activa (solo en esta transacción de prueba)');
insert into t values ('hold', public.platform_set_audit_hold('30000000-0000-4000-8000-000000000002', 'Incidente abierto'));
select is((select (public.platform_audit_retention_preview() ->> 'eligible_count')::int), 2, 'D-16: un workspace retenido queda afuera');
select is((select public.platform_run_audit_retention(1) - array['run_id', 'cutoff', 'detail']), '{"status": "completed", "deleted_count": 1, "remaining_count": 1}'::jsonb, 'D-16: trabaja por lotes');
select is((select (public.platform_run_audit_retention(100) ->> 'deleted_count')::int), 1, 'D-16: continúa donde quedó');
select is((select (public.platform_run_audit_retention(100) ->> 'deleted_count')::int), 0, 'D-16: es idempotente');
select lives_ok($$ select public.platform_release_audit_hold(pg_temp.id('hold')) $$, 'D-16: se libera la retención');
select is((select (public.platform_audit_retention_preview() ->> 'eligible_count')::int), 2, 'D-16: y vuelven a ser elegibles');
reset role;
select is((select count(*)::int from public.audit_logs where entity_type = 'tap-d16' and workspace_id = '30000000-0000-4000-8000-000000000001'), 6, 'D-16: en A quedan el reciente y los 5 excluidos');
select is((select count(*)::int from public.audit_logs where entity_type = 'tap-d16' and workspace_id = '30000000-0000-4000-8000-000000000002'), 8, 'D-16: B intacto');
select is((select count(*)::int from private.audit_retention_runs where actor_user_id = '40000000-0000-4000-8000-000000000000'), 4, 'D-16: cada ejecución queda registrada');
select throws_ok($$ delete from public.audit_logs where entity_type = 'tap-d16' $$, '42501', null, 'D-16: fuera del procedimiento nadie borra');

select * from finish();
rollback;
