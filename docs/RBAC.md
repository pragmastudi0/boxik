# Roles y permisos (RBAC) — Boxik

## 1. Dos niveles independientes

| Nivel | Dónde vive | Quién lo tiene | Cómo se otorga |
|---|---|---|---|
| **Plataforma** | `platform_admins` | Equipo de PRAGMA (SUPERADMIN) | Solo por otro SUPERADMIN mediante RPC auditada, o por SQL en el servidor. Nunca desde un workspace |
| **Workspace** | `workspace_members.role_id` → `roles` → `role_permissions` | Usuarios de cada empresa | Owner/Admin del workspace, con las restricciones de la sección 5 |

Ser SUPERADMIN **no** convierte a nadie en miembro de un workspace, y ser Owner de un workspace **no** da ningún permiso de plataforma. Ver [ADR-0008](ADR/0008-platform-admin-separation.md).

> El pedido original agrupa todos los roles bajo "Roles globales". Se interpreta que solo SUPERADMIN es global y que Owner, Admin, Receptionist, Operator y Finance son roles **por workspace** (un mismo usuario puede ser Owner en un espacio y Operator en otro).

## 2. Modelo

- **Permiso:** acción atómica con código `modulo.accion` (ej. `payments.void`). Pertenece a un módulo (entitlement) y tiene un alcance: `workspace` (todo el espacio) o `assigned` (solo lo asignado al usuario).
- **Rol:** conjunto de permisos. Hay **roles de sistema** (inmutables, `workspace_id null`) y **roles personalizados** por workspace (FR-PLT-10, prioridad S).
- **Membresía:** un usuario, un workspace, un rol, un estado.
- La autorización real ocurre en PostgreSQL. La interfaz consulta los permisos efectivos del usuario (`get_my_permissions(workspace_id)`) solo para mostrar u ocultar acciones.

## 3. Catálogo de permisos

| Módulo | Permiso | Descripción |
|---|---|---|
| core | `workspace.read` | Ver datos básicos del espacio |
| core | `workspace.settings.manage` | Editar identidad, horarios, preferencias |
| core | `workspace.ownership.transfer` | Transferir la propiedad |
| core | `members.read` | Ver miembros |
| core | `members.invite` | Invitar usuarios |
| core | `members.manage` | Cambiar roles, suspender, revocar |
| core | `roles.manage` | Crear y editar roles personalizados |
| core | `audit.read` | Leer `audit_logs` del espacio (sin pantalla en la app desde el 2026-12-08) |
| core | `dashboard.read` | Ver indicadores operativos |
| customers | `customers.read` · `customers.write` · `customers.archive` · `customers.anonymize` | Clientes |
| customers | `vehicles.read` · `vehicles.write` · `vehicles.archive` | Vehículos |
| services | `services.read` · `services.manage` | Catálogo y precios |
| agenda | `agenda.read` | Ver la agenda completa |
| agenda | `appointments.create` · `appointments.update` · `appointments.cancel` | Turnos |
| agenda | `appointments.schedule_exception` | Autorizar turnos fuera de horario (D-11) |
| agenda | `appointments.receive` · `appointments.deliver` | Recepción y entrega |
| agenda | `appointments.work` | Pasar a EN PROCESO / LISTO |
| agenda | `availability.manage` | Boxes, horarios, excepciones |
| jobs | `employees.read` · `employees.manage` | Empleados |
| jobs | `assignments.manage` | Asignar y reasignar trabajos |
| jobs | `jobs.read_assigned` (alcance `assigned`) | Ver solo trabajos propios |
| jobs | `productivity.read` | Indicadores por empleado |
| finance | `cash.read` | Ver sesiones y movimientos |
| finance | `cash.operate` | Abrir y cerrar caja, movimientos internos |
| finance | `payments.create` | Registrar cobros |
| finance | `payments.void` · `refunds.create` | Anular y devolver |
| finance | `expenses.manage` | Registrar y anular egresos |
| finance | `finance.reports` · `dashboard.finance` | Reportes e indicadores financieros |
| finance | `payment_methods.manage` | Medios de pago |
| crm | `crm.read` · `crm.manage` · `crm.settings.manage` | Seguimientos y períodos |
| whatsapp | `whatsapp.use` · `whatsapp.templates.manage` | Enlaces y plantillas |

## 4. Matriz por defecto de roles de sistema

✅ = incluido · — = no incluido

| Permiso | Owner | Admin | Receptionist | Operator | Finance |
|---|---|---|---|---|---|
| `workspace.read` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `workspace.settings.manage` | ✅ | ✅ | — | — | — |
| `workspace.ownership.transfer` | ✅ | — | — | — | — |
| `members.read` | ✅ | ✅ | — | — | — |
| `members.invite` / `members.manage` | ✅ | ✅ | — | — | — |
| `roles.manage` | ✅ | — | — | — | — |
| `audit.read` | ✅ | ✅ | — | — | — |
| `dashboard.read` | ✅ | ✅ | ✅ | — | ✅ |
| `customers.read` / `vehicles.read` | ✅ | ✅ | ✅ | ✅ ¹ | ✅ |
| `customers.write` / `vehicles.write` | ✅ | ✅ | ✅ | — | — |
| `customers.archive` / `vehicles.archive` | ✅ | ✅ | — | — | — |
| `customers.anonymize` ³ | ✅ | — | — | — | — |
| `services.read` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `services.manage` | ✅ | ✅ | — | — | — |
| `agenda.read` | ✅ | ✅ | ✅ | — | ✅ |
| `appointments.create/update/cancel` ⁴ | ✅ | ✅ | ✅ | — | — |
| `appointments.schedule_exception` | ✅ | ✅ | — | — | — |
| `appointments.receive/deliver` | ✅ | ✅ | ✅ | — | — |
| `appointments.work` | ✅ | ✅ | — | ✅ | — |
| `availability.manage` | ✅ | ✅ | — | — | — |
| `employees.read` | ✅ | ✅ | ✅ | — | ✅ |
| `employees.manage` | ✅ | ✅ | — | — | — |
| `assignments.manage` | ✅ | ✅ | ✅ | — | — |
| `jobs.read_assigned` | — | — | — | ✅ | — |
| `productivity.read` | ✅ | ✅ | — | — | — |
| `cash.read` | ✅ | ✅ | — | — | ✅ |
| `cash.operate` | ✅ | — | — | — | ✅ |
| `payments.create` | ✅ | ✅ | ✅ ² | — | ✅ |
| `payments.void` / `refunds.create` | ✅ | — | — | — | ✅ |
| `expenses.manage` | ✅ | — | — | — | ✅ |
| `finance.reports` / `dashboard.finance` | ✅ | — | — | — | ✅ |
| `payment_methods.manage` | ✅ | — | — | — | ✅ |
| `crm.read` / `crm.manage` | ✅ | ✅ | ✅ | — | — |
| `crm.settings.manage` | ✅ | ✅ | — | — | — |
| `whatsapp.use` | ✅ | ✅ | ✅ | — | — |
| `whatsapp.templates.manage` | ✅ | ✅ | — | — | — |

¹ El Operator lee clientes y vehículos **solo a través de sus trabajos asignados** (alcance `assigned`): ve nombre, patente, vehículo y observaciones del vehículo, sin acceso a PII comercial completa, historial ni gasto (**D-08 aprobada**). El rol `operator` **no tiene** `customers.read` ni `vehicles.read`: usa la RPC `get_my_assigned_jobs`. Posee `workspace.read`, `services.read`, `appointments.work` y `jobs.read_assigned` (`agenda.read` de `Owner`/`Admin` cubre el alcance inferior `jobs.read_assigned` al administrar roles).

² Recepción puede **cobrar** (es habitual en el mostrador) pero no abrir ni cerrar caja, anular, devolver ni ver reportes financieros. Requiere que haya una sesión de caja abierta por alguien con `cash.operate`. Es configurable mediante roles personalizados.

> Admin no tiene permisos financieros sensibles por defecto: el pedido lo define como "administrador operativo". Un Owner puede crear un rol personalizado que los combine.

³ `anonymize_customer` exige además el rol Owner: otorgar el permiso a un rol personalizado no alcanza (D-14). Las correcciones de caja cerrada (D-13) usan los permisos existentes: `payments.void`, `expenses.manage` y `cash.operate`.

⁴ Para dar de alta un cliente o un vehículo desde el formulario del turno (`create_appointment_with_intake`), además de `appointments.create` hacen falta `customers.write` o `vehicles.write`, según corresponda; la recepción directa exige también `appointments.receive`. Un rol personalizado que solo reserva puede buscar y usar registros existentes, pero no crearlos.

## 5. Reglas contra el escalamiento de privilegios

Todas se aplican **en RPC del lado servidor**; no existen políticas que permitan escribir directamente en `workspace_members`, `roles`, `role_permissions` ni `platform_admins`.

1. **No se otorga lo que no se tiene:** al invitar, cambiar un rol o editar un rol personalizado, el conjunto de permisos del rol destino debe estar contenido en los permisos del actor.
2. **El rol Owner solo lo asigna un Owner**, y solo mediante `transfer_ownership` o `invite_member` con confirmación.
3. **Nadie cambia su propio rol ni se revoca a sí mismo** (salvo "abandonar el espacio", que no puede dejar el workspace sin Owner).
4. **Siempre queda al menos un Owner activo** (verificado con bloqueo de filas).
5. **Los roles de sistema son inmutables**; los personalizados pertenecen a un único workspace y no pueden asignarse en otro.
6. **`platform_admins` no tiene políticas de escritura** para `authenticated`. Solo `grant_platform_admin`, que exige ser SUPERADMIN vigente con MFA (`aal2`, D-07), y queda auditada.
7. **Un miembro con `members.manage` no puede modificar a otro con más permisos** que él (Admin no puede tocar a un Owner).
8. **Invitaciones:** el rol queda fijado en la invitación; aceptar no permite elegir otro rol.
9. **Puesto = rol:** el puesto de una ficha de personal (`employees.role_id`) es un rol. No otorga permisos por sí mismo; solo se convierte en acceso mediante una invitación, que vuelve a aplicar las reglas 1 y 2. Una ficha vinculada siempre toma el rol de su membresía; sin cuenta, el rol debe ser de sistema o del mismo workspace, y el puesto Propietario solo lo asigna un Owner. Lo aplican triggers en la base.

## 6. Cómo se aplica

| Capa | Mecanismo |
|---|---|
| Lectura de tablas | Políticas RLS con `boxik_private.workspaces_with_permission('x.read')` |
| Escritura simple | Políticas `WITH CHECK` con el permiso de escritura + privilegios de columna |
| Operaciones compuestas | RPC `SECURITY DEFINER` que llaman a `boxik_private.assert_permission(ws, 'x')` antes de cualquier efecto |
| Alcance `assigned` | Políticas adicionales que cruzan con `appointment_assignments` del empleado vinculado al miembro |
| Pantalla Equipo | Visible con `employees.read` o `members.read`; cada acción pide su permiso: fichas con `employees.manage`, invitar con `members.invite`, cambiar rol o revocar con `members.manage`, roles personalizados con `roles.manage` |
| Entitlements | La misma función de autorización descarta permisos de módulos no habilitados |
| Interfaz | `usePermission('x')` para ocultar o deshabilitar acciones — **solo experiencia** |

## 7. Pruebas mínimas de RBAC

- Cada rol de sistema contra cada permiso de la matriz (positivo y negativo), en SQL.
- Admin intentando: asignarse Owner, asignar Owner a otro, modificar a un Owner, crear un rol con `payments.void`.
- Owner intentando quitarse el rol siendo el único Owner.
- Usuario de workspace intentando insertar en `platform_admins` o llamar `grant_platform_admin`.
- Usuario con Owner en A y Operator en B: en B solo tiene permisos de Operator.
- Módulo `crm` deshabilitado: un Owner no puede leer `customer_followups`.
