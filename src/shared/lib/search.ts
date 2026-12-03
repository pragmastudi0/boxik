/**
 * Patrón ilike "contiene" para usar dentro de `.or(...)` de PostgREST.
 * Quita comodines y los caracteres que cortan la lista de filtros.
 */
export function toIlikeTerm(input: string): string | null {
  const clean = input
    .replace(/[%_*,()"\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clean ? `"%${clean}%"` : null;
}
