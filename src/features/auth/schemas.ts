import { z } from "zod";

export const loginSchema = z.object({
  email: z.email("Ingresá un correo electrónico válido."),
  password: z
    .string()
    .min(1, "Ingresá tu contraseña.")
    .max(128, "Contraseña demasiado larga."),
});

export type LoginValues = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({
  email: z.email("Ingresá el correo asociado a tu cuenta."),
});

export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;

export const passwordUpdateSchema = z
  .object({
    password: z
      .string()
      .min(10, "La contraseña debe tener al menos 10 caracteres.")
      .max(128, "La contraseña no puede superar los 128 caracteres."),
    confirmPassword: z.string().min(1, "Confirmá tu contraseña."),
  })
  .refine((v) => v.password === v.confirmPassword, {
    error: "Las contraseñas no coinciden.",
    path: ["confirmPassword"],
  });

export type PasswordUpdateValues = z.infer<typeof passwordUpdateSchema>;

export const profileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Ingresá tu nombre completo.")
    .max(100, "Máximo 100 caracteres."),
  phone: z.string().trim().optional(),
  locale: z.enum(["es-AR", "es-ES"]),
});

export type ProfileValues = z.infer<typeof profileSchema>;
