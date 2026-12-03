# Informe de Fase 4 — Empleados, asignaciones y trabajos (`PHASE_4_REPORT`)

- **Proyecto:** Boxik (PRAGMA Studio)
- **Fase:** 4 — Empleados, trabajos asignados y restricción `D-08`
- **Fecha:** 2026-12-03
- **Estado:** ✅ Completada y verificada en local

---

## 1. Base de datos y aislamiento `D-08`

- **Migración:** [`20261203000002_phase4_employees_and_jobs.sql`](../../supabase/migrations/20261203000002_phase4_employees_and_jobs.sql)
- **Tablas:**
  - `public.employees`: personal operativo con FK compuesta opcional `(workspace_id, member_id)` a `workspace_members` (única cuando se vincula).
  - `public.appointment_assignments`: trazabilidad completa (`assigned_at`, `unassigned_at`, `assigned_by`) por rol (`receiver`, `worker`, `deliverer`), garantizando a lo sumo un `receiver` y un `deliverer` activo por turno.
- **Protección estricto `D-08` para `Operator` en PostgreSQL:**
  - El rol `Operator` (`jobs.read_assigned`, `appointments.work`) no tiene permiso `customers.read`, `vehicles.read` ni `agenda.read`: las consultas directas a `customers`, `vehicles`, `payments` o `expenses` devuelven `0` filas bajo RLS.
  - RPC `public.get_my_assigned_jobs(p_workspace_id, p_include_completed)` devuelve únicamente trabajos asignados al empleado vinculado al usuario autenticado, exponiendo patente, modelo, color, notas del vehículo y primer nombre del cliente (**cero teléfono, email o historial comercial**).
  - `transition_appointment` verifica asignación activa en `appointment_assignments` cuando un `Operator` sin `agenda.read` intenta pasar un turno a `in_progress` o `ready` (`42501: not_assigned_to_appointment` en turnos ajenos).
- **RPCs adicionales:** `assign_employee`, `unassign_employee`, `link_employee_to_member` y `productivity_by_employee` (reparte `complexity_points_snapshot` equitativamente entre operarios `worker` asignados).

## 2. Frontend implementado

- [`EmployeesPage.tsx`](../../src/features/employees/EmployeesPage.tsx): CRUD de personal, vinculación con cuentas activas del espacio y reporte de productividad ponderada por rango de fechas.
- [`MyJobsPage.tsx`](../../src/features/jobs/MyJobsPage.tsx): vista operativa dedicada para `Operator` conectada a `get_my_assigned_jobs` con botones de avance `Iniciar lavado` y `Marcar listo`.
- Asignación y desasignación integrada en [`AgendaPage.tsx`](../../src/features/agenda/AgendaPage.tsx).
