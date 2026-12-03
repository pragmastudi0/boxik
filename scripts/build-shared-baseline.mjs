/**
 * Genera supabase/shared-project/boxik_baseline.sql a partir de una base con las
 * migraciones aplicadas y SIN seed (supabase db reset --no-seed en un stack descartable).
 * Uso: node scripts/build-shared-baseline.mjs <contenedor-postgres>
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const container = process.argv[2];
if (!container) {
  console.error(
    "Uso: node scripts/build-shared-baseline.mjs <contenedor-postgres>",
  );
  process.exit(1);
}
const run = (...args) =>
  execFileSync("docker", ["exec", container, ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
  });

const users = run(
  "psql",
  "-U",
  "postgres",
  "-Atc",
  "select count(*) from auth.users",
).trim();
const workspaces = run(
  "psql",
  "-U",
  "postgres",
  "-Atc",
  "select count(*) from boxik.workspaces",
).trim();
if (users !== "0" || workspaces !== "0") {
  console.error("La base tiene usuarios o espacios: regenerala sin seed.");
  process.exit(1);
}

const dump = run(
  "pg_dump",
  "-U",
  "postgres",
  "--column-inserts",
  "--no-owner",
  "--schema=boxik",
  "--schema=boxik_private",
  "postgres",
)
  .replace(/^\\(un)?restrict.*\n/gm, "")
  .replace(/^SET transaction_timeout.*\n/gm, "")
  .replace(/^SET (\w+) = /gm, "SET LOCAL $1 = ")
  .replace(
    "set_config('search_path', '', false)",
    "set_config('search_path', '', true)",
  )
  .replace(/\n--\n-- (Name|Data for Name|TOC)[^\n]*\n--\n/g, "\n")
  .replace(/\n{3,}/g, "\n\n")
  .trim();

const migration = fs.readFileSync(
  "supabase/migrations/20261203000013_boxik_schema.sql",
  "utf8",
);
const storagePolicies = migration
  .slice(migration.indexOf("create policy boxik_workspace_assets_select"))
  .trim();

fs.mkdirSync("supabase/shared-project", { recursive: true });
fs.writeFileSync(
  "supabase/shared-project/boxik_baseline.sql",
  `-- GENERADO con scripts/build-shared-baseline.mjs: no editar a mano.
-- Instalación inicial de Boxik en un proyecto Supabase COMPARTIDO con otras aplicaciones.
-- Equivale a las migraciones hasta 20261203000013, pero crea todo directamente en boxik y
-- boxik_private: no toca public ni sus permisos por defecto. Una sola transacción.
begin;

do $$
begin
  if exists (select 1 from pg_namespace where nspname in ('boxik', 'boxik_private')) then
    raise exception 'Boxik ya está instalado en esta base';
  end if;
end;
$$;

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;
create extension if not exists btree_gist with schema extensions;
create extension if not exists pg_trgm with schema extensions;

${dump}

-- Objetos en esquemas compartidos de Supabase
create trigger boxik_on_auth_user_created
  after insert or update of email on auth.users
  for each row execute function boxik_private.handle_new_user();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('boxik-workspace-assets', 'boxik-workspace-assets', false, 2097152,
  array['image/png', 'image/jpeg', 'image/webp']);

${storagePolicies}

commit;
`,
);
console.log("supabase/shared-project/boxik_baseline.sql generado.");
