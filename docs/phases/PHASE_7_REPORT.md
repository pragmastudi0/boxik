# Informe de Fase 7 — Dashboard e indicadores (`PHASE_7_REPORT`)

- **Proyecto:** Boxik (PRAGMA Studio)
- **Fase:** 7 — Indicadores reales, Recharts, gate `dashboard.finance`, `D-06` y `D-09`
- **Fecha:** 2026-12-03
- **Estado:** ✅ Completada y verificada en local

---

## 1. Base de datos y control estricto de exposición

- **Migración:** [`20261203000005_phase7_dashboard_and_export.sql`](../../supabase/migrations/20261203000005_phase7_dashboard_and_export.sql)
- **RPCs:**
  - `dashboard_summary(p_workspace_id, p_period, p_ref_date)`: calcula métricas operativas, productividad por empleado y clientes nuevos vs. recurrentes en la zona horaria del workspace. Verifica en servidor `private.has_permission(p_workspace_id, 'dashboard.finance')`: cuando el rol carece del permiso, retorna `finance: null` sin exponer cifras monetarias.
  - `revenue_series(p_workspace_id, p_period, p_ref_date)`: exige `dashboard.finance` (`42501` en caso contrario) y devuelve serie diaria de ingresos netos, egresos y resultado.
  - `export_suspended_workspace_data(p_workspace_id)` (`D-06`): ampliada para incluir `customers`, `vehicles`, `services`, `employees`, `appointments`, `payments` y `expenses` en JSON para el Owner de un workspace suspendido sin reactivar operación.
  - `platform_operational_summary()` (`D-09`): conteos agregados globales de 30 días para SUPERADMIN autenticado con `aal2`, sin detalle operativo por cliente ni PII.

## 2. Frontend implementado

- [`DashboardPage.tsx`](../../src/features/dashboard/DashboardPage.tsx): selector `Día / Semana / Mes`, tarjetas KPI operativas y financieras condicionadas por `dashboard.finance`, gráficos reales con **Recharts** (`AreaChart` ingresos vs. egresos, `BarChart` vehículos por estado operativo) y ranking de productividad por operario.
- Los roles sin `dashboard.read` con `jobs.read_assigned` (`Operator`, `D-08`) redirigen automáticamente a `/w/:slug/trabajos`.
- Tarjeta de turnos agregados (30d) incorporada en [`PlatformConsoleApp.tsx`](../../src/features/platform-admin/PlatformConsoleApp.tsx).
