# Informe de Fase 3 — Clientes, vehículos, servicios y agenda (`PHASE_3_REPORT`)

- **Proyecto:** Boxik (PRAGMA Studio)
- **Fase:** 3 — Clientes, vehículos, servicios, sucursal por defecto (`D-05`) y agenda
- **Fecha:** 2026-12-03
- **Estado:** ✅ Completada y verificada en local

---

## 1. Base de datos y modelo multi-tenant

- **Migración:** [`20261203000001_phase3_customers_vehicles_services_agenda.sql`](../../supabase/migrations/20261203000001_phase3_customers_vehicles_services_agenda.sql)
- **Estructuras implementadas (todas con `workspace_id` inmutable, FKs compuestas `(workspace_id, id)` y `FORCE ROW LEVEL SECURITY`):**
  - `public.locations` (`D-05`): sucursal por defecto autoprovisionada por trigger en `workspaces` (`trg_workspaces_default_location`) + backfill.
  - `public.boxes`, `public.business_hours` (0..6 con check de cierre > apertura) y `public.schedule_exceptions`.
  - `public.customers` (búsqueda trigram `extensions.gin_trgm_ops`, `phone_e164`, archivo y anonimización Ley 25.326).
  - `public.vehicles` (trigger de normalización de patente `private.sync_vehicle_normalized_plate()`, constraint `private.validate_plate(...)`, unicidad parcial de patente activa por workspace).
  - `public.service_categories`, `public.services` (montos en centavos `bigint`, duración estimada, `complexity_points`) y `public.service_price_history` append-only alimentado automáticamente por `private.record_service_price()`.
  - `public.appointment_transitions` (catálogo de transiciones válidas con permiso requerido y `requires_reason`).
  - `public.appointments` (exclusión GiST `23P01` sobre `(workspace_id, box_id, tstzrange(scheduled_start, scheduled_end, '[)'))` para estados activos + campo `version` para bloqueo optimista), `public.appointment_services` (snapshots inmutables) y `public.appointment_status_events` append-only.
  - Vista `public.customer_stats` con `security_invoker = true`.
- **RPCs seguras (`SECURITY DEFINER`, `set search_path = ''`):**
  - `create_appointment`, `reschedule_appointment`, `transition_appointment`, `cancel_appointment`, `check_availability`, `archive_customer`, `anonymize_customer`, `archive_vehicle`, `transfer_vehicle_owner`.

## 2. Frontend implementado

- [`CustomersPage.tsx`](../../src/features/customers/CustomersPage.tsx): alta/edición, aviso de teléfono duplicado, ficha con vehículos y turnos, archivo y anonimización Ley 25.326 con confirmación.
- [`VehiclesPage.tsx`](../../src/features/vehicles/VehiclesPage.tsx): alta/edición con normalización AR Mercosur/1995/extranjera/sin patente, transferencia de titularidad auditada y archivo.
- [`ServicesPage.tsx`](../../src/features/services/ServicesPage.tsx): categorías, servicios con duración/complejidad e historial de precios.
- [`AgendaPage.tsx`](../../src/features/agenda/AgendaPage.tsx): vistas Día por box, Semana y Mes; creación de turno o recepción walk-in directa; transiciones de estado con motivo obligatorio cuando corresponde.
- [`WorkspaceSettingsPage.tsx`](../../src/features/settings/WorkspaceSettingsPage.tsx): pestañas operativas para administrar boxes y horarios comerciales (`availability.manage`).
