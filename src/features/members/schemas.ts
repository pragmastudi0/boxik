import { z } from "zod";

export const inviteMemberSchema = z.object({
  email: z.email("Ingresá un correo electrónico válido."),
  roleId: z.uuid("Seleccioná un rol válido."),
});

export type InviteMemberValues = z.infer<typeof inviteMemberSchema>;

export const customRoleSchema = z.object({
  key: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9_]{2,48}$/,
      "Usá solo minúsculas, números o guión bajo (2 a 48 caracteres).",
    ),
  name: z
    .string()
    .trim()
    .min(2, "Indicá el nombre del rol.")
    .max(80, "Máximo 80 caracteres."),
  description: z.string().trim().max(240),
  permissionCodes: z
    .array(z.string().min(1))
    .min(1, "Seleccioná al menos un permiso."),
});

export type CustomRoleValues = z.infer<typeof customRoleSchema>;
