# Changelog — Boxik

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

## [Sin publicar]

### Fase 0 — Discovery y arquitectura (2026-12-02)

#### Agregado
- Documentación fundacional completa en `/docs`:
  - `README.md`, `PRODUCT_OVERVIEW.md`, `REQUIREMENTS.md`
  - `ARCHITECTURE.md`, `MULTI_TENANCY.md`, `DATABASE.md`, `ERD.md`
  - `RBAC.md`, `RLS_POLICIES.md`, `SECURITY.md`
  - `PWA.md`, `TESTING.md`, `LOCAL_DEVELOPMENT.md`, `ENVIRONMENT_VARIABLES.md`
  - `DEPLOYMENT.md`, `BACKUP_AND_RECOVERY.md`, `ROADMAP.md`, `CHANGELOG.md`
  - 13 registros de decisión de arquitectura en `/docs/ADR/` (`0001` a `0013`)
  - Informe de cierre de fase y criterios de aceptación de Fase 1 en `/docs/phases/PHASE_0_REPORT.md`

#### Relevado
- Se documentó la existencia de un prototipo previo en Next.js 16 en la raíz del directorio y su plan de archivo/reemplazo limpio al iniciar la Fase 1 ([ADR-0013](ADR/0013-prototype-handling.md)).
- Se identificaron contradicciones, riesgos técnicos y 10 decisiones pendientes para aprobación antes de avanzar a la Fase 1.
