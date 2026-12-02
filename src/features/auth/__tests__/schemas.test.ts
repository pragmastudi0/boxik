import { describe, expect, it } from "vitest";
import {
  forgotPasswordSchema,
  loginSchema,
  passwordUpdateSchema,
  profileSchema,
} from "@/features/auth/schemas";

describe("auth validation schemas", () => {
  it("valida credenciales de login sin permitir emails inválidos o vacíos", () => {
    expect(
      loginSchema.safeParse({ email: "owner.a@test.local", password: "x" })
        .success,
    ).toBe(true);
    expect(
      loginSchema.safeParse({ email: "invalido", password: "abc" }).success,
    ).toBe(false);
    expect(
      loginSchema.safeParse({ email: "owner.a@test.local", password: "" })
        .success,
    ).toBe(false);
  });

  it("exige mínimo 10 caracteres y coincidencia en nueva contraseña", () => {
    expect(
      passwordUpdateSchema.safeParse({
        password: "short",
        confirmPassword: "short",
      }).success,
    ).toBe(false);

    expect(
      passwordUpdateSchema.safeParse({
        password: "BoxikSecure#2026",
        confirmPassword: "OtraPassword#2026",
      }).success,
    ).toBe(false);

    expect(
      passwordUpdateSchema.safeParse({
        password: "BoxikSecure#2026",
        confirmPassword: "BoxikSecure#2026",
      }).success,
    ).toBe(true);
  });

  it("valida recuperación de contraseña y perfil de usuario", () => {
    expect(
      forgotPasswordSchema.safeParse({ email: "oper@test.local" }).success,
    ).toBe(true);
    expect(
      profileSchema.safeParse({
        fullName: "Sofía Pérez",
        phone: "+54 9 11 5555 0000",
        locale: "es-AR",
      }).success,
    ).toBe(true);
  });
});
