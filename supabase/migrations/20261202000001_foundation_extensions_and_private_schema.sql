-- Migración fundacional de Boxik (Fase 1)
-- Extensiones, esquema privado, endurecimiento de privilegios y funciones base seguras.

-- 1. Extensiones necesarias en esquema extensions (o public si no existe)
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;
create extension if not exists btree_gist with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists pgtap with schema extensions;

-- 2. Esquema private (no expuesto por PostgREST)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated, service_role;

-- 3. Endurecer privilegios por defecto en public para evitar exposición implícita
alter default privileges in schema public revoke all on tables from public, anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;
alter default privileges in schema public revoke all on sequences from public, anon, authenticated;

alter default privileges in schema private revoke all on tables from public, anon, authenticated;
alter default privileges in schema private revoke all on functions from public, anon, authenticated;
alter default privileges in schema private revoke all on sequences from public, anon, authenticated;

-- 4. Funciones fundacionales seguras (search_path vacío)
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.prevent_workspace_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.workspace_id is distinct from old.workspace_id then
    raise exception 'workspace_id is immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function private.normalize_plate(p_raw text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(regexp_replace(upper(coalesce(p_raw, '')), '[^A-Z0-9]', '', 'g'), '')
$$;

create or replace function private.validate_plate(p_normalized text, p_format text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p_format
    when 'unplated' then p_normalized is null
    when 'mercosur_car' then p_normalized ~ '^[A-Z]{2}[0-9]{3}[A-Z]{2}$'
    when 'mercosur_moto' then p_normalized ~ '^[A-Z][0-9]{3}[A-Z]{3}$'
    when 'old_1995' then p_normalized ~ '^[A-Z]{3}[0-9]{3}$'
    when 'other_foreign' then p_normalized ~ '^[A-Z0-9]{4,12}$'
    else false
  end
$$;

revoke execute on function private.set_updated_at() from public, anon, authenticated;
revoke execute on function private.prevent_workspace_change() from public, anon, authenticated;
revoke execute on function private.normalize_plate(text) from public, anon;
revoke execute on function private.validate_plate(text, text) from public, anon;
grant execute on function private.normalize_plate(text) to authenticated;
grant execute on function private.validate_plate(text, text) to authenticated;
