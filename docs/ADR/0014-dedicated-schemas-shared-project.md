# ADR-0014: Esquemas propios y proyecto Supabase compartido

- **Estado:** Aceptada (PRAGMA, 2026-12-03)

## Contexto

PRAGMA decidió instalar Boxik en un proyecto Supabase que ya usa otra aplicación, con separación por prefijo.

## Decisión

- Objetos de API en el esquema `boxik`; funciones y tablas internas en `boxik_private`.
- En los esquemas comunes, prefijo `boxik`: trigger `boxik_on_auth_user_created`, bucket `boxik-workspace-assets`, políticas `boxik_workspace_assets_*` y Edge Function `boxik-invite-user`.
- El proyecto compartido se instala con `supabase/shared-project/boxik_baseline.sql`, no con las migraciones iniciales: esas crean objetos en `public` y cambian sus permisos por defecto.
- Las migraciones posteriores a `20261203000013` nombran siempre `boxik` o `boxik_private` y sirven para los dos casos.

## Alternativas

- **Proyecto propio:** recomendado por aislamiento; PRAGMA eligió compartir.
- **Tablas `public.boxik_*`:** obliga a renombrar tablas, funciones y llamadas.

## Consecuencias

- **Riesgo aceptado:** la `service_role` de la otra aplicación puede leer todos los datos de Boxik.
- Usuarios, configuración de Auth, SMTP, cuotas y backups son comunes. Restaurar un backup afecta a las dos aplicaciones.
- Un error en `boxik_private.handle_new_user` impediría crear usuarios también en la otra aplicación.
