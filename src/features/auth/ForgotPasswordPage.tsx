import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router";
import {
  forgotPasswordSchema,
  type ForgotPasswordValues,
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

export function ForgotPasswordPage() {
  const { requestPasswordReset } = useAuth();
  const isOnline = useOnlineStatus();
  const [sent, setSent] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setErrorMsg(null);
    try {
      await requestPasswordReset(values.email);
      setSent(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Error enviando el correo.",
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
              Recuperar contraseña
            </h1>
            <p className="text-[14px] text-[var(--texto-3)]">
              Te enviaremos un enlace seguro para definir una nueva contraseña.
            </p>
          </div>

          {sent ? (
            <Alert variant="success">
              <span>
                Si existe una cuenta activa asociada a ese correo, recibirás el
                enlace de restablecimiento en tu bandeja (en local: Mailpit).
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
                label="Correo electrónico"
                htmlFor="forgot-email"
                error={errors.email?.message}
                required
              >
                <Input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  placeholder="nombre@lavadero.com"
                  {...register("email")}
                />
              </FormField>

              <Button
                type="submit"
                className="w-full"
                disabled={!isOnline || isSubmitting}
              >
                {isSubmitting ? "Enviando…" : "Enviar enlace de recuperación"}
              </Button>
            </form>
          )}

          <div className="pt-2 border-t border-[var(--borde)] text-[13px]">
            <Link to="/login" className="font-medium underline">
              Volver a iniciar sesión
            </Link>
          </div>
        </Card>
      </main>
    </div>
  );
}
