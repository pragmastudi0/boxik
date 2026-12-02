# ADR-0003: Autorización resuelta en PostgreSQL en cada consulta

- **Estado:** Aceptado
- **Fecha:** 2026-12-02

## Contexto

Un usuario puede pertenecer a múltiples workspaces con distintos roles, los roles tienen permisos granulares y un administrador puede revocar un acceso o suspender un workspace en cualquier momento.

## Decisión

Resolver membresía activa, estado del workspace, permisos del rol y entitlements del módulo **en PostgreSQL en cada consulta y RPC** mediante funciones `STABLE SECURITY DEFINER` en el esquema `private` (`private.workspaces_with_permission`, `private.has_permission`, `private.assert_permission`). El JWT de Supabase Auth solo provee identidad (`auth.uid()`) y nivel de autenticación (`aal`).

## Alternativas evaluadas

1. **Almacenar `workspace_id` y rol en `app_metadata` del JWT:** evita un join en cada consulta, pero deja una ventana de vulnerabilidad hasta que expira el token (hasta 1 hora) tras una revocación o suspensión, y no escala limpiamente para usuarios en múltiples workspaces.
2. **Validar solo en frontend / Edge Functions:** inseguro para acceso directo a PostgREST (`supabase-js`).
3. **Resolución en base de datos en tiempo real (elegida):** corte inmediato al revocar un miembro o suspender un espacio; soporta múltiples workspaces por usuario sin mezclar permisos.

## Consecuencias

- **Positivas:** revocación efectiva de inmediato; imposibilidad de escalar privilegios manipulando el cliente; soporta entitlements en el mismo punto.
- **Negativas / riesgos:** requiere índices adecuados en `workspace_members`, `role_permissions` y `workspace_id`, y el patrón `workspace_id in (select private.workspaces_with_permission(...))` para evaluarse una vez por sentencia y no por fila.
