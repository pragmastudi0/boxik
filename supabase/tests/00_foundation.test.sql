begin;
select plan(12);

-- 1. Extensiones instaladas
select has_extension('extensions', 'pgcrypto', 'pgcrypto instalada');
select has_extension('extensions', 'citext', 'citext instalada');
select has_extension('extensions', 'btree_gist', 'btree_gist instalada');
select has_extension('extensions', 'pg_trgm', 'pg_trgm instalada');
select has_extension('extensions', 'pgtap', 'pgtap instalada');

-- 2. Esquema private existe y anon no tiene acceso
select has_schema('boxik_private', 'esquema boxik_private existe');
select ok(
  not has_schema_privilege('anon', 'boxik_private', 'USAGE'),
  'anon no tiene USAGE en boxik_private'
);
select ok(
  not has_schema_privilege('public', 'boxik_private', 'CREATE'),
  'public no tiene CREATE en boxik_private'
);

-- 3. Funciones de normalización y validación de patentes
select is(
  boxik_private.normalize_plate(' ab-123 cd '),
  'AB123CD',
  'normalize_plate normaliza mayúsculas y quita separadores'
);
select ok(
  boxik_private.validate_plate('AB123CD', 'mercosur_car'),
  'validate_plate acepta Mercosur auto'
);
select ok(
  boxik_private.validate_plate(null, 'unplated') and not boxik_private.validate_plate('AB123CD', 'unplated'),
  'validate_plate exige null en unplated'
);

-- 4. Ninguna tabla en public sin RLS habilitado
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
  'todas las tablas en boxik tienen RLS habilitado'
);

select * from finish();
rollback;
