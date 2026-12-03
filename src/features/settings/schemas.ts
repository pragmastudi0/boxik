import { z } from "zod";

function isValidTimeZone(value: string): boolean {
  if (!value.includes("/")) return false;
  try {
    new Intl.DateTimeFormat("es-AR", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const workspaceSettingsSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "El nombre debe tener al menos 2 caracteres.")
      .max(120, "Máximo 120 caracteres."),
    timezone: z.string().trim().refine(isValidTimeZone, {
      error: "Zona horaria inválida (ej. America/Argentina/Buenos_Aires).",
    }),
    brandColor: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/, "Color hexadecimal inválido (#RRGGBB)."),
    contactPhone: z.string().trim().optional(),
    contactEmail: z
      .union([z.literal(""), z.email("Correo de contacto inválido.")])
      .optional(),
    address: z.string().trim().max(200).optional(),
    slotMinutes: z
      .number()
      .int()
      .refine((v) => [10, 15, 20, 30, 60].includes(v), {
        error: "Elegí una duración válida (10, 15, 20, 30 o 60 min).",
      }),
    allowWalkIns: z.boolean(),
    crmRecentMaxDays: z.number().int().min(1).max(365),
    crmRecoverMaxDays: z.number().int().min(2).max(730),
    crmInactiveMaxDays: z.number().int().min(3).max(1095),
  })
  .refine(
    (v) =>
      v.crmRecentMaxDays < v.crmRecoverMaxDays &&
      v.crmRecoverMaxDays < v.crmInactiveMaxDays,
    {
      error:
        "Los umbrales CRM deben ser estrictamente crecientes (Reciente < Recuperar < Inactivo).",
      path: ["crmRecoverMaxDays"],
    },
  );

export type WorkspaceSettingsValues = z.infer<typeof workspaceSettingsSchema>;
