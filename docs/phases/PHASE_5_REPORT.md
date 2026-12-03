# Informe de Fase 5 — Caja y finanzas (`PHASE_5_REPORT`)

- **Proyecto:** Boxik (PRAGMA Studio)
- **Fase:** 5 — Caja, arqueos, cobros idempotentes, devoluciones y egresos
- **Fecha:** 2026-12-03
- **Estado:** ✅ Completada y verificada en local

---

## 1. Base de datos e inmutabilidad financiera

- **Migración:** [`20261203000003_phase5_cash_and_finance.sql`](../../supabase/migrations/20261203000003_phase5_cash_and_finance.sql)
- **Estructuras implementadas (importes en `bigint` centavos ARS, `ADR-0004`):**
  - `public.payment_methods` (5 medios iniciales autoprovisionados por workspace: Efectivo con `affects_cash_drawer = true`, Transferencia, Débito, Crédito, QR), `public.cash_registers` (caja principal autoprovisionada en la sucursal default), `public.income_categories` y `public.expense_categories`.
  - `public.cash_sessions`: una única sesión `'open'` por caja registradora mediante índice único parcial.
  - `public.payments` (`kind in ('payment','refund')`, clave única `(workspace_id, idempotency_key)`), `public.expenses` (idempotente) y `public.cash_movements` (`deposit`, `withdrawal`, `adjustment_in`, `adjustment_out`, separados del P&L).
  - Trigger `private.prevent_financial_mutation()` (`ADR-0006`): bloquea todo `DELETE` y toda modificación de columnas contables; admite únicamente transición `confirmed -> voided` con `void_reason`, `voided_by` y `voided_at` obligatorios, y congela sesiones `'closed'`.
- **Vistas (`security_invoker = true`):**
  - `public.appointment_balances` y actualización de `public.customer_stats` con cobros netos confirmados.
- **RPCs atómicas e idempotentes:**
  - `open_cash_session`, `close_cash_session` (bloqueo `FOR UPDATE`, cálculo exacto de `expected_cash_minor` y `difference_minor`), `register_payment`, `register_refund` (validación `<= net_paid_minor` bajo lock), `void_payment`, `register_expense`, `void_expense`, `register_cash_movement`, `void_cash_movement` y `finance_report` (P&L por día/semana/mes en TZ del workspace excluyendo movimientos internos).

## 2. Frontend implementado

- [`FinancePage.tsx`](../../src/features/finance/FinancePage.tsx): apertura y arqueo/cierre de caja, cobros y devoluciones con `idempotency_key` por intento, registro de egresos, movimientos internos de efectivo, anulaciones con motivo obligatorio y pestaña de resultados P&L.
- Cobro rápido con saldo en tiempo real integrado en [`AgendaPage.tsx`](../../src/features/agenda/AgendaPage.tsx).
