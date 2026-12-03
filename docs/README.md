# Documentación de Boxik

Boxik es la plataforma SaaS multi-workspace de PRAGMA Studio para la gestión integral de lavaderos de vehículos.

> **Estado:** la versión 1 está implementada en local y no está desplegada. El único informe de estado vigente es [PROJECT_STATUS.md](PROJECT_STATUS.md).

## Cómo leer esta documentación

| Si querés… | Leé |
|---|---|
| **Saber qué está hecho y qué falta** | [PROJECT_STATUS.md](PROJECT_STATUS.md) |
| **Aprender a usar Boxik** | [MANUAL_DE_USUARIO.md](MANUAL_DE_USUARIO.md) |
| Trabajar en el código (personas o agentes) | [AGENTS.md](../AGENTS.md) |
| Entender el producto | [PRODUCT_OVERVIEW.md](PRODUCT_OVERVIEW.md) |
| Ver los requisitos | [REQUIREMENTS.md](REQUIREMENTS.md) |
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
| Ver informes de fase (históricos) | [phases/](phases/) |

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
| 10 | Repositorio GitHub | A cargo de PRAGMA: `cf88974` está en `origin` (repositorio público) |
| Cierre v1 | Verificación contra requisitos | ✅ Implementado en local ([PROJECT_STATUS](PROJECT_STATUS.md)) |

## Convenciones de la documentación

- Idioma: español rioplatense, voseo.
- Los identificadores técnicos (tablas, columnas, funciones, permisos) se escriben en inglés y en `snake_case`.
- Cada decisión con impacto de largo plazo tiene un ADR.
- Toda afirmación del tipo "está implementado" está respaldada por código, migraciones versionadas y pruebas ejecutadas en local.
