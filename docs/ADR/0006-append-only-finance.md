# ADR-0006: Registros financieros de solo inserción con anulación controlada

- **Estado:** Aceptado
- **Fecha:** 2026-12-02

## Contexto

El módulo de Caja y Finanzas exige no permitir borrar silenciosamente movimientos financieros confirmados, trazabilidad de cada operación, manejo de devoluciones y separación entre ingresos/egresos operativos y movimientos internos de caja.

## Decisión

Modelar `payments`, `expenses` y `cash_movements` como **tablas de solo inserción (`append-only`)**:

- Se prohíbe `DELETE` (sin política RLS de delete y protegido por trigger).
- Se prohíbe `UPDATE` de importes, fechas, medios de pago o conceptos mediante el trigger `private.prevent_financial_mutation()`.
- La única transición permitida tras `confirmed` es `confirmed -> voided` ejecutada exclusivamente por RPC autorizada (`void_payment`, `void_expense`, `void_cash_movement`), exigiendo motivo (`void_reason`), actor y timestamp, y dejando huella en `audit_logs`.
- Las devoluciones se registran como filas en `payments` con `kind = 'refund'` vinculadas a `refund_of_payment_id` y validadas para no superar el neto cobrado.
- Los retiros/aportes de efectivo viven en `cash_movements` y se excluyen del resultado operativo (P&L).

## Alternativas evaluadas

1. **Permitir edición/borrado lógico con `deleted_at`:** facilita ocultar errores o fraude interno y complica recalcular cierres históricos.
2. **Solo inserción + anulación controlada (elegida):** estándar contable auditado; los cierres pasados nunca cambian retroactivamente.

## Consecuencias

- **Positivas:** trazabilidad total ante auditorías o diferencias de caja; reportes históricos inmutables.
- **Negativas / riesgos:** un error de carga requiere anular con motivo y cargar el movimiento correcto (requiere UX clara para que no frustre al usuario).
