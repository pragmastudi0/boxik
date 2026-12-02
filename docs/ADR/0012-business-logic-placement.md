# ADR-0012: Ubicación de la lógica de negocio (RPC PostgreSQL vs PostgREST vs Edge Functions)

- **Estado:** Aceptado
- **Fecha:** 2026-12-02

## Contexto

En una arquitectura Vite SPA + Supabase existen tres caminos para operar contra el backend: PostgREST directo sobre tablas, funciones RPC en PostgreSQL y Edge Functions (Deno). Es necesario definir un criterio claro y consistente para evitar lógica fragmentada o huecos de seguridad.

## Decisión

Dividir las operaciones en tres categorías explícitas:

1. **PostgREST directo con RLS:** únicamente para lectura filtrada y CRUD simple de una sola tabla sin efectos secundarios complejos (ej. crear/editar clientes, vehículos, catálogo de servicios, plantillas).
2. **Funciones RPC en PostgreSQL (`SECURITY DEFINER`, `set search_path = ''`):** obligatorias para toda operación transaccional multi-tabla, cambio de estado, cálculo financiero o gestión de permisos/membresías (crear/transicionar turnos, asignar empleados, abrir/cerrar caja, cobrar, anular, devolver, seguimientos CRM, métricas del dashboard). Toda RPC autoriza en su primera línea mediante `private.assert_permission` sobre el `workspace_id` real obtenido de la fila bloqueada.
3. **Edge Functions (Deno):** reservadas exclusivamente para operaciones que requieran secretos de servidor o servicios externos de Auth/email (ej. `invite-member` usando `supabase.auth.admin` tras verificar permiso en base).

## Alternativas evaluadas

1. **Todo vía PostgREST desde el cliente:** obliga a múltiples round-trips no atómicos (ej. insertar pago + actualizar saldo/sesión) y expone reglas financieras a estados intermedios inconsistentes.
2. **Todo vía Edge Functions:** duplica la validación, añade latencia de arranque en frío y desperdicia las capacidades transaccionales de PostgreSQL.
3. **Modelo híbrido gobernado (elegida):** atomicidad ACID donde importa, simplicidad donde alcanza PostgREST y secreto aislado en Edge Functions.

## Consecuencias

- **Positivas:** transacciones atómicas en caja y agenda; imposible saltear validaciones de estado o permisos desde la API REST; cero secretos en cliente.
- **Negativas / riesgos:** las RPC `SECURITY DEFINER` exigen disciplina estricta (`search_path = ''`, autorización explícita, pruebas negativas en pgTAP).
