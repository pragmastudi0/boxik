# Estado del proyecto — Boxik

Fecha: 2026-12-04. Es el único informe de estado vigente. Los de `phases/` son históricos.

## 1. Estado real

**La versión 1 está implementada en local y sus suites pasan. No está lista para producción** hasta completar la [sección 9](#9-requisitos-para-producción) y resolver los [pendientes](#8-decisiones).

- Los informes de las fases 0–9 daban todo por terminado. Al contrastarlos con el código aparecieron funciones faltantes y errores; los del alcance original se resolvieron en esta sesión.
- Los cambios están en la rama `feat/cierre-v1-decisiones-d11-d16`, a integrar por PR sobre `main` (`cf88974`).
- Las migraciones `20261203000006` a `20261203000012` se aplicaron a la base local de forma incremental, sin reset y sin cambios en la cantidad de registros ni en los importes.

- **Producción (2026-12-03):** base instalada en el proyecto compartido (ADR-0014), `boxik-invite-user` desplegada y app en `https://boxik-saas.vercel.app`. SUPERADMIN con MFA.
- **Pendiente de publicar:** corrección de los enlaces de invitación y plantillas de correo (rama `feat/correos-marca`). Hasta entonces, una persona nueva no puede activar su cuenta desde el correo.
- La base local de trabajo puede no tener la migración `20261203000013`: verificalo antes de usarla.
- **Onboarding y alta rápida en el turno (rama `feat/onboarding`, PR #5):** migraciones `20261203000014` y `20261203000015` aplicadas y probadas solo en un stack descartable. **No están aplicadas** en la base local de trabajo ni en producción.
- **Equipo unificado, puesto = rol (2026-12-08, PR #6):** en producción la migración `20261203000016`, `boxik-invite-user` (versión 2) y el frontend. La base local de trabajo sigue sin las migraciones 13 a 16.

## 2. Inventario de módulos

| Módulo | Ruta | Estado |
|---|---|---|
| Acceso, perfil y selector de espacios | `/login`, `/perfil`, `/espacios` | COMPLETO |
| Panel | `/w/:slug` | COMPLETO |
| Agenda | `/agenda` | COMPLETO. Alta rápida de cliente y vehículo dentro del turno: en local, sin publicar |
| Mis trabajos (Operador) | `/trabajos` | COMPLETO |
| Clientes · Vehículos · Servicios | `/clientes`, `/vehiculos`, `/servicios` | COMPLETO |
| Caja y finanzas | `/caja` | COMPLETO |
| CRM y WhatsApp manual | `/crm` | COMPLETO |
| Equipo (personal, accesos y roles) | `/equipo` (`/personal` redirige) | COMPLETO |
| Configuración | `/configuracion` | COMPLETO |
| Auditoría | Sin pantalla (2026-12-08, por pedido de PRAGMA) | Se registra en `audit_logs`; limpieza por retención implementada y desactivada (D-16) |
| Consola SUPERADMIN | `/platform.html` | COMPLETO |
| PWA | — | Implementada; falta verificar en dispositivos físicos. Sin pantalla de diagnóstico «PWA y red» desde el 2026-12-08 |
| Onboarding y ayuda | `/w/:slug/ayuda`, bienvenida, recorridos y puesta en marcha en el Panel | COMPLETO en local; sin publicar |

## 3. Matriz de cumplimiento

Requisitos de [REQUIREMENTS.md](REQUIREMENTS.md).

| Grupo | Estado | Observación |
|---|---|---|
| FR-PLT-01 a 10 | COMPLETO | FR-PLT-09: usuarios por workspace como cantidad, sin datos personales (D-09) |
| FR-CLI-01 a 05 | COMPLETO | Anonimización integral (D-14) |
| FR-VEH-01 a 05 | COMPLETO | |
| FR-SRV-01 a 05 | COMPLETO | |
| FR-AGD-01 a 07 | COMPLETO | Fuera de horario: excepción autorizada (D-11) |
| FR-EMP-01 a 05 | COMPLETO | |
| FR-FIN-01 a 10 | COMPLETO | |
| FR-CRM-01 a 05, FR-WA-01 a 04 | COMPLETO | |
| FR-DSH-01 a 04, FR-CFG-01 a 05 | COMPLETO | |
| NFR-SEC-01 a 14 | COMPLETO | 43 de 43 tablas con RLS forzado |
| NFR-UX-01, 02, 04, 05, 06 | COMPLETO | Responsive probado en 3 anchos (390, 1024 y 1440 px); 320 px no se probó |
| NFR-UX-03 (WCAG AA) | PARCIAL | Implementado; sin auditoría formal de accesibilidad en esta sesión |
| NFR-PERF-01 (S) | PARCIAL | Carga inicial de 259 kB gzip; el objetivo es 250 |
| NFR-PERF-02 (S) | PARCIAL | Sin medición |
| NFR-PERF-03 | COMPLETO | |
| NFR-PWA-01 | PARCIAL | Falta instalar en Android e iOS reales |
| NFR-PWA-02 a 04, NFR-I18N-01, NFR-OPS-01 y 02 | COMPLETO | |
| WhatsApp API, facturación, cobro de suscripciones, reservas públicas, escritura offline, sucursales múltiples, multi-moneda | FUERA DEL ALCANCE V1 | No se desarrolló nada |

"Completo" significa implementado y revisado en código. La cobertura automática es por grupo, no por cada ID ([TESTING](TESTING.md#trazabilidad)).

## 4. Pendientes detectadas y completadas en la sesión

| Requisito | Faltaba | Ahora |
|---|---|---|
| FR-AGD-02, 03, 06 | Editar turnos, usar la disponibilidad al reservar, cargar feriados, ver el historial | Implementado |
| FR-EMP-02 | Registrar quién recibió y entregó, no solo quién trabajó | Implementado |
| FR-FIN-03, 04, 05, 06 | Administrar medios y categorías, vincular la devolución al cobro, anular movimientos internos | Implementado |
| FR-CRM-01, 02 | Cuarto período, próximo seguimiento, último contacto, servicios frecuentes, fidelización | Implementado |
| FR-WA-03 | WhatsApp desde el turno | Implementado |
| FR-PLT-08, 10 | Gestionar planes; editar roles personalizados; aplicar límites del plan | Implementado |
| FR-VEH-05 | Historial por vehículo | Implementado |
| FR-CLI-02, 04 | Alta y última visita; duplicados consultados en el servidor | Implementado |
| FR-DSH-02, 03 | Gráficos de productividad y clientes; selector de fecha | Implementado |
| FR-CFG-01, 02 | Logo, color aplicado, renombrar boxes | Implementado |
| ADR-0009 | La CSP estaba documentada y no existía | Inyectada en el build y probada |

## 5. Errores corregidos

- **Deadlock al reservar a la vez el mismo box** (`40P01`). Lo encontró una prueba existente y se corrigió en la base.
- Un cobro con devoluciones se podía anular y descuadraba la caja.
- Las estadísticas del cliente contaban turnos que no eran visitas.
- FK compuestas con `set null` que habrían intentado anular `workspace_id`.
- Fechas en la zona horaria del navegador en lugar de la del lavadero.
- Listados truncados a 1000 filas y búsquedas solo sobre lo ya cargado.

## 6. Documentación

- **Nuevos:** `AGENTS.md`, `CLAUDE.md`, [manual](MANUAL_DE_USUARIO.md) y este informe. No había `GEMINI.md`.
- **Corregidos contra el código:** README, índice, PRODUCT_OVERVIEW, REQUIREMENTS, ARCHITECTURE, DATABASE, ERD, MULTI_TENANCY, RBAC, RLS_POLICIES, SECURITY, TESTING, LOCAL_DEVELOPMENT, ENVIRONMENT_VARIABLES, DEPLOYMENT, ROADMAP y CHANGELOG.
- **Revisados sin cambios:** PWA y BACKUP_AND_RECOVERY. ADR e informes de fase no se editaron.
- **Ediciones ajenas:** a las 10:24 un proceso externo a esta sesión duplicó líneas en README, ROADMAP y `PHASE_3_REPORT`. README y ROADMAP quedaron consolidados. `PHASE_3_REPORT` conserva las líneas duplicadas sin commitear: revisalas con `git diff docs/phases/PHASE_3_REPORT.md`.

## 7. Resultados de pruebas

Las suites que escriben corrieron en un **stack descartable** (`boxik_tmp`, puertos 5542x), reconstruido desde cero con las 18 migraciones y el seed, con el mismo código del repositorio.

| Comando | Dónde | Resultado |
|---|---|---|
| `npm run format:check` | Repo | ✅ |
| `npm run lint` | Repo | ✅ 0 errores |
| `npm run typecheck` | Repo | ✅ |
| `npm test` | Repo | ✅ 41/41 |
| `npm run test:db` | Descartable | ✅ 213/213 |
| `npm run test:integration` | Descartable | ✅ 19/19 |
| `npm run test:e2e` | Descartable | ✅ 23/23 |
| `npm run build` | Repo | ✅ con aviso de un chunk de más de 500 kB (`globals`, 689 kB; 200 kB gzip) |

**Inestabilidad del entorno:** con tres stacks levantados y carga de 30 a 56, hubo corridas fallidas en el inicio de sesión: 1 prueba de integración, y 1 y 8 de E2E en dos corridas completas. Los logs muestran que Auth no resolvía o no alcanzaba a Postgres. La corrida E2E en verde usó un worker, con los servicios accesorios del descartable apagados y sin cambiar pruebas ni timeouts.

**Desvío:** `test:db` también se corrió contra la base de trabajo (213/213). Eso incluye `05_*`, que ejecuta la limpieza en una transacción revertida. Se verificó después: 48 registros de auditoría antes y después, ninguna ejecución guardada y limpieza desactivada. Ningún registro existente era elegible.

**Pruebas ajustadas por las reglas nuevas:** las de 03, 04 e integración reservaban a cualquier hora; ahora usan horario hábil. No se quitó ninguna verificación.

**No se ejecutó:** integración y E2E contra la base local del usuario (escriben datos), Lighthouse, dispositivos físicos y pruebas de carga. La creación y asignación de planes con MFA real se verificó a mano, sin prueba E2E permanente; la base sí la cubre con pgTAP.

### Onboarding (2026-12-03)

Stack descartable `boxik-onb` (puertos 5552x), copia del repo con las 19 migraciones. Orden: reset, `test:db`, integración y E2E con un worker.

| Comando | Dónde | Resultado |
|---|---|---|
| `npm run format:check`, `lint`, `typecheck` | Repo | ✅ |
| `npm test` | Repo | ✅ 80/80 (36 del onboarding) |
| `npm run test:db` | Descartable | ✅ 262/262 (49 de `06_onboarding`) |
| `npm run test:integration` | Descartable | ✅ 19/19 |
| `npm run test:e2e` | Descartable | ✅ 32/32 (7 de `onboarding.spec.ts`) |
| `npm run build` | Repo | ✅ |

- **Verificación visual** con capturas: escritorio claro y oscuro, celular de 390 y 320 px, consola SUPERADMIN con MFA real. Sin scroll horizontal y con el globo dentro de la pantalla.
- **Inestabilidad del entorno:** con tres stacks levantados, Auth volvió a perder conexión con Postgres por momentos ("Processing this request timed out"). Esas corridas fallaron en el inicio de sesión; se repitieron sin cambiar pruebas ni timeouts.
- Correr E2E deja usuarios nuevos en A y B. Después, `test:db` necesita un reset ([TESTING](TESTING.md#2-escenario-base-multi-workspace-fixtures)).
- **No se ejecutó** nada del onboarding contra la base local de trabajo, que además no tiene `20261203000013`.

### Alta rápida en el turno (2026-12-04)

Mismo stack descartable `boxik-onb`, con las 20 migraciones. Orden: integración y E2E con un worker, después reset y `test:db`.

| Comando | Dónde | Resultado |
|---|---|---|
| `npm run format:check`, `lint`, `typecheck` | Repo | ✅ |
| `npm test` | Repo | ✅ 98/98: 17 de agenda y 1 nueva de la guía |
| `npm run test:db` | Descartable | ✅ 330/330, 68 de ellas de `07_appointment_intake` |
| `npm run test:integration` | Descartable | ✅ 23/23, 4 de concurrencia del alta rápida |
| `npm run test:e2e` | Descartable | ✅ 38/38, 6 de `appointment-intake.spec.ts`; incluye `v1-closure` y la guía de Agenda con el buscador |
| `npm run build` | Repo | ✅ |

- **Medido en E2E:** un cliente recurrente encontrado por patente se reserva en unos 4 s de prueba automatizada. El objetivo era menos de 20 s.
- **Verificación visual** con capturas: escritorio claro y oscuro, celular de 390 px sin scroll horizontal, y aviso de patente de otro titular.
- **No se ejecutó** contra la base local de trabajo.

### Equipo unificado, puesto = rol (2026-12-08)

Stack descartable `boxiktmp` (puertos 5552x), copia del repo con las 21 migraciones. Orden: reset, `test:db`, integración y E2E con un worker.

| Comando | Dónde | Resultado |
|---|---|---|
| `npm run format:check`, `lint`, `typecheck` | Repo | ✅ |
| `npm test` | Repo | ✅ 106/106, 8 de `team-model` |
| `npm run test:db` | Descartable | ✅ 359/359, 29 de `08_team_role_as_position` |
| `npm run test:integration` | Descartable | ✅ 24/24, 1 nueva: Dar acceso por la Edge Function |
| `npm run test:e2e` | Descartable | ✅ 40/40, 2 de `team.spec.ts` |
| `npm run build` | Repo | ✅ |

- **pgTAP detectó** que `workspace_invitations` tiene permisos de lectura por columna: sin otorgar `employee_id`, la pantalla no cargaba. Corregido en la misma migración.
- **Verificación visual** a 320 px, en claro y oscuro, sin scroll horizontal.
- Durante la corrida, otra sesión apagó Docker Desktop. Se volvió a encender con autorización y hubo que reiniciar a mano el runtime de Edge Functions del descartable.
- **No se ejecutó** contra la base local de trabajo, que sigue sin las migraciones 13 a 16.

## 8. Decisiones

D-11 a D-16 están aprobadas e implementadas en local ([REQUIREMENTS](REQUIREMENTS.md#4-decisiones-de-negocio-aprobadas-d-11-a-d-16)). **Inconsistencias históricas en la base local:** ninguna (0 sobrepagos, 0 anulaciones posteriores a un cierre, 0 clientes anonimizados con el alcance anterior, 0 reservas vencidas).

Pendientes de PRAGMA:

| # | Pendiente | Estado actual |
|---|---|---|
| 1 | Activar la limpieza de auditoría | Desactivada; faltan políticas de conservación ([pasos](DEPLOYMENT.md#5-limpieza-de-auditoría-d-16)) |
| 2 | Revisión legal de la anonimización y plazo de los backups | Sin definir |
| 3 | Visibilidad del repositorio | **Público**, e incluye `PRAGMA_Propuesta_Gestion_Lavadero.pdf` |
| 4 | Onboarding: el progreso de los recorridos no se audita | `save_onboarding_progress` guarda preferencias de interfaz sin auditar ([SECURITY](SECURITY.md#9-auditoría)). Confirmar o pedir auditoría |
| 5 | Onboarding fuera de REQUIREMENTS | Se implementó por pedido directo de PRAGMA. Falta sumarlo como requisito |
| 6 | Publicar el onboarding y el alta rápida | Aplicar `20261203000014` y `20261203000015`, en ese orden, en la base local y en el proyecto compartido. Sin la 14, la app funciona pero no muestra bienvenida, puesta en marcha ni estado de las guías. **Sin la 15 no se pueden crear turnos desde la agenda**: el formulario usa `search_intake` y `create_appointment_with_intake`. Publicar el frontend solo después de la migración |
| 7 | Alta rápida fuera de REQUIREMENTS | Se implementó por pedido directo de PRAGMA. Falta sumarla como requisito de FR-AGD |
| 9 | Equipo unificado en producción | Publicado el 2026-12-08: la migración `20261203000016` ya estaba aplicada, `boxik-invite-user` se redesplegó (versión 2, `verify_jwt = false`) y el frontend de `main` ya incluye la pantalla Equipo. Falta probar Dar acceso de punta a punta con una invitación real |
| 10 | Puesto de texto libre | `employees.position` queda sin uso y sin escritura. Los textos anteriores (por ejemplo, "Lavador senior") no se migran a roles: cada ficha sin cuenta pasó a Operador. Si se quiere conservar la especialidad, hace falta un campo nuevo o roles personalizados |
| 8 | Transferencia de titularidad desde el turno | Se registra al confirmarla, aunque después no se reserve el turno: es un cambio explícito, con motivo y auditado, por la RPC existente. Confirmar si debe ir dentro de la misma operación del turno |

## 9. Requisitos para producción

Nada de esto está configurado:

- Proyecto Supabase propio, con `enable_signup = false`, JWT de 15 minutos, MFA TOTP y SMTP real.
- Edge Function `invite-user` desplegada y su URL de retorno.
- Hosting con HTTPS, cabeceras de [DEPLOYMENT](DEPLOYMENT.md) (`frame-ancestors`, HSTS) y subdominio para la consola.
- Compilar con la `VITE_SUPABASE_URL` de cada entorno: define la CSP.
- SUPERADMIN inicial con `npm run bootstrap:superadmin`. **Nunca** aplicar `seed.sql`: contiene usuarios y una contraseña públicos.
- Backups, PITR y un simulacro de restauración.
- Términos de servicio, acuerdo de tratamiento de datos y procedimiento de incidentes.
- Prueba de instalación en Android e iOS.

## 10. Limitaciones

- `npm audit`: 4 vulnerabilidades moderadas en la cadena de build de la PWA, sin corrección compatible ([SECURITY](SECURITY.md#11-checklist-de-seguridad-por-fase)).
- **Corrección de caja (D-13):** si en una caja cerrada se cargó como efectivo algo que no lo era, o al revés, volver a registrarlo en efectivo suma al esperado de la caja **actual**. Se explica con la diferencia del arqueo.
- **Devolución de un servicio entregado:** reabre el saldo, que vuelve a figurar como pendiente de cobro. No hay bonificación posterior a la entrega.
- **Registros sin sesión de caja** (por ejemplo, una transferencia sin caja abierta): se siguen anulando con motivo.
- **Anonimización (D-14):** límites en [SECURITY](SECURITY.md#10-privacidad-ley-25326).
- La consola muestra la simulación de la limpieza; activarla, ejecutarla y cargar retenciones se hace por RPC.
- El mensaje de WhatsApp se envía a mano; Boxik no confirma el envío.
- Exportación de datos solo para el Dueño de un espacio suspendido.
- `src/features/workspaces/WorkspaceOverviewPage.tsx` no se usa; se dejó en su lugar.

## 11. Mejoras futuras (no son pendientes de la v1)

Lo excluido de la v1 en la matriz, más: dividir el chunk `globals`, exportación para espacios activos y prueba E2E de planes con TOTP.
