export interface PostgresErrorLike {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

export function mapDatabaseErrorMessage(err: unknown): string {
  if (!err || typeof err !== "object") {
    return "Ocurrió un error inesperado. Probá de nuevo en unos segundos.";
  }

  const pgErr = err as PostgresErrorLike;
  const code = pgErr.code ?? "";
  const hint = pgErr.hint ?? "";

  if (code === "23505") {
    return "Ya existe un registro con esos datos en tu espacio.";
  }
  if (code === "23P01") {
    return "Ese box ya tiene un turno ocupado en ese horario. Elegí otro horario o box.";
  }
  if (code === "42501") {
    return "No tenés permiso para realizar esta acción. Consultá con quien administra tu espacio.";
  }
  if (code === "P0002") {
    return "No encontramos el registro solicitado o ya no está disponible.";
  }
  if (code === "P0001") {
    if (hint) return hint;
    return pgErr.message || "La operación no cumple las reglas del negocio.";
  }

  return "No pudimos completar la operación. Revisá tu conexión e intentá de nuevo.";
}
