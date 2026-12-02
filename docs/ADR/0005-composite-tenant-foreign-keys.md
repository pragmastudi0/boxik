# ADR-0005: Claves foráneas compuestas `(workspace_id, id)`

- **Estado:** Aceptado
- **Fecha:** 2026-12-02

## Contexto

Con RLS estándar de una sola columna (`id`), un atacante perteneciente al workspace A que conozca o adivine el UUID de un cliente o box del workspace B podría intentar insertar un vehículo o turno en su propio workspace A apuntando al UUID de B. Si la política `INSERT` solo verifica `workspace_id = A`, la FK simple `customer_id -> customers(id)` se cumpliría a nivel relacional aunque la entidad padre pertenezca a B.

## Decisión

Declarar `unique (workspace_id, id)` en todas las tablas padre de negocio (`customers`, `vehicles`, `boxes`, `services`, `appointments`, `employees`, `cash_registers`, `cash_sessions`, `payment_methods`, `customer_followups`, etc.) y definir **todas las claves foráneas intra-tenant de forma compuesta: `foreign key (workspace_id, <entidad>_id) references <tabla>(workspace_id, id)`**.

## Alternativas evaluadas

1. **FK simple + triggers de validación por tabla:** propenso a omisiones y más código repetido por cada relación nueva.
2. **Confiar únicamente en políticas `SELECT` de la tabla padre:** vulnerable si existe alguna vista o RPC, o ante cambios futuros de políticas.
3. **FK compuestas en el esquema relacional (elegida):** garantía declarativa en PostgreSQL imposible de saltear incluso para triggers o superusuarios de aplicación.

## Consecuencias

- **Positivas:** imposibilidad física en la base de datos de mezclar registros entre workspaces distintos; las pruebas de aislamiento verifican esto explícitamente.
- **Negativas / riesgos:** requiere `unique (workspace_id, id)` adicional al `primary key (id)` en tablas padre y escribir FKs de dos columnas en las migraciones.
