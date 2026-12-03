-- Dos altas simultáneas sobre el mismo box podían esperarse mutuamente al
-- verificar la restricción de exclusión GiST: PostgreSQL abortaba una con 40P01
-- (deadlock) en lugar de 23P01 (horario ocupado). Se serializa por box antes de
-- escribir. Se toman los locks del box anterior y del nuevo en orden fijo.

create or replace function private.lock_appointment_boxes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_box uuid;
begin
  for v_box in
    select distinct b.id
    from (
      values
        (new.box_id),
        (case when tg_op = 'UPDATE' then old.box_id end)
    ) as b(id)
    where b.id is not null
    order by b.id
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('appointment_box:' || v_box::text, 0)
    );
  end loop;
  return new;
end;
$$;

revoke execute on function private.lock_appointment_boxes() from public, anon, authenticated;

create trigger trg_appointments_lock_boxes
  before insert or update of box_id, scheduled_start, scheduled_end
  on public.appointments
  for each row execute function private.lock_appointment_boxes();
