-- Equipo: el puesto de cada persona es su rol.
-- Una ficha de personal con cuenta toma siempre el rol de su membresía; una ficha sin cuenta guarda
-- un rol del catálogo (de sistema o del espacio) que se propone al invitarla. La invitación puede
-- quedar asociada a la ficha y, al aceptarse, la vincula con la nueva membresía.
-- `employees.position` queda como columna heredada: no se borra ni se vuelve a escribir.

-- ============================================================================
-- 1. Puesto = rol en la ficha de personal
-- ============================================================================

alter table boxik.employees
  add column role_id uuid references boxik.roles (id) on delete restrict;

update boxik.employees e
   set role_id = wm.role_id
  from boxik.workspace_members wm
 where wm.id = e.member_id
   and wm.workspace_id = e.workspace_id;

update boxik.employees
   set role_id = '10000000-0000-4000-8000-000000000004'
 where role_id is null;

alter table boxik.employees
  alter column role_id set default '10000000-0000-4000-8000-000000000004',
  alter column role_id set not null;

create index idx_employees_role on boxik.employees (role_id);

comment on column boxik.employees.role_id is
  'Puesto de la persona. Con cuenta vinculada es el rol de su membresía; sin cuenta, el rol propuesto al invitarla.';
comment on column boxik.employees.position is
  'Heredada: el puesto ahora es role_id. No se escribe desde la aplicación.';

create or replace function boxik_private.sync_employee_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member_role uuid;
  v_role_ws uuid;
  v_role_is_owner boolean;
begin
  if new.member_id is not null then
    select wm.role_id into v_member_role
    from boxik.workspace_members wm
    where wm.id = new.member_id
      and wm.workspace_id = new.workspace_id;
    if not found then
      raise exception 'member_invalid_for_workspace' using errcode = 'P0001';
    end if;
    new.role_id := v_member_role;
    return new;
  end if;

  if new.role_id is null then
    new.role_id := '10000000-0000-4000-8000-000000000004';
  end if;

  select r.workspace_id, (r.is_system and r.key = 'owner')
    into v_role_ws, v_role_is_owner
  from boxik.roles r
  where r.id = new.role_id;

  if not found or (v_role_ws is not null and v_role_ws <> new.workspace_id) then
    raise exception 'invalid_role_for_workspace' using errcode = '42501';
  end if;

  if v_role_is_owner
     and (tg_op = 'INSERT' or new.role_id is distinct from old.role_id)
     and (select auth.uid()) is not null
     and not boxik_private.actor_has_owner_role(new.workspace_id) then
    raise exception 'only_owner_can_assign_owner' using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke execute on function boxik_private.sync_employee_role() from public, anon, authenticated;

create trigger trg_employees_sync_role
  before insert or update of member_id, role_id on boxik.employees
  for each row execute function boxik_private.sync_employee_role();

-- Un cambio de rol de la membresía arrastra el puesto de su ficha.
create or replace function boxik_private.propagate_member_role_to_employee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update boxik.employees e
     set role_id = new.role_id
   where e.workspace_id = new.workspace_id
     and e.member_id = new.id
     and e.role_id is distinct from new.role_id;
  return null;
end;
$$;

revoke execute on function boxik_private.propagate_member_role_to_employee() from public, anon, authenticated;

create trigger trg_workspace_members_propagate_role
  after update of role_id on boxik.workspace_members
  for each row
  when (old.role_id is distinct from new.role_id)
  execute function boxik_private.propagate_member_role_to_employee();

revoke insert (position), update (position) on boxik.employees from authenticated;
grant insert (role_id), update (role_id) on boxik.employees to authenticated;

-- ============================================================================
-- 2. Invitación asociada a una ficha de personal
-- ============================================================================

alter table boxik.workspace_invitations
  add column employee_id uuid,
  add constraint workspace_invitations_employee_fkey
    foreign key (workspace_id, employee_id)
    references boxik.employees (workspace_id, id) on delete set null (employee_id);

-- Los permisos de lectura de la tabla son por columna (sin token_hash)
grant select (employee_id) on boxik.workspace_invitations to authenticated;

create unique index idx_workspace_invitations_employee_pending
  on boxik.workspace_invitations (workspace_id, employee_id)
  where status = 'pending' and employee_id is not null;

drop function boxik.create_invitation(uuid, text, uuid, integer);

create function boxik.create_invitation(
  p_workspace_id uuid,
  p_email text,
  p_role_id uuid,
  p_expires_in_days integer default 7,
  p_employee_id uuid default null
)
returns table (
  invitation_id uuid,
  workspace_id uuid,
  workspace_name text,
  role_id uuid,
  role_name text,
  email text,
  token text,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_target_role_is_owner boolean;
  v_rec record;
begin
  v_uid := (select auth.uid());
  perform boxik_private.assert_permission(p_workspace_id, 'members.invite');

  select (r.is_system and r.key = 'owner')
    into v_target_role_is_owner
  from boxik.roles r
  where r.id = p_role_id
    and (r.workspace_id is null or r.workspace_id = p_workspace_id);

  if not found then
    raise exception 'invalid_role_for_workspace' using errcode = '42501';
  end if;

  if v_target_role_is_owner and not boxik_private.actor_has_owner_role(p_workspace_id) then
    raise exception 'only_owner_can_invite_owner' using errcode = '42501';
  end if;

  if not boxik_private.role_permissions_subset_of_actor(p_workspace_id, p_role_id) then
    raise exception 'cannot_grant_higher_permissions' using errcode = '42501';
  end if;

  if p_employee_id is not null then
    perform 1
    from boxik.employees e
    where e.id = p_employee_id
      and e.workspace_id = p_workspace_id
      and e.member_id is null
    for update;
    if not found then
      raise exception 'employee_invalid_for_invitation' using errcode = '42501';
    end if;

    if exists (
      select 1
      from boxik.workspace_invitations wi
      where wi.workspace_id = p_workspace_id
        and wi.employee_id = p_employee_id
        and wi.status = 'pending'
        and wi.expires_at > now()
    ) then
      raise exception 'employee_invitation_pending' using errcode = '23505';
    end if;

    update boxik.workspace_invitations wi
       set status = 'expired'
     where wi.workspace_id = p_workspace_id
       and wi.employee_id = p_employee_id
       and wi.status = 'pending';
  end if;

  select * into v_rec
  from boxik_private.insert_invitation_internal(
    p_workspace_id,
    p_email,
    p_role_id,
    p_expires_in_days,
    v_uid
  );

  if p_employee_id is not null then
    update boxik.workspace_invitations wi
       set employee_id = p_employee_id
     where wi.id = v_rec.invitation_id;
  end if;

  perform boxik_private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'invitation.created',
    'workspace_invitations',
    v_rec.invitation_id::text,
    null,
    jsonb_build_object(
      'role_id', v_rec.role_id,
      'role_name', v_rec.role_name,
      'email', v_rec.email,
      'expires_at', v_rec.expires_at,
      'employee_id', p_employee_id
    )
  );

  return query
  select
    v_rec.invitation_id,
    v_rec.workspace_id,
    v_rec.workspace_name,
    v_rec.role_id,
    v_rec.role_name,
    v_rec.email,
    v_rec.token,
    v_rec.expires_at;
end;
$$;

revoke execute on function boxik.create_invitation(uuid, text, uuid, integer, uuid) from public, anon;
grant execute on function boxik.create_invitation(uuid, text, uuid, integer, uuid) to authenticated;

-- Al aceptarse, la invitación vincula su ficha con la membresía si ninguna de las dos está tomada.
create or replace function boxik_private.link_employee_on_invitation_accept()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member_id uuid;
begin
  if new.employee_id is null or new.accepted_by is null then
    return null;
  end if;

  select wm.id into v_member_id
  from boxik.workspace_members wm
  where wm.workspace_id = new.workspace_id
    and wm.user_id = new.accepted_by
    and wm.status = 'active';

  if v_member_id is null or exists (
    select 1
    from boxik.employees e
    where e.workspace_id = new.workspace_id
      and e.member_id = v_member_id
  ) then
    return null;
  end if;

  update boxik.employees e
     set member_id = v_member_id
   where e.id = new.employee_id
     and e.workspace_id = new.workspace_id
     and e.member_id is null;

  if found then
    perform boxik_private.write_audit_log(
      new.workspace_id,
      new.accepted_by,
      false,
      'employee.member_linked',
      'employees',
      new.employee_id::text,
      null,
      jsonb_build_object('member_id', v_member_id, 'invitation_id', new.id)
    );
  end if;

  return null;
end;
$$;

revoke execute on function boxik_private.link_employee_on_invitation_accept() from public, anon, authenticated;

create trigger trg_workspace_invitations_link_employee
  after update of status on boxik.workspace_invitations
  for each row
  when (old.status is distinct from new.status and new.status = 'accepted')
  execute function boxik_private.link_employee_on_invitation_accept();
