# ADR-0008: Separación de SUPERADMIN y entrada independiente de plataforma

- **Estado:** Aceptado
- **Fecha:** 2026-12-02

## Contexto

PRAGMA necesita un panel independiente para administrar organizaciones, workspaces, planes, entitlements y métricas globales sin que un administrador de workspace pueda escalar hacia privilegios de plataforma, y sin mezclar roles de plataforma con roles operativos de lavadero.

## Decisión

1. Modelar los administradores de plataforma en una tabla separada `public.platform_admins` sin políticas de escritura para el rol `authenticated`; solo se modifica mediante RPC restringida a un SUPERADMIN vigente (y MFA si se aprueba **D-07**), o SQL directo.
2. Separar el punto de entrada frontend en `platform.html` (exclusivo para SUPERADMIN, excluido de la PWA pública de workspaces) para permitir despliegue en subdominio dedicado o restricciones de red futuras.
3. No otorgar a SUPERADMIN lectura directa sobre tablas de negocio (`customers`, `payments`, `appointments`); las métricas globales se obtienen mediante RPC agregadas (`platform_metrics`).

## Alternativas evaluadas

1. **Flag `is_superadmin` en `user_profiles`:** riesgoso si una política `UPDATE` de perfil olvida proteger esa columna.
2. **Ruta `/admin` dentro del mismo bundle SPA:** expone código del panel administrativo a cualquier usuario final.
3. **Tabla `platform_admins` aislada + entrada `platform.html` + RPC agregadas (elegida):** defensa en profundidad en base y en frontend, respeta privacidad de datos de cada lavadero.

## Consecuencias

- **Positivas:** imposible que un Owner o Admin de workspace se convierta en SUPERADMIN; menor superficie de ataque; separación clara para cumplimiento de privacidad.
- **Negativas / riesgos:** requiere mantener dos entrypoints de Vite (`index.html` y `platform.html`) compartiendo `shared/`.
