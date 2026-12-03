# Respaldos y recuperación — Boxik

## 1. Entorno local (Fases 1 a 9)

La base de datos local es **efímera y 100% reproducible**:

- El estado del esquema vive exclusivamente en `supabase/migrations/`.
- Los datos de desarrollo viven en `supabase/seed.sql`.
- Ante cualquier corrupción o estado inconsistente en local:

```bash
supabase db reset
```

Si un contenedor de Docker queda bloqueado:

```bash
supabase stop --no-backup
supabase start
supabase db reset
```

## 2. Estrategia objetivo para producción (futuro)

Cuando Boxik pase a un proyecto Supabase gestionado en producción, se aplicarán las siguientes políticas (pendiente de definir RPO/RTO definitivos con PRAGMA antes de producción):

| Mecanismo | Objetivo | Notas |
|---|---|---|
| **Backups diarios automáticos** | Recuperación de desastres a nivel instancia | Incluido en plan Pro de Supabase |
| **Point-in-Time Recovery (PITR)** | RPO objetivo ≤ 5 minutos | Recomendado al incorporar datos financieros reales de clientes |
| **Exportación lógica periódica (`pg_dump`)** | Copia independiente cifrada fuera del proveedor | Almacenada cifrada (AES-256) con rotación |
| **Respaldo de Storage** | Activos (`workspace-assets`) | Sincronización periódica a bucket externo |
| **Simulacro trimestral de restauración** | Verificar que los respaldos realmente restauran | Restaurar en instancia temporal y correr validaciones de integridad |

## 3. Recuperación ante errores operativos de negocio

Gracias al diseño de datos ([DATABASE.md](DATABASE.md)):

- **Turnos cancelados por error:** el historial permanece en `appointment_status_events`; se crea un nuevo turno o se reactiva según regla de negocio.
- **Cobro o egreso erróneo:** nunca se borra ni se restaura la base; con la caja abierta se ejecuta `void_payment` / `void_expense` con motivo; si la caja ya cerró, `register_correction` o una devolución (D-13). Después se registra el movimiento correcto.
- **Cliente archivado por error:** operación reversible (`archived_at = null`).
- **Cliente anonimizado (Ley 25.326):** **irreversible por diseño**; exige confirmación escrita en la interfaz y rol Owner.
- **Anonimización y copias:** un backup anterior conserva los datos originales hasta que vence. Al restaurarlo hay que **volver a anonimizar** a esos clientes: guardá fuera de la base la lista de ids (evento `customer.anonymized`). La operación es repetible. El plazo de los backups está pendiente de definición.

## 4. Recuperación ante migración defectuosa

1. Las migraciones siguen el patrón *expand → migrate → contract* para que una versión anterior del frontend siga operando durante el despliegue.
2. En producción nunca se hace rollback destructivo que elimine columnas con datos nuevos; se corrige mediante una migración correctiva hacia adelante (*roll-forward*) o restauración PITR en caso extremo.
