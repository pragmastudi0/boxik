# ADR-0011: Prevención de superposiciones de turnos con `EXCLUDE USING gist`

- **Estado:** Aceptado
- **Fecha:** 2026-12-02

## Contexto

La agenda debe evitar que dos vehículos ocupen simultáneamente el mismo box. Validar superposiciones solo en el frontend o mediante un `SELECT` previo antes de un `INSERT` falla bajo concurrencia cuando dos usuarios (por ejemplo, dos recepcionistas) confirman un turno al mismo tiempo.

## Decisión

Implementar una restricción declarativa de exclusión en PostgreSQL usando la extensión `btree_gist`:

```sql
exclude using gist (
  workspace_id with =,
  box_id with =,
  tstzrange(scheduled_start, scheduled_end, '[)') with &&
)
where (box_id is not null and status in ('reserved', 'received', 'in_progress'))
```

La interfaz además consulta disponibilidad previa (`check_availability`) para guiar al usuario y traduce el código PostgreSQL `23P01` a un mensaje claro si ocurre una colisión simultánea.

## Alternativas evaluadas

1. **Validación solo en frontend / query previa:** vulnerable a condiciones de carrera (*race conditions*).
2. **Grilla fija de slots de 15 minutos con tabla intermedia `box_slots`:** rígido para servicios de duración variable y más costoso de mantener al reprogramar.
3. **`EXCLUDE USING gist` con rango `[)` (elegida):** atómica, soporta duraciones arbitrarias, permite turnos contiguos (`10:00–10:45` y `10:45–11:30` no colisionan) y libera el box automáticamente al pasar a `ready`, `delivered`, `cancelled` o `no_show`.

## Consecuencias

- **Positivas:** garantía matemática de cero superposiciones por box incluso bajo alta concurrencia.
- **Negativas / riesgos:** requiere habilitar la extensión `btree_gist` en PostgreSQL (disponible por defecto en Supabase).
