# Registros de decisiones de arquitectura (ADR) — Boxik

| ID | Título | Estado | Fecha |
|---|---|---|---|
| [ADR-0001](0001-vite-react-spa.md) | Stack frontend: Vite + React SPA con TypeScript estricto | Aceptado | 2026-12-02 |
| [ADR-0002](0002-shared-schema-multitenancy.md) | Multi-tenancy con esquema compartido y RLS | Aceptado | 2026-12-02 |
| [ADR-0003](0003-db-resolved-authorization.md) | Autorización resuelta en PostgreSQL en cada consulta | Aceptado | 2026-12-02 |
| [ADR-0004](0004-money-minor-units.md) | Representación monetaria en unidades menores (`bigint`) | Aceptado | 2026-12-02 |
| [ADR-0005](0005-composite-tenant-foreign-keys.md) | Claves foráneas compuestas `(workspace_id, id)` | Aceptado | 2026-12-02 |
| [ADR-0006](0006-append-only-finance.md) | Registros financieros de solo inserción con anulación controlada | Aceptado | 2026-12-02 |
| [ADR-0007](0007-pwa-offline-scope.md) | Alcance offline de la PWA limitado a la shell estática | Aceptado | 2026-12-02 |
| [ADR-0008](0008-platform-admin-separation.md) | Separación de SUPERADMIN y entrada independiente de plataforma | Aceptado | 2026-12-02 |
| [ADR-0009](0009-session-token-storage.md) | Almacenamiento de tokens de sesión en SPA (`supabase-js` vs BFF) | Aceptado (D-04) | 2026-12-02 |
| [ADR-0010](0010-plate-phone-normalization.md) | Normalización de patentes argentinas y teléfonos E.164 | Aceptado | 2026-12-02 |
| [ADR-0011](0011-appointment-overlap-exclusion.md) | Prevención de superposiciones con `EXCLUDE USING gist` | Aceptado | 2026-12-02 |
| [ADR-0012](0012-business-logic-placement.md) | Ubicación de lógica de negocio: RPC PostgreSQL vs PostgREST vs Edge | Aceptado | 2026-12-02 |
| [ADR-0013](0013-prototype-handling.md) | Manejo del prototipo Next.js previo al iniciar la Fase 1 | Aceptado (D-01) | 2026-12-02 |
| [ADR-0014](0014-dedicated-schemas-shared-project.md) | Esquemas propios y proyecto Supabase compartido | Aceptado | 2026-12-03 |
