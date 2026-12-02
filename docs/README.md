# Documentación de Boxik

Boxik es la plataforma SaaS multi-workspace de PRAGMA Studio para la gestión integral de lavaderos de vehículos.

> **Estado del proyecto:** FASES 0, 1 y 2 completadas. A la espera de aprobación explícita para iniciar la FASE 3.
> La fundación PWA (Fase 1) y el núcleo multi-workspace, Auth, RBAC, RLS, auditoría y consola SUPERADMIN (Fase 2) están implementados y verificados en local; los módulos operativos (Fases 3 a 7) permanecen sin implementar hasta su fase correspondiente.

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
| 2 | Multi-workspace, autenticación, RBAC y RLS | ✅ Completada — pendiente de aprobación |
| 3 | Clientes, vehículos, servicios y agenda | ⏳ Bloqueada hasta aprobación de Fase 2 |
| 4 | Empleados y trabajos | — |
| 5 | Caja y finanzas | — |
| 6 | CRM y WhatsApp | — |
| 7 | Dashboard e indicadores | — |
| 8 | Experiencia final, PWA y auditoría | — |
| 9 | Documentación y revisión integral | — |
| 10 | Repositorio GitHub y primer push a main | — |

## Convenciones de la documentación

- Idioma: español rioplatense, voseo.
- Los identificadores técnicos (tablas, columnas, funciones, permisos) se escriben en inglés y en `snake_case`.
- Cada decisión con impacto de largo plazo tiene un ADR.
- Toda afirmación del tipo "está implementado" debe estar respaldada por código y pruebas. Hasta la Fase 1, todo es diseño.
