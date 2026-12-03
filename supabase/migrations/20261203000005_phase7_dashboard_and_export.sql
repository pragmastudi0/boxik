-- Fase 7: Dashboard operativo y gerencial (control dashboard.finance en DB), exportación D-06 completa y métricas D-09.

create or replace function public.dashboard_summary(
  p_workspace_id uuid,
  p_period text default 'day',
  p_ref_date date default current_date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_start timestamptz;
  v_end timestamptz;
  v_has_finance boolean;
  v_by_status jsonb;
  v_total_appts bigint := 0;
  v_delivered bigint := 0;
  v_active bigint := 0;
  v_cancelled bigint := 0;
  v_avg_mins numeric := 0;
  v_productivity jsonb;
  v_new_cust bigint := 0;
  v_ret_cust bigint := 0;
  v_gross bigint := 0;
  v_refunds bigint := 0;
  v_net_rev bigint := 0;
  v_expenses bigint := 0;
  v_avg_ticket bigint := 0;
  v_pending_bal bigint := 0;
  v_by_method jsonb;
  v_finance jsonb := null;
begin
  perform private.assert_permission(p_workspace_id, 'dashboard.read');
  v_has_finance := private.has_permission(p_workspace_id, 'dashboard.finance');

  select coalesce(timezone, 'America/Argentina/Buenos_Aires') into v_tz
  from public.workspaces where id = p_workspace_id;

  if p_period = 'week' then
    v_start := (date_trunc('week', p_ref_date::timestamp) at time zone v_tz);
    v_end := v_start + interval '7 days';
  elsif p_period = 'month' then
    v_start := (date_trunc('month', p_ref_date::timestamp) at time zone v_tz);
    v_end := ((date_trunc('month', p_ref_date::timestamp) + interval '1 month') at time zone v_tz);
  else
    v_start := (p_ref_date::timestamp at time zone v_tz);
    v_end := v_start + interval '1 day';
  end if;

  select
    count(*),
    count(*) filter (where a.status = 'delivered'),
    count(*) filter (where a.status in ('reserved', 'received', 'in_progress', 'ready')),
    count(*) filter (where a.status in ('cancelled', 'no_show')),
    jsonb_build_object(
      'reserved',    count(*) filter (where a.status = 'reserved'),
      'received',    count(*) filter (where a.status = 'received'),
      'in_progress', count(*) filter (where a.status = 'in_progress'),
      'ready',       count(*) filter (where a.status = 'ready'),
      'delivered',   count(*) filter (where a.status = 'delivered'),
      'cancelled',   count(*) filter (where a.status = 'cancelled'),
      'no_show',     count(*) filter (where a.status = 'no_show')
    )
    into v_total_appts, v_delivered, v_active, v_cancelled, v_by_status
  from public.appointments a
  where a.workspace_id = p_workspace_id
    and a.scheduled_start >= v_start
    and a.scheduled_start < v_end;

  select coalesce(round(avg(sub.mins), 0), 0)
    into v_avg_mins
  from (
    select sum(aps.estimated_minutes_snapshot)::numeric as mins
    from public.appointments a
    join public.appointment_services aps
      on aps.appointment_id = a.id and aps.workspace_id = a.workspace_id
    where a.workspace_id = p_workspace_id
      and a.scheduled_start >= v_start
      and a.scheduled_start < v_end
      and a.status not in ('cancelled', 'no_show')
    group by a.id
  ) sub;

  with completed_appts as (
    select
      a.id as appointment_id,
      coalesce(sum(aps.complexity_points_snapshot), 0) as appt_points
    from public.appointments a
    join public.appointment_services aps
      on aps.appointment_id = a.id and aps.workspace_id = a.workspace_id
    where a.workspace_id = p_workspace_id
      and a.status in ('ready', 'delivered')
      and coalesce(a.delivered_at, a.ready_at, a.scheduled_end) >= v_start
      and coalesce(a.delivered_at, a.ready_at, a.scheduled_end) < v_end
    group by a.id
  ),
  workers_per_appt as (
    select
      aa.appointment_id,
      aa.employee_id,
      count(*) over (partition by aa.appointment_id) as worker_count
    from public.appointment_assignments aa
    join completed_appts ca on ca.appointment_id = aa.appointment_id
    where aa.workspace_id = p_workspace_id
      and aa.assignment_role = 'worker'
      and aa.unassigned_at is null
    group by aa.appointment_id, aa.employee_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'employee_id', e.id,
    'employee_name', e.full_name,
    'vehicles_count', coalesce(t.vehicles_count, 0),
    'weighted_points', coalesce(t.weighted_points, 0)
  ) order by coalesce(t.weighted_points, 0) desc, e.full_name asc), '[]'::jsonb)
    into v_productivity
  from public.employees e
  left join (
    select
      wpa.employee_id,
      count(distinct wpa.appointment_id)::bigint as vehicles_count,
      round(sum(ca.appt_points / greatest(wpa.worker_count, 1)), 2) as weighted_points
    from workers_per_appt wpa
    join completed_appts ca on ca.appointment_id = wpa.appointment_id
    group by wpa.employee_id
  ) t on t.employee_id = e.id
  where e.workspace_id = p_workspace_id
    and e.is_active = true;

  with period_customers as (
    select distinct a.customer_id
    from public.appointments a
    where a.workspace_id = p_workspace_id
      and a.scheduled_start >= v_start
      and a.scheduled_start < v_end
      and a.status not in ('cancelled', 'no_show')
  ),
  first_visits as (
    select
      a.customer_id,
      min(a.scheduled_start) as first_visit
    from public.appointments a
    where a.workspace_id = p_workspace_id
      and a.status not in ('cancelled', 'no_show')
    group by a.customer_id
  )
  select
    count(*) filter (where fv.first_visit >= v_start and fv.first_visit < v_end),
    count(*) filter (where fv.first_visit < v_start)
    into v_new_cust, v_ret_cust
  from period_customers pc
  join first_visits fv on fv.customer_id = pc.customer_id;

  -- D-08 / RBAC estricto: solo incluir bloque financiero cuando el actor tiene dashboard.finance
  if v_has_finance then
    select
      coalesce(sum(p.amount_minor) filter (where p.kind = 'payment'), 0),
      coalesce(sum(p.amount_minor) filter (where p.kind = 'refund'), 0)
      into v_gross, v_refunds
    from public.payments p
    where p.workspace_id = p_workspace_id
      and p.status = 'confirmed'
      and p.occurred_at >= v_start
      and p.occurred_at < v_end;

    v_net_rev := v_gross - v_refunds;

    select coalesce(sum(e.amount_minor), 0)
      into v_expenses
    from public.expenses e
    where e.workspace_id = p_workspace_id
      and e.status = 'confirmed'
      and e.occurred_at >= v_start
      and e.occurred_at < v_end;

    select coalesce(round(avg(a.total_minor)), 0)::bigint
      into v_avg_ticket
    from public.appointments a
    where a.workspace_id = p_workspace_id
      and a.scheduled_start >= v_start
      and a.scheduled_start < v_end
      and a.status = 'delivered';

    select coalesce(sum(ab.balance_due_minor), 0)
      into v_pending_bal
    from public.appointment_balances ab
    join public.appointments a on a.id = ab.appointment_id and a.workspace_id = ab.workspace_id
    where ab.workspace_id = p_workspace_id
      and a.status not in ('cancelled', 'no_show');

    select coalesce(jsonb_agg(jsonb_build_object(
      'method_name', pm.name,
      'net_minor', coalesce(t.net_minor, 0)
    ) order by pm.sort_order asc), '[]'::jsonb)
      into v_by_method
    from public.payment_methods pm
    left join (
      select
        p.payment_method_id,
        sum(case when p.kind = 'payment' then p.amount_minor else -p.amount_minor end) as net_minor
      from public.payments p
      where p.workspace_id = p_workspace_id
        and p.status = 'confirmed'
        and p.occurred_at >= v_start
        and p.occurred_at < v_end
      group by p.payment_method_id
    ) t on t.payment_method_id = pm.id
    where pm.workspace_id = p_workspace_id;

    v_finance := jsonb_build_object(
      'gross_revenue_minor', v_gross,
      'refunds_minor', v_refunds,
      'net_revenue_minor', v_net_rev,
      'expenses_minor', v_expenses,
      'net_result_minor', v_net_rev - v_expenses,
      'avg_ticket_minor', v_avg_ticket,
      'pending_balance_minor', v_pending_bal,
      'by_payment_method', v_by_method
    );
  end if;

  return jsonb_build_object(
    'period', p_period,
    'timezone', v_tz,
    'range_start', v_start,
    'range_end', v_end,
    'has_finance_access', v_has_finance,
    'operations', jsonb_build_object(
      'total_appointments', v_total_appts,
      'delivered_count', v_delivered,
      'active_count', v_active,
      'cancelled_count', v_cancelled,
      'avg_estimated_minutes', v_avg_mins,
      'by_status', v_by_status
    ),
    'productivity', v_productivity,
    'customers', jsonb_build_object(
      'new_customers', coalesce(v_new_cust, 0),
      'returning_customers', coalesce(v_ret_cust, 0)
    ),
    'finance', v_finance
  );
end;
$$;

revoke execute on function public.dashboard_summary(uuid, text, date) from public, anon;
grant execute on function public.dashboard_summary(uuid, text, date) to authenticated;

create or replace function public.revenue_series(
  p_workspace_id uuid,
  p_period text default 'month',
  p_ref_date date default current_date
)
returns table (
  bucket_date date,
  revenue_minor bigint,
  expenses_minor bigint,
  net_minor bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_date_from date;
  v_date_to date;
begin
  perform private.assert_permission(p_workspace_id, 'dashboard.finance');

  select coalesce(timezone, 'America/Argentina/Buenos_Aires') into v_tz
  from public.workspaces where id = p_workspace_id;

  if p_period = 'week' then
    v_date_from := date_trunc('week', p_ref_date::timestamp)::date;
    v_date_to := v_date_from + 6;
  elsif p_period = 'day' then
    v_date_from := p_ref_date - 6;
    v_date_to := p_ref_date;
  else
    v_date_from := date_trunc('month', p_ref_date::timestamp)::date;
    v_date_to := (date_trunc('month', p_ref_date::timestamp) + interval '1 month - 1 day')::date;
  end if;

  return query
  with days as (
    select gs::date as d
    from generate_series(v_date_from::timestamp, v_date_to::timestamp, interval '1 day') as gs
  ),
  rev as (
    select
      (p.occurred_at at time zone v_tz)::date as d,
      sum(case when p.kind = 'payment' then p.amount_minor else -p.amount_minor end)::bigint as total
    from public.payments p
    where p.workspace_id = p_workspace_id
      and p.status = 'confirmed'
      and (p.occurred_at at time zone v_tz)::date between v_date_from and v_date_to
    group by 1
  ),
  exp as (
    select
      (e.occurred_at at time zone v_tz)::date as d,
      sum(e.amount_minor)::bigint as total
    from public.expenses e
    where e.workspace_id = p_workspace_id
      and e.status = 'confirmed'
      and (e.occurred_at at time zone v_tz)::date between v_date_from and v_date_to
    group by 1
  )
  select
    days.d as bucket_date,
    coalesce(rev.total, 0)::bigint as revenue_minor,
    coalesce(exp.total, 0)::bigint as expenses_minor,
    (coalesce(rev.total, 0) - coalesce(exp.total, 0))::bigint as net_minor
  from days
  left join rev on rev.d = days.d
  left join exp on exp.d = days.d
  order by days.d asc;
end;
$$;

revoke execute on function public.revenue_series(uuid, text, date) from public, anon;
grant execute on function public.revenue_series(uuid, text, date) to authenticated;

-- D-06: Ampliar export_suspended_workspace_data con los datos operativos completos del workspace
create or replace function public.export_suspended_workspace_data(p_workspace_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_ws public.workspaces;
  v_settings public.workspace_settings;
  v_is_owner boolean;
  v_members jsonb;
  v_roles jsonb;
  v_customers jsonb;
  v_vehicles jsonb;
  v_services jsonb;
  v_employees jsonb;
  v_appointments jsonb;
  v_payments jsonb;
  v_expenses jsonb;
  v_audit jsonb;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  select exists (
    select 1
    from public.workspace_members wm
    join public.roles r on r.id = wm.role_id
    where wm.workspace_id = p_workspace_id
      and wm.user_id = v_uid
      and wm.status = 'active'
      and r.is_system = true
      and r.key = 'owner'
  ) into v_is_owner;

  if not v_is_owner then
    raise exception 'owner_required_for_export' using errcode = '42501';
  end if;

  select * into v_ws
  from public.workspaces
  where id = p_workspace_id;

  if not found then
    raise exception 'workspace_not_found' using errcode = 'P0002';
  end if;

  select * into v_settings
  from public.workspace_settings
  where workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'member_id', wm.id,
    'full_name', up.full_name,
    'email', up.email::text,
    'role_key', r.key,
    'role_name', r.name,
    'status', wm.status,
    'joined_at', wm.joined_at
  ) order by wm.joined_at), '[]'::jsonb)
    into v_members
  from public.workspace_members wm
  join public.roles r on r.id = wm.role_id
  left join public.user_profiles up on up.id = wm.user_id
  where wm.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'role_id', r.id,
    'key', r.key,
    'name', r.name,
    'is_system', r.is_system
  ) order by r.name), '[]'::jsonb)
    into v_roles
  from public.roles r
  where r.workspace_id = p_workspace_id or r.workspace_id is null;

  select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at), '[]'::jsonb)
    into v_customers
  from public.customers c
  where c.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(to_jsonb(v) order by v.created_at), '[]'::jsonb)
    into v_vehicles
  from public.vehicles v
  where v.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(to_jsonb(s) order by s.name), '[]'::jsonb)
    into v_services
  from public.services s
  where s.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(to_jsonb(e) order by e.full_name), '[]'::jsonb)
    into v_employees
  from public.employees e
  where e.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(to_jsonb(a) order by a.scheduled_start desc), '[]'::jsonb)
    into v_appointments
  from public.appointments a
  where a.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(to_jsonb(p) order by p.occurred_at desc), '[]'::jsonb)
    into v_payments
  from public.payments p
  where p.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(to_jsonb(ex) order by ex.occurred_at desc), '[]'::jsonb)
    into v_expenses
  from public.expenses ex
  where ex.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', al.id,
    'action', al.action,
    'entity_type', al.entity_type,
    'entity_id', al.entity_id,
    'created_at', al.created_at
  ) order by al.created_at desc), '[]'::jsonb)
    into v_audit
  from (
    select id, action, entity_type, entity_id, created_at
    from public.audit_logs
    where workspace_id = p_workspace_id
    order by created_at desc
    limit 200
  ) al;

  perform private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'workspace.owner_export',
    'workspaces',
    p_workspace_id::text,
    null,
    jsonb_build_object('workspace_status', v_ws.status, 'scope', 'full_workspace_data')
  );

  return jsonb_build_object(
    'exported_at', now(),
    'export_scope', 'full_workspace_data',
    'workspace', jsonb_build_object(
      'id', v_ws.id,
      'name', v_ws.name,
      'slug', v_ws.slug,
      'status', v_ws.status,
      'timezone', v_ws.timezone,
      'country_code', v_ws.country_code,
      'currency_code', v_ws.currency_code,
      'contact_phone_e164', v_ws.contact_phone_e164,
      'contact_email', v_ws.contact_email::text,
      'address', v_ws.address,
      'suspended_at', v_ws.suspended_at,
      'suspended_reason', v_ws.suspended_reason
    ),
    'settings', to_jsonb(v_settings),
    'members', v_members,
    'roles', v_roles,
    'customers', v_customers,
    'vehicles', v_vehicles,
    'services', v_services,
    'employees', v_employees,
    'appointments', v_appointments,
    'payments', v_payments,
    'expenses', v_expenses,
    'recent_audit_events', v_audit
  );
end;
$$;

-- D-09: Resumen agregado operativo sin PII ni detalle de registros para SUPERADMIN (aal2)
create or replace function public.platform_operational_summary()
returns table (
  total_appointments_30d bigint,
  delivered_appointments_30d bigint,
  active_workspaces_with_activity_30d bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_platform_admin();

  return query
  select
    (select count(*) from public.appointments a where a.created_at >= now() - interval '30 days'),
    (select count(*) from public.appointments a where a.status = 'delivered' and a.delivered_at >= now() - interval '30 days'),
    (select count(distinct a.workspace_id) from public.appointments a where a.created_at >= now() - interval '30 days');
end;
$$;

revoke execute on function public.platform_operational_summary() from public, anon;
grant execute on function public.platform_operational_summary() to authenticated;

grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
