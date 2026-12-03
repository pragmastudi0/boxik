begin;
select plan(28);

-- Datos propios del test (se deshacen con el rollback final)
insert into public.customers (id, workspace_id, full_name) values
  ('53000000-0000-4000-8000-0000000000f1', '30000000-0000-4000-8000-000000000001', 'Cliente Cierre');
insert into public.vehicles (id, workspace_id, customer_id, plate_raw, plate_format, brand, model) values
  ('54000000-0000-4000-8000-0000000000f1', '30000000-0000-4000-8000-000000000001',
   '53000000-0000-4000-8000-0000000000f1', 'AZ 998 ZZ', 'mercosur_car', 'Fiat', 'Cronos');

-- 1. Borrar una categoría con servicios no rompe workspace_id
insert into public.service_categories (id, workspace_id, name) values
  ('51000000-0000-4000-8000-0000000000f1', '30000000-0000-4000-8000-000000000001', 'Categoría temporal');
insert into public.services (id, workspace_id, category_id, name, price_minor, estimated_minutes) values
  ('52000000-0000-4000-8000-0000000000f1', '30000000-0000-4000-8000-000000000001',
   '51000000-0000-4000-8000-0000000000f1', 'Servicio temporal', 500000, 20);

select lives_ok(
  $$ delete from public.service_categories where id = '51000000-0000-4000-8000-0000000000f1' $$,
  'Se puede borrar una categoría que tiene servicios'
);
select is(
  (select category_id is null and workspace_id is not null from public.services
   where id = '52000000-0000-4000-8000-0000000000f1'),
  true,
  'El servicio conserva su workspace y queda sin categoría'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);

-- 2. customer_stats ignora reservas futuras
create temp table t_ids (k text primary key, id uuid);
insert into t_ids select 'appt', public.create_appointment(
  '30000000-0000-4000-8000-000000000001',
  '53000000-0000-4000-8000-0000000000f1',
  '54000000-0000-4000-8000-0000000000f1',
  null,
  date_trunc('week', now()) + interval '400 days 13 hours',
  array['52000000-0000-4000-8000-0000000000f1'::uuid]
);

select is(
  (select total_visits::int from public.customer_stats where customer_id = '53000000-0000-4000-8000-0000000000f1'),
  0,
  'Una reserva futura no cuenta como visita'
);
select is(
  (select segment from public.crm_segmented_customers('30000000-0000-4000-8000-000000000001')
   where customer_id = '53000000-0000-4000-8000-0000000000f1'),
  'new',
  'Un cliente que solo tiene reservas sigue siendo nuevo en el CRM'
);

-- 3. Edición y reprogramación con historial
select is(
  public.update_appointment_details(
    (select id from t_ids where k = 'appt'), 1, 'Con rayón en puerta',
    array['52000000-0000-4000-8000-000000000001'::uuid], null
  ),
  2,
  'update_appointment_details suma un servicio e incrementa la versión'
);
select is(
  (select total_minor from public.appointments where id = (select id from t_ids where k = 'appt')),
  2700000::bigint,
  'El total se recalcula con el servicio agregado'
);
select is(
  (select extract(epoch from scheduled_end - scheduled_start)::int / 60
   from public.appointments where id = (select id from t_ids where k = 'appt')),
  65,
  'La duración se recalcula con el servicio agregado'
);
select throws_ok(
  format($$ select public.update_appointment_details(%L, 1, null, null, null) $$, (select id from t_ids where k = 'appt')),
  '40001', null,
  'Una versión vieja se rechaza'
);
select throws_ok(
  format($$ select public.update_appointment_details(%L, 2, null, null,
      (select array_agg(id) from public.appointment_services where appointment_id = %L)) $$,
    (select id from t_ids where k = 'appt'), (select id from t_ids where k = 'appt')),
  '22023', null,
  'Un turno no puede quedar sin servicios'
);
select is(
  public.reschedule_appointment((select id from t_ids where k = 'appt'), 2, date_trunc('week', now()) + interval '401 days 13 hours', null),
  3,
  'reschedule_appointment incrementa la versión'
);
select is(
  (select string_agg(event_type, ',' order by event_type) from public.appointment_status_events
   where appointment_id = (select id from t_ids where k = 'appt')),
  'details_updated,rescheduled,status_change',
  'Edición y reprogramación quedan en el historial inmutable'
);

-- 4. Devolución vinculada al pago original
insert into t_ids select 'pay', public.register_payment(
  '30000000-0000-4000-8000-000000000001',
  (select id from public.payment_methods where workspace_id = '30000000-0000-4000-8000-000000000001' and code = 'qr'),
  1000000, 'tap-close-pay', (select id from t_ids where k = 'appt')
);
insert into t_ids select 'refund', public.register_refund(
  p_workspace_id => '30000000-0000-4000-8000-000000000001',
  p_payment_method_id => (select id from public.payment_methods where workspace_id = '30000000-0000-4000-8000-000000000001' and code = 'qr'),
  p_amount_minor => 400000,
  p_idempotency_key => 'tap-close-ref',
  p_refund_of_payment_id => (select id from t_ids where k = 'pay')
);
select is(
  (select refund_of_payment_id = (select id from t_ids where k = 'pay')
      and appointment_id = (select id from t_ids where k = 'appt')
   from public.payments where id = (select id from t_ids where k = 'refund')),
  true,
  'La devolución queda vinculada al pago y al turno'
);
select throws_ok(
  format($$ select public.register_refund(
    p_workspace_id => '30000000-0000-4000-8000-000000000001',
    p_payment_method_id => (select id from public.payment_methods where workspace_id = '30000000-0000-4000-8000-000000000001' and code = 'qr'),
    p_amount_minor => 600001, p_idempotency_key => 'tap-close-ref2', p_refund_of_payment_id => %L) $$,
    (select id from t_ids where k = 'pay')),
  'P0001', 'refund_exceeds_original_payment',
  'No se puede devolver más de lo que queda del pago original'
);
select throws_ok(
  $$ select public.register_refund(
    p_workspace_id => '30000000-0000-4000-8000-000000000001',
    p_payment_method_id => (select id from public.payment_methods where workspace_id = '30000000-0000-4000-8000-000000000001' and code = 'qr'),
    p_amount_minor => 100, p_idempotency_key => 'tap-close-ref3') $$,
  '22023', 'refund_target_required',
  'Una devolución exige pago original o turno'
);
select throws_ok(
  format($$ select public.void_payment(%L, 'Error de carga') $$, (select id from t_ids where k = 'pay')),
  'P0001', 'payment_has_refunds',
  'No se puede anular un cobro que ya tiene devoluciones'
);

-- 5. CRM: próximo seguimiento e indicadores
insert into t_ids select 'fup', public.open_followup(
  '30000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-0000000000f1', 'Llamar');
select lives_ok(
  format($$ select public.set_followup_next_action(%L, now() + interval '3 days') $$, (select id from t_ids where k = 'fup')),
  'Se puede programar el próximo seguimiento'
);
select ok(
  (select next_action_at is not null from public.crm_segmented_customers('30000000-0000-4000-8000-000000000001')
   where customer_id = '53000000-0000-4000-8000-0000000000f1'),
  'El CRM devuelve el próximo seguimiento'
);
select ok(
  (public.crm_loyalty_metrics('30000000-0000-4000-8000-000000000001', current_date - 30, current_date))
    ?& array['new_customers', 'returning_customers', 'recovered_customers', 'avg_days_between_visits', 'return_rate_pct'],
  'crm_loyalty_metrics devuelve los indicadores de fidelización'
);

-- Aislamiento: owner.a no puede consultar ni modificar Org B
select throws_ok(
  $$ select public.crm_loyalty_metrics('30000000-0000-4000-8000-000000000002', current_date - 30, current_date) $$,
  '42501', null,
  'owner.a no accede a los indicadores de Org B'
);
select throws_ok(
  $$ select public.update_appointment_details('56000000-0000-4000-8000-000000000011', 1, null, null, null) $$,
  '42501', null,
  'owner.a no edita turnos de Org B'
);

-- 6. Planes: solo SUPERADMIN con MFA
select throws_ok(
  $$ select public.platform_save_plan('tap', 'Plan TAP', '[]'::jsonb) $$,
  '42501', null,
  'Un Owner no puede crear planes'
);
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000000","role":"authenticated","aal":"aal1"}', true);
select throws_ok(
  $$ select public.platform_save_plan('tap', 'Plan TAP', '[]'::jsonb) $$,
  '42501', null,
  'SUPERADMIN sin MFA no puede crear planes'
);
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000000","role":"authenticated","aal":"aal2"}', true);
insert into t_ids select 'plan', public.platform_save_plan('tap', 'Plan TAP', '[
  {"code":"customers","enabled":true},{"code":"agenda","enabled":true},
  {"code":"services","enabled":true},{"code":"crm","enabled":false},
  {"code":"max_boxes","enabled":true,"limit_value":1},
  {"code":"max_members","enabled":true,"limit_value":1}]'::jsonb);
select lives_ok(
  format($$ select public.platform_assign_plan('20000000-0000-4000-8000-000000000002', %L) $$, (select id from t_ids where k = 'plan')),
  'SUPERADMIN con MFA asigna un plan a la organización'
);

select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000007","role":"authenticated","aal":"aal1"}', true);
select is(
  (select count(*)::int from public.get_my_permissions('30000000-0000-4000-8000-000000000002') where module_code = 'crm'),
  0,
  'El módulo deshabilitado por plan pierde sus permisos'
);
select throws_ok(
  $$ insert into public.boxes (workspace_id, location_id, name)
     select '30000000-0000-4000-8000-000000000002', location_id, 'Box excedente'
     from public.boxes where id = '50000000-0000-4000-8000-000000000011' $$,
  'P0001', 'plan_box_limit_reached',
  'El límite de boxes del plan se aplica en la base'
);

reset role;
select throws_ok(
  $$ insert into public.workspace_members (workspace_id, user_id, role_id)
     select '30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000001', id
     from public.roles where key = 'operator' and workspace_id is null $$,
  'P0001', 'plan_member_limit_reached',
  'El límite de integrantes del plan se aplica en la base'
);
select is(
  (select count(*)::int from public.organization_subscriptions
   where organization_id = '20000000-0000-4000-8000-000000000002' and status in ('active', 'trialing')),
  1,
  'La organización conserva una única suscripción vigente'
);

select has_trigger(
  'public', 'appointments', 'trg_appointments_lock_boxes',
  'Las reservas se serializan por box para evitar deadlocks'
);

select * from finish();
rollback;
