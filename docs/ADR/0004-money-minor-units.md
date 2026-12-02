# ADR-0004: Representación monetaria en unidades menores (`bigint`)

- **Estado:** Aceptado
- **Fecha:** 2026-12-02

## Contexto

Boxik gestiona tarifas de servicios, descuentos, pagos parciales, multimedio, devoluciones, egresos y diferencias de arqueo de caja. Cualquier error de redondeo en punto flotante genera descuadres contables.

## Decisión

Almacenar todos los importes monetarios en PostgreSQL como **`bigint` en unidades menores (centavos)** usando el sufijo `_minor` (ej. `price_minor`, `amount_minor`, `difference_minor`), junto con `currency_code` en el workspace (`ARS` por defecto). Los totales en moneda legible se formatean únicamente en la capa de presentación.

## Alternativas evaluadas

1. **`double precision` / `float`:** descartado por errores inherentes de representación binaria (`0.1 + 0.2 !== 0.3`).
2. **`numeric(14,2)`:** exacto en PostgreSQL, pero al viajar por JSON/PostgREST llega como string o requiere conversión cuidadosa en JavaScript para no perder precisión.
3. **`bigint` en centavos (elegida):** aritmética entera exacta en SQL y segura en TypeScript para los montos propios de un lavadero (hasta ±90 billones de unidades).

## Consecuencias

- **Positivas:** conciliación exacta al centavo entre efectivo esperado y contado; sumas agregadas rápidas y sin redondeos acumulados.
- **Negativas / riesgos:** el frontend debe convertir sistemáticamente entre pesos ingresados por el usuario y `_minor` en un único helper (`shared/lib/money.ts`) con pruebas unitarias estrictas.
