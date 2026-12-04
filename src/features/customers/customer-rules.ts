import { z } from "zod";

// Mismas reglas en el alta desde Clientes y desde el formulario de turnos
export const customerFullNameSchema = z
  .string()
  .trim()
  .min(2, "Ingresá nombre y apellido (mín. 2 caracteres).");
