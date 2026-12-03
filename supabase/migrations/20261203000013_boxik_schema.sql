-- Esquemas propios: public -> boxik y private -> boxik_private (ADR-0014).
-- Permite convivir con otras aplicaciones en un mismo proyecto Supabase.
-- Tablas, índices, políticas, triggers, vistas y permisos se mueven con su OID; los cuerpos de las
-- funciones son texto y se reescriben. No modifica datos.

create schema boxik;
revoke all on schema boxik from public;
grant usage on schema boxik to anon, authenticated, service_role;
alter schema private rename to boxik_private;

set local check_function_bodies = off;

do $$
declare
  r record;
begin
  for r in
    select c.relname, c.relkind
    from pg_catalog.pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v')
      and not exists (select 1 from pg_catalog.pg_depend d where d.objid = c.oid and d.deptype = 'e')
    order by c.relkind
  loop
    execute format('alter %s public.%I set schema boxik', case r.relkind when 'v' then 'view' else 'table' end, r.relname);
  end loop;

  for r in
    select p.oid::regprocedure as sig
    from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and not exists (select 1 from pg_catalog.pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('alter function %s set schema boxik', r.sig);
  end loop;

  for r in
    select pg_catalog.pg_get_functiondef(p.oid) as def
    from pg_catalog.pg_proc p
    where p.pronamespace in ('boxik'::regnamespace, 'boxik_private'::regnamespace)
      and p.prosrc ~ '\m(public|private)\.'
  loop
    execute regexp_replace(
      regexp_replace(r.def, '\mpublic\.', 'boxik.', 'g'),
      '\mprivate\.', 'boxik_private.', 'g'
    );
  end loop;

  if exists (
    select 1 from pg_catalog.pg_proc p
    where p.pronamespace in ('boxik'::regnamespace, 'boxik_private'::regnamespace)
      and p.prosrc ~ '\m(public|private)\.'
  ) then
    raise exception 'quedaron funciones con referencias a los esquemas anteriores';
  end if;
end;
$$;

-- Objetos en esquemas compartidos de Supabase: llevan prefijo
drop trigger on_auth_user_created on auth.users;
create trigger boxik_on_auth_user_created
  after insert or update of email on auth.users
  for each row execute function boxik_private.handle_new_user();

do $$
begin
  if exists (select 1 from storage.objects where bucket_id = 'workspace-assets') then
    raise exception 'hay archivos en workspace-assets: movelos a boxik-workspace-assets antes de migrar';
  end if;
end;
$$;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
select 'boxik-workspace-assets', 'boxik-workspace-assets', public, file_size_limit, allowed_mime_types
from storage.buckets where id = 'workspace-assets';

drop policy workspace_assets_select on storage.objects;
drop policy workspace_assets_insert on storage.objects;
drop policy workspace_assets_update on storage.objects;
drop policy workspace_assets_delete on storage.objects;

create policy boxik_workspace_assets_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'boxik-workspace-assets'
    and (storage.foldername(name))[1] in (
      select w.id::text from boxik_private.workspaces_with_permission('workspace.read') as w(id)
    )
  );
create policy boxik_workspace_assets_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'boxik-workspace-assets'
    and (storage.foldername(name))[1] in (
      select w.id::text from boxik_private.workspaces_with_permission('workspace.settings.manage') as w(id)
    )
  );
create policy boxik_workspace_assets_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'boxik-workspace-assets'
    and (storage.foldername(name))[1] in (
      select w.id::text from boxik_private.workspaces_with_permission('workspace.settings.manage') as w(id)
    )
  )
  with check (
    bucket_id = 'boxik-workspace-assets'
    and (storage.foldername(name))[1] in (
      select w.id::text from boxik_private.workspaces_with_permission('workspace.settings.manage') as w(id)
    )
  );
create policy boxik_workspace_assets_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'boxik-workspace-assets'
    and (storage.foldername(name))[1] in (
      select w.id::text from boxik_private.workspaces_with_permission('workspace.settings.manage') as w(id)
    )
  );
