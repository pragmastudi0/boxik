begin;
select plan(12);

-- 1. Toda tabla en public tiene RLS habilitado
select is(
  (
    select count(*)::int
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'boxik'
      and c.relkind = 'r'
      and not c.relrowsecurity
  ),
  0,
  'todas las tablas en public tienen RLS habilitado'
);

-- 2. Toda tabla en public tiene RLS forzado (FORCE ROW LEVEL SECURITY)
select is(
  (
    select count(*)::int
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'boxik'
      and c.relkind = 'r'
      and not c.relforcerowsecurity
  ),
  0,
  'todas las tablas en public tienen FORCE ROW LEVEL SECURITY'
);

-- 3. anon no posee privilegios de tabla en public
select is(
  (
    select count(*)::int
    from information_schema.table_privileges
    where table_schema = 'boxik'
      and grantee = 'anon'
  ),
  0,
  'anon tiene 0 privilegios sobre tablas en public'
);

-- 4. PUBLIC no posee privilegios de tabla en public
select is(
  (
    select count(*)::int
    from information_schema.table_privileges
    where table_schema = 'boxik'
      and grantee = 'PUBLIC'
  ),
  0,
  'PUBLIC tiene 0 privilegios sobre tablas en public'
);

-- 5. Todas las funciones SECURITY DEFINER en public y private fijan search_path vacío
select is(
  (
    select count(*)::int
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('boxik', 'boxik_private')
      and p.prosecdef = true
      and not ('search_path=""' = any(coalesce(p.proconfig, array[]::text[])))
  ),
  0,
  'todas las funciones SECURITY DEFINER fijan search_path vacío'
);

-- 6. token_hash no es seleccionable por authenticated (protección por columna)
select ok(
  not has_column_privilege('authenticated', 'boxik.workspace_invitations', 'token_hash', 'SELECT'),
  'authenticated no puede leer workspace_invitations.token_hash'
);

-- 7. Funciones privadas de aserción y auditoría no son ejecutables por authenticated
select ok(
  not has_function_privilege('authenticated', 'boxik_private.assert_permission(uuid, text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'boxik_private.assert_platform_admin()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'boxik_private.write_audit_log(uuid, uuid, boolean, text, text, text, jsonb, jsonb, jsonb)', 'EXECUTE'),
  'authenticated no puede invocar funciones internas de private'
);

-- 8 y 9. audit_logs es estrictamente append-only (ni postgres/trigger permite UPDATE/DELETE)
insert into boxik.audit_logs (action, entity_type, entity_id)
values ('test.event', 'test', '1');

select throws_ok(
  $$ update boxik.audit_logs set action = 'tampered' where action = 'test.event' $$,
  '42501',
  'audit_logs is append-only',
  'audit_logs rechaza UPDATE'
);

select throws_ok(
  $$ delete from boxik.audit_logs where action = 'test.event' $$,
  '42501',
  'audit_logs is append-only',
  'audit_logs rechaza DELETE'
);

-- 10 y 11. roles de sistema son inmutables
select throws_ok(
  $$ update boxik.roles set name = 'Hack' where id = '10000000-0000-4000-8000-000000000001' $$,
  '42501',
  'system roles are immutable',
  'roles de sistema rechazan UPDATE'
);

select throws_ok(
  $$ delete from boxik.roles where id = '10000000-0000-4000-8000-000000000001' $$,
  '42501',
  'system roles are immutable',
  'roles de sistema rechazan DELETE'
);

-- 12. Bucket privado boxik-workspace-assets existe y es privado
select ok(
  exists (
    select 1 from storage.buckets
    where id = 'boxik-workspace-assets' and public = false
  ),
  'bucket privado boxik-workspace-assets configurado con public = false'
);

select * from finish();
rollback;
