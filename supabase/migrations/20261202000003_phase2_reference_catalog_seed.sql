-- Fase 2: Datos de referencia del producto (features, plan base, catálogo completo de permisos y roles de sistema).
-- No contiene usuarios ni empresas de prueba; esos viven exclusivamente en supabase/seed.sql.

-- 1. Catálogo de módulos y límites
insert into public.features (code, name, kind, description) values
  ('core', 'Núcleo de plataforma y espacios', 'module', 'Autenticación, espacios, miembros, roles y auditoría'),
  ('customers', 'Clientes y vehículos', 'module', 'Gestión de clientes y vehículos asociados'),
  ('services', 'Servicios y tarifas', 'module', 'Catálogo de servicios e historial de precios'),
  ('agenda', 'Agenda y turnos', 'module', 'Reservas, recepciones y boxes de trabajo'),
  ('jobs', 'Empleados y trabajos', 'module', 'Asignación de equipo y vista de trabajos asignados'),
  ('finance', 'Caja y finanzas', 'module', 'Sesiones de caja, cobros, egresos y reportes'),
  ('crm', 'Seguimiento CRM', 'module', 'Segmentación por última visita y recuperación de clientes'),
  ('whatsapp', 'Plantillas y enlaces WhatsApp', 'module', 'Generación segura de enlaces wa.me y plantillas'),
  ('max_members', 'Límite de miembros activos', 'limit', 'Cantidad máxima configurable por plan'),
  ('max_boxes', 'Límite de boxes operativos', 'limit', 'Cantidad máxima configurable por plan')
on conflict (code) do nothing;

-- 2. Plan base sin precios ni restricciones comerciales hardcodeadas (habilita módulos en fase de construcción)
with base_plan as (
  insert into public.plans (code, name, is_active)
  values ('base', 'Plan Base', true)
  on conflict (code) do update set name = excluded.name
  returning id
)
insert into public.plan_features (plan_id, feature_code, enabled, limit_value)
select bp.id, f.code, true, null
from base_plan bp
cross join public.features f
on conflict (plan_id, feature_code) do nothing;

-- 3. Configuración inicial de retención de auditoría (D-10)
insert into public.platform_settings (key, value)
values (
  'audit_retention',
  '{"retention_days": 365, "pii_redaction": true, "configurable": true}'::jsonb
)
on conflict (key) do nothing;

-- 4. Catálogo de permisos granulares (docs/RBAC.md §3)
insert into public.permissions (code, module_code, description, scope) values
  ('workspace.read', 'core', 'Ver datos básicos del espacio de trabajo', 'workspace'),
  ('workspace.settings.manage', 'core', 'Editar identidad, horarios y preferencias del espacio', 'workspace'),
  ('workspace.ownership.transfer', 'core', 'Transferir la propiedad del espacio', 'workspace'),
  ('members.read', 'core', 'Ver integrantes e invitaciones del espacio', 'workspace'),
  ('members.invite', 'core', 'Invitar nuevos integrantes al espacio', 'workspace'),
  ('members.manage', 'core', 'Modificar roles, suspender o revocar membresías', 'workspace'),
  ('roles.manage', 'core', 'Crear y editar roles personalizados del espacio', 'workspace'),
  ('audit.read', 'core', 'Consultar el registro de auditoría del espacio', 'workspace'),
  ('dashboard.read', 'core', 'Ver indicadores operativos', 'workspace'),
  ('customers.read', 'customers', 'Ver clientes', 'workspace'),
  ('customers.write', 'customers', 'Crear y editar clientes', 'workspace'),
  ('customers.archive', 'customers', 'Archivar clientes', 'workspace'),
  ('customers.anonymize', 'customers', 'Anonimizar clientes por pedido de supresión', 'workspace'),
  ('vehicles.read', 'customers', 'Ver vehículos', 'workspace'),
  ('vehicles.write', 'customers', 'Crear y editar vehículos', 'workspace'),
  ('vehicles.archive', 'customers', 'Archivar vehículos', 'workspace'),
  ('services.read', 'services', 'Ver catálogo de servicios y precios', 'workspace'),
  ('services.manage', 'services', 'Administrar catálogo y precios de servicios', 'workspace'),
  ('agenda.read', 'agenda', 'Ver la agenda completa del lavadero', 'workspace'),
  ('appointments.create', 'agenda', 'Crear turnos y recepciones', 'workspace'),
  ('appointments.update', 'agenda', 'Editar y reprogramar turnos', 'workspace'),
  ('appointments.cancel', 'agenda', 'Cancelar turnos o marcar ausencias', 'workspace'),
  ('appointments.receive', 'agenda', 'Registrar recepción de vehículos', 'workspace'),
  ('appointments.deliver', 'agenda', 'Registrar entrega de vehículos', 'workspace'),
  ('appointments.work', 'agenda', 'Pasar trabajos a EN PROCESO y LISTO', 'workspace'),
  ('availability.manage', 'agenda', 'Administrar boxes, horarios y excepciones', 'workspace'),
  ('employees.read', 'jobs', 'Ver personal operativo', 'workspace'),
  ('employees.manage', 'jobs', 'Administrar personal operativo', 'workspace'),
  ('assignments.manage', 'jobs', 'Asignar y reasignar trabajos al equipo', 'workspace'),
  ('jobs.read_assigned', 'jobs', 'Ver únicamente trabajos asignados propios', 'assigned'),
  ('productivity.read', 'jobs', 'Ver indicadores de productividad por empleado', 'workspace'),
  ('cash.read', 'finance', 'Ver sesiones de caja y movimientos', 'workspace'),
  ('cash.operate', 'finance', 'Abrir y cerrar caja y registrar movimientos internos', 'workspace'),
  ('payments.create', 'finance', 'Registrar cobros', 'workspace'),
  ('payments.void', 'finance', 'Anular cobros con motivo', 'workspace'),
  ('refunds.create', 'finance', 'Registrar devoluciones', 'workspace'),
  ('expenses.manage', 'finance', 'Registrar y anular egresos operativos', 'workspace'),
  ('finance.reports', 'finance', 'Consultar reportes financieros', 'workspace'),
  ('dashboard.finance', 'finance', 'Ver indicadores financieros del panel', 'workspace'),
  ('payment_methods.manage', 'finance', 'Administrar medios de pago', 'workspace'),
  ('crm.read', 'crm', 'Ver segmentación y seguimientos CRM', 'workspace'),
  ('crm.manage', 'crm', 'Gestionar seguimientos y registrar actividades CRM', 'workspace'),
  ('crm.settings.manage', 'crm', 'Configurar umbrales de segmentación CRM', 'workspace'),
  ('whatsapp.use', 'whatsapp', 'Generar enlaces wa.me hacia clientes', 'workspace'),
  ('whatsapp.templates.manage', 'whatsapp', 'Administrar plantillas de mensajes WhatsApp', 'workspace')
on conflict (code) do nothing;

-- 5. Cinco roles de sistema por workspace (inmutables)
insert into public.roles (id, workspace_id, key, name, description, is_system) values
  ('10000000-0000-4000-8000-000000000001', null, 'owner', 'Propietario', 'Control integral del workspace, miembros, roles, caja y exportación', true),
  ('10000000-0000-4000-8000-000000000002', null, 'admin', 'Administrador', 'Administrador operativo del espacio de trabajo y su equipo', true),
  ('10000000-0000-4000-8000-000000000003', null, 'receptionist', 'Recepción', 'Recepción, clientes, turnos, entrega, CRM y cobro en mostrador', true),
  ('10000000-0000-4000-8000-000000000004', null, 'operator', 'Operador', 'Acceso limitado a trabajos asignados y avance operativo (sin PII comercial)', true),
  ('10000000-0000-4000-8000-000000000005', null, 'finance', 'Finanzas', 'Gestión de caja, cobros, anulaciones, devoluciones y reportes financieros', true)
on conflict do nothing;

-- 6. Matriz por defecto de roles de sistema (docs/RBAC.md §4 + decisión D-08)
-- Owner: todos los permisos de gestión completa (sin jobs.read_assigned)
insert into public.role_permissions (role_id, permission_code)
select '10000000-0000-4000-8000-000000000001'::uuid, p.code
from public.permissions p
where p.code <> 'jobs.read_assigned'
on conflict do nothing;

-- Admin: administrador operativo + miembros/auditoría (sin ownership.transfer, roles.manage, anonymize, ni finanzas sensibles)
insert into public.role_permissions (role_id, permission_code)
select '10000000-0000-4000-8000-000000000002'::uuid, code
from unnest(array[
  'workspace.read',
  'workspace.settings.manage',
  'members.read',
  'members.invite',
  'members.manage',
  'audit.read',
  'dashboard.read',
  'customers.read',
  'customers.write',
  'customers.archive',
  'vehicles.read',
  'vehicles.write',
  'vehicles.archive',
  'services.read',
  'services.manage',
  'agenda.read',
  'appointments.create',
  'appointments.update',
  'appointments.cancel',
  'appointments.receive',
  'appointments.deliver',
  'appointments.work',
  'availability.manage',
  'employees.read',
  'employees.manage',
  'assignments.manage',
  'productivity.read',
  'cash.read',
  'payments.create',
  'crm.read',
  'crm.manage',
  'crm.settings.manage',
  'whatsapp.use',
  'whatsapp.templates.manage'
]) as code
on conflict do nothing;

-- Receptionist
insert into public.role_permissions (role_id, permission_code)
select '10000000-0000-4000-8000-000000000003'::uuid, code
from unnest(array[
  'workspace.read',
  'dashboard.read',
  'customers.read',
  'customers.write',
  'vehicles.read',
  'vehicles.write',
  'services.read',
  'agenda.read',
  'appointments.create',
  'appointments.update',
  'appointments.cancel',
  'appointments.receive',
  'appointments.deliver',
  'employees.read',
  'assignments.manage',
  'payments.create',
  'crm.read',
  'crm.manage',
  'whatsapp.use'
]) as code
on conflict do nothing;

-- Operator (D-08: sin acceso general a clientes, caja ni administración)
insert into public.role_permissions (role_id, permission_code)
select '10000000-0000-4000-8000-000000000004'::uuid, code
from unnest(array[
  'workspace.read',
  'services.read',
  'appointments.work',
  'jobs.read_assigned'
]) as code
on conflict do nothing;

-- Finance
insert into public.role_permissions (role_id, permission_code)
select '10000000-0000-4000-8000-000000000005'::uuid, code
from unnest(array[
  'workspace.read',
  'dashboard.read',
  'customers.read',
  'vehicles.read',
  'services.read',
  'agenda.read',
  'employees.read',
  'cash.read',
  'cash.operate',
  'payments.create',
  'payments.void',
  'refunds.create',
  'expenses.manage',
  'finance.reports',
  'dashboard.finance',
  'payment_methods.manage'
]) as code
on conflict do nothing;
