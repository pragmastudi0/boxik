# Documentación de Boxik

Boxik es la plataforma SaaS multi-workspace de PRAGMA Studio para la gestión integral de lavaderos de vehículos.

> **Estado del proyecto:** FASES 0 a 9 completadas y verificadas en entorno local.
> Todo el núcleo multi-workspace, autenticación, RBAC, RLS, operación integral (clientes, vehículos, servicios, sucursal D-05, boxes/horarios/agenda, empleados y trabajos acotados D-08, caja/finanzas inmutables, CRM, WhatsApp `wa.me`, Dashboard con Recharts, auditoría, exportación D-06 y consola SUPERADMIN D-07/D-09/D-10) está implementado y probado en local. Resta únicamente la Fase 10 (creación del repositorio privado en GitHub y primer push a `main` tras confirmación explícita del nombre).

## Cómo leer esta documentación

| Si querés… | Leé |
|---|---|
| Entender el producto | [PRODUCT_OVERVIEW.md](PRODUCT_OVERVIEW.md) |
| Ver qué se va a construir y con qué criterios | [REQUIREMENTS.md](REQUIREMENTS.md) |
| Entender la arquitectura técnica | [ARCHITECTURE.md](ARCHITECTURE.md) |
| Entender el aislamiento entre empresas | [MULTI_TENANCY.md](MULTI_TENANCY.md) |
| Ver el modelo de datos | [DATABASE.md](DATABASE.md) · [ERD.md](ERD.md) |
| Ver roles y permisos | [RBAC.md](RBAC.md) |
| Ver las políticas de Row Level Security | [RLS_POLICIES.md](RLS_POLICIES.md) |
| Revisar la estrategia de seguridad | [SECURITY.md](SECURITY.md) |
| Revisar la estrategia PWA | [PWA.md](PWA.md) |
| Revisar la estrategia de pruebas | [TESTING.md](TESTING.md) |
| Levantar el proyecto localmente | [LOCAL_DEVELOPMENT.md](LOCAL_DEVELOPMENT.md) |
| Configurar variables de entorno | [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md) |
| Planificar despliegues (futuro) | [DEPLOYMENT.md](DEPLOYMENT.md) |
| Respaldos y recuperación | [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md) |
| Ver el plan por fases | [ROADMAP.md](ROADMAP.md) |
| Ver el historial de cambios | [CHANGELOG.md](CHANGELOG.md) |
| Ver decisiones de arquitectura | [ADR/](ADR/README.md) |
| Ver informes de fase | [phases/](phases/) |

## Estado por fase

| Fase | Nombre | Estado |
|---|---|---|
| 0 | Discovery y arquitectura | ✅ Completada y aprobada |
| 1 | Fundación local y PWA | ✅ Completada y aprobada |
| 2 | Multi-workspace, autenticación, RBAC y RLS | ✅ Completada y aprobada |
| 3 | Clientes, vehículos, servicios y agenda | ✅ Completada ([PHASE_3_REPORT](phases/PHASE_3_REPORT.md)) |
| 4 | Empleados y trabajos | ✅ Completada ([PHASE_4_REPORT](phases/PHASE_4_REPORT.md)) |
| 5 | Caja y finanzas | ✅ Completada ([PHASE_5_REPORT](phases/PHASE_5_REPORT.md)) |
| 6 | CRM y WhatsApp | ✅ Completada ([PHASE_6_REPORT](phases/PHASE_6_REPORT.md)) |
| 7 | Dashboard e indicadores | ✅ Completada ([PHASE_7_REPORT](phases/PHASE_7_REPORT.md)) |
| 8 | Experiencia final, PWA y auditoría | ✅ Completada ([PHASE_8_REPORT](phases/PHASE_8_REPORT.md)) |
| 9 | Documentación y revisión integral | ✅ Completada ([PHASE_9_REPORT](phases/PHASE_9_REPORT.md)) |
| 10 | Repositorio GitHub y primer push a `main` | ⏳ Esperando confirmación del nombre del repositorio |

## Convenciones de la documentación

- Idioma: español rioplatense, voseo.
- Los identificadores técnicos (tablas, columnas, funciones, permisos) se escriben en inglés y en `snake_case`.
- Cada decisión con impacto de largo plazo tiene un ADR.
- Toda afirmación del tipo "está implementado" está respaldada por código, migraciones versionadas y pruebas ejecutadas en local.
