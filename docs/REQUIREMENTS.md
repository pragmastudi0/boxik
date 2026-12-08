# Requisitos — Boxik

Cada requisito tiene un identificador estable para trazarlo con pruebas y fases. Prioridad: **M** (obligatorio v1), **S** (deseable v1), **F** (futuro).

> El cumplimiento real de cada requisito está en [PROJECT_STATUS.md](PROJECT_STATUS.md). Las restricciones C-01 a C-08 describen la etapa de desarrollo local por fases; se conservan como registro.

## 1. Restricciones del proyecto (reglas fundamentales)

| ID | Restricción |
|---|---|
| C-01 | Todo el desarrollo inicial es local. |
| C-02 | No se conecta ninguna base de datos de producción. |
| C-03 | Supabase local mediante Docker y Supabase CLI. |
| C-04 | No se crea proyecto Supabase remoto hasta nueva indicación. |
| C-05 | No se crea repositorio GitHub hasta la Fase 10. |
| C-06 | No se realizan deploys. |
| C-07 | No se publican datos ni credenciales. |
| C-08 | No se avanza de fase sin cumplir los criterios de aceptación de la anterior y sin aprobación explícita. |
| C-09 | No se presentan funcionalidades simuladas como reales. |
| C-10 | No hay botones sin acción funcional. |
| C-11 | No hay datos ficticios en producción (los seeds son solo de desarrollo). |
| C-12 | No se introduce deuda técnica innecesaria. |
| C-13 | Toda modificación destructiva se documenta con su impacto. |
| C-14 | Las migraciones son incrementales, versionadas y reproducibles. |
| C-15 | No se almacena información sensible de negocio en `localStorage`. Ver ADR-0009 sobre tokens de sesión. |
| C-16 | Nunca se usan claves `service_role` / secretas en el frontend. |
| C-17 | Las validaciones del cliente no son un mecanismo de seguridad. |
| C-18 | No se modifican archivos fuera del alcance del proyecto. |

## 2. Requisitos no funcionales

### Seguridad y multi-tenancy

| ID | Requisito | Prio |
|---|---|---|
| NFR-SEC-01 | RLS habilitado en el 100% de las tablas expuestas por la API. | M |
| NFR-SEC-02 | Aislamiento por `workspace_id`; un usuario de A no puede leer, crear, modificar ni borrar datos de B, aun conociendo UUIDs. | M |
| NFR-SEC-03 | La membresía activa y el estado del workspace se verifican en cada consulta, no solo al iniciar sesión. | M |
| NFR-SEC-04 | `workspace_id` es inmutable después de creado el registro. | M |
| NFR-SEC-05 | Las referencias entre tablas de un mismo tenant no pueden cruzar workspaces (FK compuestas). | M |
| NFR-SEC-06 | Ningún usuario puede otorgarse permisos que no tiene ni convertirse en SUPERADMIN. | M |
| NFR-SEC-07 | Funciones `SECURITY DEFINER` con `search_path` vacío y verificación explícita de permisos. | M |
| NFR-SEC-08 | Operaciones sensibles registradas en `audit_logs` de solo inserción. | M |
| NFR-SEC-09 | Invitaciones con token aleatorio, almacenado como hash, de un solo uso, con vencimiento y atadas al correo. | M |
| NFR-SEC-10 | Storage aislado por carpeta de workspace con políticas RLS. | M |
| NFR-SEC-11 | Revocar un miembro corta su acceso a datos de inmediato. | M |
| NFR-SEC-12 | SUPERADMIN requiere MFA obligatorio validado también en backend (`aal2`, D-07 aprobada). | M |
| NFR-SEC-13 | Cumplimiento de la Ley 25.326 de Protección de Datos Personales: anonimización de clientes a pedido sin romper registros financieros. | M |
| NFR-SEC-14 | Un workspace suspendido bloquea operaciones comerciales, pero su Owner conserva acceso seguro para exportar sus propios datos (D-06 aprobada). | M |

### Calidad, rendimiento y experiencia

| ID | Requisito | Prio |
|---|---|---|
| NFR-UX-01 | Responsive real: escritorio (≥1200 px), tablet (768–1199 px), celular (<768 px). Prioridad en ese orden. | M |
| NFR-UX-02 | Sin desplazamiento horizontal accidental en ningún ancho ≥ 320 px. | M |
| NFR-UX-03 | Accesibilidad WCAG 2.1 AA: contraste, foco visible, teclado, etiquetas. | M |
| NFR-UX-04 | Estados de carga (skeletons), vacíos útiles y de error en cada vista de datos. | M |
| NFR-UX-05 | Confirmación explícita en operaciones críticas (cancelar, anular, cerrar caja, revocar). | M |
| NFR-UX-06 | Modo claro y oscuro según `brand/identity/brand-guidelines.md`. | M |
| NFR-PERF-01 | Carga inicial de la shell ≤ 250 KB JS gzip; módulos por ruta con code splitting. | S |
| NFR-PERF-02 | Interacciones frecuentes (cambiar estado, cobrar) responden en < 300 ms percibidos (actualización optimista donde sea seguro). | S |
| NFR-PERF-03 | Consultas de listas paginadas; índices que soporten cada filtro principal. | M |
| NFR-PWA-01 | Instalable en Android, iOS y escritorio dentro de las capacidades de cada navegador. | M |
| NFR-PWA-02 | Actualizaciones controladas por el usuario (aviso de nueva versión). | M |
| NFR-PWA-03 | Sin caché persistente de datos de clientes, financieros ni de sesión en el service worker. | M |
| NFR-PWA-04 | Indicador de conectividad; acciones de escritura deshabilitadas sin conexión. | M |
| NFR-I18N-01 | Español de Argentina (es-AR), moneda ARS, zona horaria del workspace. | M |
| NFR-OPS-01 | `npm test`, `npm run lint`, `npm run typecheck` y `npm run build` en verde al cerrar cada fase. | M |
| NFR-OPS-02 | La base se reconstruye desde cero con `supabase db reset` en cualquier momento. | M |

## 3. Requisitos funcionales

### Plataforma y multi-workspace (Fase 2)

| ID | Requisito | Prio |
|---|---|---|
| FR-PLT-01 | SUPERADMIN crea organizaciones y workspaces e invita al Owner inicial. | M |
| FR-PLT-02 | SUPERADMIN suspende y reactiva workspaces, con motivo y auditoría. | M |
| FR-PLT-03 | Un usuario puede pertenecer a varios workspaces con roles distintos y elegir en cuál trabajar. | M |
| FR-PLT-04 | Owner/Admin invitan usuarios por correo con un rol. | M |
| FR-PLT-05 | Owner/Admin cambian roles y revocan accesos, con las restricciones de RBAC.md. | M |
| FR-PLT-06 | Siempre existe al menos un Owner activo por workspace; la propiedad se transfiere explícitamente. | M |
| FR-PLT-07 | Inicio y cierre de sesión, recuperación de contraseña, cierre de sesión en todos los dispositivos. | M |
| FR-PLT-08 | Planes con módulos y límites (entitlements) asignables por SUPERADMIN. | M |
| FR-PLT-09 | Panel SUPERADMIN: organizaciones, workspaces, usuarios por workspace, actividad, métricas globales agregadas. | M |
| FR-PLT-10 | Roles personalizados por workspace. | S |

### Clientes y vehículos (Fase 3)

| ID | Requisito | Prio |
|---|---|---|
| FR-CLI-01 | Alta, edición y archivo de clientes: nombre, teléfono, email opcional, observaciones. | M |
| FR-CLI-02 | Ficha con fecha de alta, historial, última visita, cantidad de visitas y gasto acumulado, calculados. | M |
| FR-CLI-03 | Teléfono normalizado a E.164 y validado. | M |
| FR-CLI-04 | Aviso de posible duplicado por teléfono o patente al crear. | S |
| FR-CLI-05 | Anonimización de un cliente a pedido (Ley 25.326). | M |
| FR-VEH-01 | Alta y edición de vehículos: patente, marca, modelo, color, tipo, propietario, observaciones. | M |
| FR-VEH-02 | Un cliente puede tener varios vehículos; un vehículo tiene un propietario vigente y su cambio queda auditado. | M |
| FR-VEH-03 | Patente normalizada (mayúsculas, sin espacios ni guiones) y validada según formatos argentinos (Mercosur auto/moto, 1995, anteriores) con opción "extranjera / sin patente". | M |
| FR-VEH-04 | Patente única por workspace entre vehículos activos. | M |
| FR-VEH-05 | Historial de servicios por vehículo. | M |

### Servicios (Fase 3)

| ID | Requisito | Prio |
|---|---|---|
| FR-SRV-01 | Catálogo: nombre, descripción, precio, duración estimada, categoría, activo/inactivo. | M |
| FR-SRV-02 | Una visita combina varios servicios. | M |
| FR-SRV-03 | El precio aplicado se guarda en la visita; cambiar la tarifa no altera operaciones anteriores. | M |
| FR-SRV-04 | Historial de cambios de precio por servicio. | M |
| FR-SRV-05 | Puntaje de complejidad por servicio para medir productividad (ver FR-EMP-05). | M |

### Agenda y turnos (Fase 3)

| ID | Requisito | Prio |
|---|---|---|
| FR-AGD-01 | Vistas diaria (por box), semanal y mensual. | M |
| FR-AGD-02 | Crear, modificar, reprogramar y cancelar turnos; asociar cliente, vehículo, servicios, box y observaciones. | M |
| FR-AGD-03 | Disponibilidad configurable: días y horarios de atención, excepciones (feriados), boxes activos. | M |
| FR-AGD-04 | Sin superposición en un mismo box, garantizado por la base de datos. | M |
| FR-AGD-05 | Estados: RESERVADO → RECIBIDO → EN PROCESO → LISTO → ENTREGADO; CANCELADO y AUSENTE como terminales. | M |
| FR-AGD-06 | Cada cambio de estado o reprogramación queda en un historial inmutable. | M |
| FR-AGD-07 | Visitas sin turno previo (llegada espontánea) que ingresan directamente como RECIBIDO. | M |

### Empleados y trabajos (Fase 4)

| ID | Requisito | Prio |
|---|---|---|
| FR-EMP-01 | Empleados por workspace, con o sin usuario de sistema. El puesto de cada persona es su rol: el de su cuenta si la tiene o uno del catálogo de roles si no. Personal y accesos se gestionan en una sola pantalla, con una fila por persona. | M |
| FR-EMP-02 | Por visita: quién recibió, quién trabajó (uno o varios), quién entregó, con horarios. | M |
| FR-EMP-03 | Asignación y reasignación con historial (nunca se pisa la asignación anterior). | M |
| FR-EMP-04 | Un Operator ve los trabajos que tiene asignados. | M |
| FR-EMP-05 | Productividad ponderada por complejidad del servicio, no solo cantidad de vehículos. | M |

### Caja y finanzas (Fase 5)

| ID | Requisito | Prio |
|---|---|---|
| FR-FIN-01 | Apertura y cierre de caja con fondo inicial, efectivo contado y diferencia. | M |
| FR-FIN-02 | Cobros asociados a visitas, con pagos parciales y varios medios de pago. | M |
| FR-FIN-03 | Medios: efectivo, transferencia, débito, crédito, QR y otros configurables. | M |
| FR-FIN-04 | Devoluciones vinculadas al pago original. | M |
| FR-FIN-05 | Egresos operativos con categoría. | M |
| FR-FIN-06 | Movimientos internos de caja (retiros, aportes) separados de ingresos y egresos operativos. | M |
| FR-FIN-07 | Anulación controlada con motivo; ningún movimiento confirmado se borra. | M |
| FR-FIN-08 | Idempotencia: un doble clic no genera dos cobros. | M |
| FR-FIN-09 | Reportes diarios, semanales y mensuales. | M |
| FR-FIN-10 | Trazabilidad completa en auditoría. | M |

### CRM y WhatsApp (Fase 6)

| ID | Requisito | Prio |
|---|---|---|
| FR-CRM-01 | Segmentación por última visita con períodos configurables (por defecto 0–30, 31–60, 61–90, >90 días). | M |
| FR-CRM-02 | Ficha CRM: última visita, vehículos, servicios frecuentes, gasto, último contacto, próximo seguimiento, notas, estado. | M |
| FR-CRM-03 | Estados de seguimiento: Pendiente, Contactado, Respondió, Recuperado. | M |
| FR-CRM-04 | Registro de acciones y resultados de seguimiento. | M |
| FR-CRM-05 | Un solo seguimiento abierto por cliente (sin duplicados). | M |
| FR-WA-01 | Plantillas editables: confirmar, recordar, recepción, listo, agradecer, recuperar. | M |
| FR-WA-02 | Variables: nombre, vehículo, patente, servicio, fecha, horario, lavadero. | M |
| FR-WA-03 | Enlace `wa.me` con mensaje prearmado; el usuario revisa y envía manualmente. | M |
| FR-WA-04 | Validación del teléfono antes de generar el enlace. | M |

### Dashboard (Fase 7)

| ID | Requisito | Prio |
|---|---|---|
| FR-DSH-01 | Indicadores: vehículos atendidos, turnos programados y pendientes, en proceso, listos, ingresos, egresos, resultado neto. | M |
| FR-DSH-02 | Gráficos: evolución de ingresos, servicios por empleado, vehículos por estado, clientes nuevos vs. recurrentes. | M |
| FR-DSH-03 | Filtros por día, semana y mes en la zona horaria del workspace. | M |
| FR-DSH-04 | Indicadores financieros visibles solo para quien tiene permiso financiero. | M |

### Configuración (Fases 2 a 6)

| ID | Requisito | Prio |
|---|---|---|
| FR-CFG-01 | Nombre comercial, logo, color de marca (validado por contraste), contacto. | M |
| FR-CFG-02 | Horarios, días de atención y excepciones. | M |
| FR-CFG-03 | Usuarios, roles y permisos. | M |
| FR-CFG-04 | Períodos CRM y plantillas de WhatsApp. | M |
| FR-CFG-05 | Preferencias generales (zona horaria, duración de franja, etc.). | M |

## 4. Decisiones de negocio aprobadas (D-11 a D-16)

Aprobadas por PRAGMA el 2026-12-03. Las D-01 a D-10 están en [PHASE_0_REPORT](phases/PHASE_0_REPORT.md).

| ID | Decisión | Requisitos |
|---|---|---|
| **D-11** | Un turno fuera del horario de atención es una excepción: exige el permiso `appointments.schedule_exception` (inicialmente Owner y Admin) y un motivo. Queda auditado y marcado. Nunca permite superponer boxes ni usar uno desactivado. | FR-AGD-02, 03 |
| **D-12** | Un cobro no supera el saldo del turno. No hay propinas, saldo a favor ni anticipos independientes. Los sobrepagos históricos se informan, no se modifican. | FR-FIN-02, 08 |
| **D-13** | Una caja cerrada es inmutable y no se reabre. Sus registros se compensan con una **corrección** (no mueve efectivo) o una **devolución** (dinero que sale hoy; en efectivo exige caja abierta), vinculada al original y con motivo. | FR-FIN-04, 07, 10 |
| **D-14** | La anonimización alcanza los datos relacionados y sus copias en auditoría. Solo Owner, irreversible. Conserva ids, importes, fechas e historial. | FR-CLI-05, NFR-SEC-13 |
| **D-15** | El panel separa pendiente de cobro (entregados), saldo en curso e ingresos potenciales por reservas del período. Las reservas vencidas se muestran aparte. | FR-DSH-01 |
| **D-16** | Auditoría operativa: 24 meses, configurable entre 180 y 3650 días. Se excluye lo financiero, lo protegido, lo retenido por incidentes y lo no clasificado. **Mecanismo implementado y desactivado** hasta aprobar su activación. Completa a D-10. | NFR-SEC |

## 5. Trazabilidad

Cada requisito M debe tener al menos una prueba automatizada asociada al cerrar su fase. El mapa requisito → prueba se mantiene en [TESTING.md](TESTING.md#trazabilidad).
