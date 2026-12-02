import { z } from "zod";

export const createPlatformWorkspaceSchema = z.object({
  organizationDisplayName: z
    .string()
    .trim()
    .min(2, "Ingresá el nombre de la organización.")
    .max(120),
  workspaceName: z
    .string()
    .trim()
    .min(2, "Ingresá el nombre comercial del lavadero.")
    .max(120),
  workspaceSlug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9-]{3,48}$/,
      "Usá solo minúsculas, números o guiones medios (3 a 48 caracteres).",
    ),
  ownerEmail: z
    .union([z.literal(""), z.email("Correo de propietario inválido.")])
    .optional(),
});

export type CreatePlatformWorkspaceValues = z.infer<
  typeof createPlatformWorkspaceSchema
>;

export const suspendWorkspaceSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, "Indicá un motivo de al menos 5 caracteres.")
    .max(240),
});

export type SuspendWorkspaceValues = z.infer<typeof suspendWorkspaceSchema>;
