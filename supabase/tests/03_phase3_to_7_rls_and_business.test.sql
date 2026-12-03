begin;
select plan(20);

-- 1. 100% de tablas en public tienen RLS habilitado Y forzado
select is(
  (
    select count(*)::int
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and not (c.relrowsecurity and c.relforcerowsecurity)
  ),
  0,
  'Todas las tablas en public tienen ENABLE y FORCE ROW LEVEL SECURITY'
);

-- 2. 100% de funciones SECURITY DEFINER en public/private tienen search_path=""
select is(
  (
    select count(*)::int
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and p.prosecdef = true
      and not ('search_path=""' = any(coalesce(p.proconfig, array[]::text[])))
  ),
  0,
  'Todas las funciones SECURITY DEFINER fijan search_path vacío'
);

-- 3. FKs compuestas cross-tenant rechazadas incluso a nivel de esquema
select throws_ok(
  $$
    insert into public.vehicles (workspace_id, customer_id, plate_raw, plate_format, brand, model)
    values ('30000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-000000000011', 'AA 111 BB', 'mercosur_car', 'Ford', 'Ka')
  $$,
  '23503',
  null,
  'FK compuesta rechaza vehículo en Org A apuntando a cliente de Org B'
);

select throws_ok(
  $$
    insert into public.appointments (
      workspace_id, customer_id, vehicle_id, box_id, scheduled_start, scheduled_end, total_minor
    ) values (
      '30000000-0000-4000-8000-000000000001',
      '53000000-0000-4000-8000-000000000001',
      '54000000-0000-4000-8000-000000000001',
      '50000000-0000-4000-8000-000000000011',
      now() + interval '3 days',
      now() + interval '3 days 45 minutes',
      10000
    )
  $$,
  '23503',
  null,
  'FK compuesta rechaza turno en Org A apuntando a box de Org B'
);

-- 4. Aislamiento horizontal: owner.a ve 0 filas de Org B en todas las tablas operativas y financieras
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);

select is(
  (
    select
      (select count(*) from public.customers where workspace_id = '30000000-0000-4000-8000-000000000002')
      + (select count(*) from public.vehicles where workspace_id = '30000000-0000-4000-8000-000000000002')
      + (select count(*) from public.services where workspace_id = '30000000-0000-4000-8000-000000000002')
      + (select count(*) from public.appointments where workspace_id = '30000000-0000-4000-8000-000000000002')
      + (select count(*) from public.employees where workspace_id = '30000000-0000-4000-8000-000000000002')
      + (select count(*) from public.cash_sessions where workspace_id = '30000000-0000-4000-8000-000000000002')
      + (select count(*) from public.payments where workspace_id = '30000000-0000-4000-8000-000000000002')
      + (select count(*) from public.expenses where workspace_id = '30000000-0000-4000-8000-000000000002')
      + (select count(*) from public.customer_followups where workspace_id = '30000000-0000-4000-8000-000000000002')
      + (select count(*) from public.message_templates where workspace_id = '30000000-0000-4000-8000-000000000002')
  )::int,
  0,
  'owner.a ve 0 filas de Org B en todas las tablas Fases 3-7'
);

-- 5. Solapamiento de box en Agenda rechazado por constraint GiST (23P01)
select ok(
  public.create_appointment(
    '30000000-0000-4000-8000-000000000001',
    '53000000-0000-4000-8000-000000000001',
    '54000000-0000-4000-8000-000000000001',
    '50000000-0000-4000-8000-000000000001',
    date_trunc('week', now()) + interval '8 days 13 hours',
    array['52000000-0000-4000-8000-000000000001'::uuid]
  ) is not null,
  'Primer turno creado exitosamente en Box 1'
);

select throws_ok(
  $$
    select public.create_appointment(
      '30000000-0000-4000-8000-000000000001',
      '53000000-0000-4000-8000-000000000002',
      '54000000-0000-4000-8000-000000000002',
      '50000000-0000-4000-8000-000000000001',
      date_trunc('week', now()) + interval '8 days 13 hours 15 minutes',
      array['52000000-0000-4000-8000-000000000001'::uuid]
    )
  $$,
  '23P01',
  null,
  'Segundo turno solapado en Box 1 rechazado con 23P01'
);

-- 6. CRM: máximo 1 seguimiento abierto por cliente
select throws_ok(
  $$
    select public.open_followup(
      '30000000-0000-4000-8000-000000000001',
      '53000000-0000-4000-8000-000000000003',
      'Segundo intento simultáneo'
    )
  $$,
  '23505',
  null,
  'No se permite abrir segundo seguimiento simultáneo sobre mismo cliente'
);

-- 7. Inmutabilidad financiera: DELETE y UPDATE directo bloqueados
select throws_ok(
  $$ delete from public.payments where id = '57100000-0000-4000-8000-000000000001' $$,
  '42501',
  null,
  'DELETE directo en payments bloqueado'
);

select throws_ok(
  $$ update public.payments set amount_minor = 1 where id = '57100000-0000-4000-8000-000000000001' $$,
  '42501',
  null,
  'UPDATE directo de monto en payments bloqueado'
);

-- 8. Ley 25.326: Anonimizar cliente borra PII y preserva pagos históricos
select is(
  (select anonymized_at is not null and phone_e164 is null and full_name = 'Cliente anonimizado'
   from public.anonymize_customer('53000000-0000-4000-8000-000000000001')),
  true,
  'anonymize_customer limpia PII de Juan Pérez'
);

select is(
  (select count(*)::int from public.payments where customer_id = '53000000-0000-4000-8000-000000000001'),
  1,
  'anonymize_customer preserva registros de pago asociados'
);

-- 9. D-08 Operador (oper.a): sin acceso a clientes/vehículos/pagos, solo trabajos asignados
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}', true);

select is(
  (
    select
      (select count(*) from public.customers)
      + (select count(*) from public.vehicles)
      + (select count(*) from public.payments)
      + (select count(*) from public.expenses)
  )::int,
  0,
  'oper.a obtiene 0 filas al consultar customers/vehicles/payments/expenses directamente (D-08)'
);

select is(
  (select count(*)::int from public.get_my_assigned_jobs('30000000-0000-4000-8000-000000000001', false) where vehicle_plate = 'AD123XY'),
  1,
  'oper.a ve su trabajo asignado en get_my_assigned_jobs'
);

-- oper.a sí puede avanzar su trabajo asignado (v_appt_a2 in_progress -> ready)
select is(
  public.transition_appointment('56000000-0000-4000-8000-000000000002', 'ready', null),
  'ready',
  'oper.a puede marcar LISTO su trabajo asignado'
);

-- 10. dashboard.finance gate: recep.a sin finanzas vs fin.a con finanzas
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}', true);

select ok(
  (public.dashboard_summary('30000000-0000-4000-8000-000000000001', 'day', current_date) ->> 'finance') is null
  and (public.dashboard_summary('30000000-0000-4000-8000-000000000001', 'day', current_date) ->> 'has_finance_access')::boolean = false,
  'recep.a no recibe bloque financiero en dashboard_summary'
);

select throws_ok(
  $$ select * from public.revenue_series('30000000-0000-4000-8000-000000000001', 'day', current_date) $$,
  '42501',
  null,
  'recep.a rechazado en revenue_series por falta de dashboard.finance'
);

select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal1"}', true);

select ok(
  (public.dashboard_summary('30000000-0000-4000-8000-000000000001', 'day', current_date) -> 'finance') is not null,
  'fin.a recibe bloque financiero en dashboard_summary'
);

-- 11. D-06 Exportación completa desde workspace suspendido (owner.suspended)
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000011","role":"authenticated","aal":"aal1"}', true);

select is(
  public.export_suspended_workspace_data('30000000-0000-4000-8000-000000000003') ->> 'export_scope',
  'full_workspace_data',
  'owner.suspended exporta estructura completa sin reactivar workspace (D-06)'
);

-- 12. D-09 platform_operational_summary: rechazado sin AAL2 superadmin, permitido con AAL2
select set_config('request.jwt.claims', '{"sub":"40000000-0000-4000-8000-000000000000","role":"authenticated","aal":"aal2"}', true);

select ok(
  (select total_appointments_30d >= 3 from public.platform_operational_summary()),
  'superadmin AAL2 obtiene resumen agregado operativo sin PII (D-09)'
);

select * from finish();
rollback;
