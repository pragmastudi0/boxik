/** Tope de filas por respuesta de PostgREST (supabase/config.toml: max_rows). */
export const PAGE_SIZE = 1000;

/**
 * Lee todas las páginas de una consulta. Sin esto, PostgREST corta en silencio
 * a las 1000 filas. La consulta debe tener un orden estable.
 */
export async function fetchAllPages<T>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown }>,
  pageSize: number = PAGE_SIZE,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) throw error as Error;
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

/** Divide una lista de ids para no exceder el largo de URL en filtros `in`. */
export function chunk<T>(items: readonly T[], size = 100): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}
