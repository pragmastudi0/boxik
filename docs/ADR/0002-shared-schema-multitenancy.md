# ADR-0002: Multi-tenancy con esquema compartido y Row Level Security

- **Estado:** Aceptado
- **Fecha:** 2026-12-02

## Contexto

Boxik debe comercializarse a múltiples organizaciones y workspaces sobre una única infraestructura compartida, garantizando aislamiento estricto de datos y permitiendo escalar sin duplicar instalaciones ni bases de datos.

## Decisión

Utilizar un **único esquema PostgreSQL (`public`) compartido** donde toda tabla perteneciente a un lavadero contiene `workspace_id uuid not null`, con **Row Level Security (RLS) habilitado y forzado (`FORCE ROW LEVEL SECURITY`)** en todas las tablas de negocio.

## Alternativas evaluadas

1. **Base de datos por cliente:** aislamiento físico máximo, pero inviable operacionalmente al escalar (migraciones × N, pools de conexiones, costos).
2. **Esquema PostgreSQL por cliente:** complica PostgREST, la generación de tipos y las migraciones incrementales al crecer el número de tenants.
3. **Esquema compartido + `workspace_id` + RLS (elegida):** soporte nativo en Supabase, una sola cadena de migraciones reproducibles, respaldos unificados y costo marginal cercano a cero por workspace nuevo.

## Consecuencias

- **Positivas:** incorporación instantánea de nuevos workspaces sin cambios de infraestructura; mantenimiento unificado; pruebas automatizables con pgTAP.
- **Negativas / riesgos:** un olvido de RLS o una política mal escrita puede exponer datos entre tenants. Se mitiga con pruebas de catálogo en pgTAP, FK compuestas ([ADR-0005](0005-composite-tenant-foreign-keys.md)) y matriz obligatoria de aislamiento entre Org A y Org B en cada fase.
