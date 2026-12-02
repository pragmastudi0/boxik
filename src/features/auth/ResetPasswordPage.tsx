import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import {
  passwordUpdateSchema,
  type PasswordUpdateValues,
} from "@/features/auth/schemas";
import { useAuth } from "@/features/auth/useAuth";
import { BoxikLogoHorizontal } from "@/shared/components/BoxikIcons";
import { ConnectivityBanner } from "@/shared/components/ConnectivityBanner";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { FormField } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

export function ResetPasswordPage() {
  const { user, loading, updatePassword } = useAuth();
  const isOnline = useOnlineStatus();
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<PasswordUpdateValues>({
    resolver: zodResolver(passwordUpdateSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setErrorMsg(null);
    try {
      await updatePassword(values.password);
      toast.success("Contraseña actualizada correctamente.");
      void navigate("/espacios", { replace: true });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "No pudimos actualizar la contraseña.",
      );
    }
  });

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: "var(--fondo)", color: "var(--texto)" }}
    >
      <ConnectivityBanner />
      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <Card className="w-full max-w-[420px] p-6 md:p-7 space-y-5">
          <BoxikLogoHorizontal height={28} variant="color" />
          <div className="space-y-1">
            <h1 className="font-display text-[22px] leading-[28px]">
              Nueva contraseña
            </h1>
            <p className="text-[14px] text-[var(--texto-3)]">
              Definí una contraseña segura de al menos 10 caracteres.
            </p>
          </div>

          {!loading && !user ? (
            <Alert variant="warning">
              <span>
                El enlace de recuperación no es válido o venció. Solicitá un
                nuevo correo desde{" "}
                <Link to="/recuperar-clave" className="underline font-medium">
                  recuperar contraseña
                </Link>
                .
              </span>
            </Alert>
          ) : (
            <form
              onSubmit={(e) => {
                void onSubmit(e);
              }}
              className="space-y-4"
              noValidate
            >
              {errorMsg && (
                <Alert variant="danger">
                  <span>{errorMsg}</span>
                </Alert>
              )}

              <FormField
                label="Nueva contraseña"
                htmlFor="reset-password"
                error={errors.password?.message}
                required
              >
                <Input
                  id="reset-password"
                  type="password"
                  autoComplete="new-password"
                  {...register("password")}
                />
              </FormField>

              <FormField
                label="Confirmar contraseña"
                htmlFor="reset-confirm"
                error={errors.confirmPassword?.message}
                required
              >
                <Input
                  id="reset-confirm"
                  type="password"
                  autoComplete="new-password"
                  {...register("confirmPassword")}
                />
              </FormField>

              <Button
                type="submit"
                className="w-full"
                disabled={!isOnline || loading || isSubmitting}
              >
                {isSubmitting ? "Guardando…" : "Guardar contraseña"}
              </Button>
            </form>
          )}
        </Card>
      </main>
    </div>
  );
}
