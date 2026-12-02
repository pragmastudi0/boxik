import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { loginSchema, type LoginValues } from "@/features/auth/schemas";
import { useAuth } from "@/features/auth/useAuth";
import { BoxikLogoHorizontal } from "@/shared/components/BoxikIcons";
import { ConnectivityBanner } from "@/shared/components/ConnectivityBanner";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { FormField } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

export function LoginPage() {
  const { user, loading, signIn, configured } = useAuth();
  const isOnline = useOnlineStatus();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState<string | null>(null);

  const redirectTo =
    (location.state as { from?: string } | null)?.from ?? "/espacios";

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  if (!loading && user) {
    return <Navigate to={redirectTo} replace />;
  }

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await signIn(values.email, values.password);
      void navigate(redirectTo, { replace: true });
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : "No pudimos iniciar sesión.",
      );
    }
  });

  return (
    <div
      className="min-h-screen flex flex-col justify-between"
      style={{ backgroundColor: "var(--fondo)", color: "var(--texto)" }}
    >
      <ConnectivityBanner />

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <Card className="w-full max-w-[420px] p-6 md:p-7 space-y-6">
          <div className="space-y-2">
            <BoxikLogoHorizontal height={28} variant="color" />
            <h1 className="font-display text-[22px] leading-[28px] pt-2">
              Iniciar sesión
            </h1>
            <p className="text-[14px] text-[var(--texto-3)]">
              Ingresá con tu cuenta invitada para operar tu espacio de trabajo.
            </p>
          </div>

          {!configured && (
            <Alert variant="danger">
              <span>
                Falta configurar las variables locales de Supabase en{" "}
                <code>.env.local</code>.
              </span>
            </Alert>
          )}

          {serverError && (
            <Alert variant="danger" role="alert">
              <span>{serverError}</span>
            </Alert>
          )}

          <form
            onSubmit={(e) => {
              void onSubmit(e);
            }}
            className="space-y-4"
            noValidate
          >
            <FormField
              label="Correo electrónico"
              htmlFor="login-email"
              error={errors.email?.message}
              required
            >
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="nombre@lavadero.com"
                {...register("email")}
              />
            </FormField>

            <FormField
              label="Contraseña"
              htmlFor="login-password"
              error={errors.password?.message}
              required
            >
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                placeholder="Tu contraseña"
                {...register("password")}
              />
            </FormField>

            <Button
              type="submit"
              className="w-full"
              disabled={!isOnline || !configured || isSubmitting}
            >
              {isSubmitting ? "Ingresando…" : "Entrar a Boxik"}
            </Button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--borde)] text-[13px]">
            <Link
              to="/recuperar-clave"
              className="font-medium text-[var(--texto-2)] hover:text-[var(--texto)] underline"
            >
              Olvidé mi contraseña
            </Link>
            <a
              href="/platform.html"
              className="text-[var(--texto-3)] hover:text-[var(--texto)]"
            >
              Consola PRAGMA
            </a>
          </div>

          <p className="text-[12px] text-[var(--texto-3)] leading-[18px]">
            El acceso a Boxik es exclusivamente por invitación de tu empresa o
            del equipo administrador de plataforma.
          </p>
        </Card>
      </main>
    </div>
  );
}
