# ADR-0010: Normalización de patentes argentinas y teléfonos E.164

- **Estado:** Aceptado
- **Fecha:** 2026-12-02

## Contexto

En Argentina conviven múltiples formatos de patentes (Mercosur autos `AA 123 BB`, Mercosur motos `A 123 BBB`, formato 1995 `ABC 123`, formatos anteriores provinciales/especiales y vehículos extranjeros o maquinaria sin patente). Los teléfonos de clientes también se ingresan con formatos muy variados (`11 5544-3322`, `011 15-5544-3322`, `+54 9 11 ...`) y son la base para evitar duplicados y construir enlaces `wa.me` válidos.

## Decisión

1. **Patentes:**
   - Normalizar (`plate_normalized`): mayúsculas, sin espacios, guiones ni caracteres especiales (`AB123CD`).
   - Guardar `plate_format` (`mercosur_car`, `mercosur_moto`, `old_1995`, `other_foreign`, `unplated`).
   - Aplicar validación estricta por regex para formatos argentinos conocidos y permitir explícitamente `other_foreign` (extranjeras/especiales) o `unplated` (sin patente, donde `plate_normalized` es `NULL` para no violar unicidad).
   - Garantizar unicidad por workspace entre vehículos activos y no nulos: `unique (workspace_id, plate_normalized) where archived_at is null and plate_normalized is not null`.
   - Mostrar formateada en tipografía monoespaciada (`IBM Plex Mono`) en la UI.
2. **Teléfonos:**
   - Utilizar `libphonenumber-js` en frontend (con país por defecto `workspaces.country_code`, ej. `AR`) para normalizar a formato **E.164** (`+5491155443322`) y validar antes de guardar y antes de construir enlaces `https://wa.me/<digitos>?text=...`.
   - Almacenar `phone_e164` (normalizado) y `phone_raw` (tal como se cargó). Repetir verificación básica de formato E.164 en `CHECK` de PostgreSQL.

## Alternativas evaluadas

1. **Regex único rígido `^[A-Z]{2}\d{3}[A-Z]{2}$`:** rechaza autos anteriores a 2016, motos y autos extranjeros.
2. **Texto libre sin normalización:** genera duplicados (`ab-123-cd` vs `AB 123 CD`) y enlaces `wa.me` rotos.
3. **Normalización + `plate_format` explícito + `libphonenumber-js` (elegida):** cubre todo el parque automotor real sin perder integridad ni unicidad.

## Consecuencias

- **Positivas:** búsqueda confiable por patente, cero enlaces `wa.me` malformados y detección de posibles duplicados.
- **Negativas / riesgos:** requiere compartir exactamente la misma lógica de normalización de patentes entre TypeScript (`shared/lib/plate.ts`) y SQL (`private.normalize_plate`).
