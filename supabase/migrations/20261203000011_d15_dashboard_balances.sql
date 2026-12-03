-- D-15: pendiente de cobro, saldo en curso e ingresos potenciales, sin doble contabilización.
-- Fuente única: public.appointment_balances.

create or replace function public.dashboard_summary(p_workspace_id uuid, p_period text DEFAULT 'day'::text, p_ref_date date DEFAULT CURRENT_DATE)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  v_corrections bigint := 0;
  v_net_rev bigint := 0;
  v_expenses bigint := 0;
  v_avg_ticket bigint := 0;
  v_balances jsonb;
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
      coalesce(sum(p.amount_minor) filter (where p.kind = 'refund' and not p.is_correction), 0),
      coalesce(sum(p.amount_minor) filter (where p.is_correction), 0)
      into v_gross, v_refunds, v_corrections
    from public.payments p
    where p.workspace_id = p_workspace_id
      and p.status = 'confirmed'
      and p.occurred_at >= v_start
      and p.occurred_at < v_end;

    v_net_rev := v_gross - v_refunds - v_corrections;

    select coalesce(sum(case when e.correction_of_expense_id is null then e.amount_minor else -e.amount_minor end), 0)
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

    -- Cada turno cae en un solo grupo. Entregados, en curso y vencidos son saldos a hoy;
    -- las reservas son las del período que todavía no terminaron.
    select jsonb_build_object(
      'pending_balance_minor', coalesce(sum(ab.balance_due_minor) filter (where a.status = 'delivered'), 0),
      'in_progress_balance_minor', coalesce(sum(ab.balance_due_minor)
        filter (where a.status in ('received', 'in_progress', 'ready')), 0),
      'reservations', jsonb_build_object(
        'count', count(*) filter (where b.upcoming),
        'total_minor', coalesce(sum(ab.total_minor) filter (where b.upcoming), 0),
        'advance_paid_minor', coalesce(sum(ab.net_paid_minor) filter (where b.upcoming), 0),
        'remaining_minor', coalesce(sum(ab.balance_due_minor) filter (where b.upcoming), 0)
      ),
      'overdue_reservations', jsonb_build_object(
        'count', count(*) filter (where b.overdue),
        'total_minor', coalesce(sum(ab.total_minor) filter (where b.overdue), 0),
        'advance_paid_minor', coalesce(sum(ab.net_paid_minor) filter (where b.overdue), 0),
        'remaining_minor', coalesce(sum(ab.balance_due_minor) filter (where b.overdue), 0)
      )
    )
      into v_balances
    from public.appointment_balances ab
    join public.appointments a on a.id = ab.appointment_id and a.workspace_id = ab.workspace_id
    cross join lateral (
      select
        a.status = 'reserved' and a.scheduled_end <= now() as overdue,
        a.status = 'reserved' and a.scheduled_end > now()
          and a.scheduled_start >= v_start and a.scheduled_start < v_end as upcoming
    ) b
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
      'corrections_minor', v_corrections,
      'net_revenue_minor', v_net_rev,
      'expenses_minor', v_expenses,
      'net_result_minor', v_net_rev - v_expenses,
      'avg_ticket_minor', v_avg_ticket,
      'by_payment_method', v_by_method
    ) || v_balances;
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
$function$;
