-- Corrección incremental: PostgreSQL no permite FOR UPDATE junto a funciones agregadas como array_agg().
-- Bloqueamos las filas Owner con PERFORM ... FOR UPDATE OF wm y luego contamos.

create or replace function private.lock_active_owners(p_workspace_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform wm.id
  from public.workspace_members wm
  join public.roles r on r.id = wm.role_id
  where wm.workspace_id = p_workspace_id
    and wm.status = 'active'
    and r.is_system = true
    and r.key = 'owner'
  for update of wm;

  select count(*)::integer
    into v_count
  from public.workspace_members wm
  join public.roles r on r.id = wm.role_id
  where wm.workspace_id = p_workspace_id
    and wm.status = 'active'
    and r.is_system = true
    and r.key = 'owner';

  return coalesce(v_count, 0);
end;
$$;

revoke execute on function private.lock_active_owners(uuid) from public, anon, authenticated;
