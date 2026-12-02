import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import {
  loginSchema,
  passwordUpdateSchema,
  type LoginValues,
  type PasswordUpdateValues,
} from "@/features/auth/schemas";
import { useAuth } from "@/features/auth/useAuth";
import { BoxikLogoHorizontal } from "@/shared/components/BoxikIcons";
import { ConnectivityBanner } from "@/shared/components/ConnectivityBanner";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { FormField } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

export function AcceptInvitationPage() {
  const { token = "" } = useParams();
  const [searchParams] = useSearchParams();
  const modeActivate = searchParams.get("mode") === "activate";
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, signIn, signOut, updatePassword } = useAuth();
  const isOnline = useOnlineStatus();
  const supabase = getSupabaseClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);

  const previewQuery = useQuery({
    queryKey: ["invitation-preview", token],
    enabled: Boolean(supabase && token.length >= 16),
    queryFn: async () => {
      if (!supabase) return null;
      const { data, error } = await supabase.rpc("get_invitation_preview", {
        p_token: token,
      });
      if (error) throw error;
      return data[0] ?? null;
    },
  });

  const activateForm = useForm<PasswordUpdateValues>({
    resolver: zodResolver(passwordUpdateSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const signInForm = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const handleAccept = async () => {
    if (!supabase) return;
    setActionError(null);
    setAccepting(true);
    try {
      const { data, error } = await supabase.rpc("accept_invitation", {
        p_token: token,
      });
      const accepted = data?.[0];
      if (error || !accepted) {
        setActionError(mapDatabaseErrorMessage(error));
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["auth"] });
      toast.success(`Te sumaste a ${accepted.workspace_name}.`);
      void navigate(`/w/${accepted.workspace_slug}`, { replace: true });
    } finally {
      setAccepting(false);
    }
  };

  const handleActivateAndAccept = activateForm.handleSubmit(async (values) => {
    setActionError(null);
    try {
      await updatePassword(values.password);
      await handleAccept();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "No pudimos activar tu cuenta.",
      );
    }
  });

  const handleSignInToAccept = signInForm.handleSubmit(async (values) => {
    setActionError(null);
    try {
      await signIn(values.email, values.password);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Credenciales inválidas.",
      );
    }
  });

  const preview = previewQuery.data;

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: "var(--fondo)", color: "var(--texto)" }}
    >
      <ConnectivityBanner />
      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <Card className="w-full max-w-[460px] p-6 md:p-7 space-y-5">
          <BoxikLogoHorizontal height={28} variant="color" />

          {previewQuery.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : !preview ? (
            <div className="space-y-4">
              <h1 className="font-display text-[22px]">Invitación inválida</h1>
              <Alert variant="danger">
                <span>
                  El enlace no existe o está incompleto. Pedile un nuevo enlace
                  al administrador de tu espacio.
                </span>
              </Alert>
              <Link to="/login" className="text-[13px] font-medium underline">
                Ir a iniciar sesión
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="font-display text-[22px] leading-[28px]">
                    Invitación a {preview.workspace_name}
                  </h1>
                  <Badge variant={preview.is_valid ? "success" : "warning"}>
                    {preview.is_valid ? preview.role_name : preview.status}
                  </Badge>
                </div>
                <p className="text-[13px] text-[var(--texto-3)]">
                  Destinatario:{" "}
                  <span className="font-mono-data">{preview.masked_email}</span>
                </p>
              </div>

              {!preview.is_valid ? (
                <Alert variant="warning">
                  <span>
                    {preview.status === "accepted" &&
                      "Esta invitación ya fue aceptada."}
                    {preview.status === "revoked" &&
                      "Esta invitación fue revocada por un administrador."}
                    {preview.status === "expired" &&
                      "Esta invitación venció. Solicitá una nueva."}
                    {preview.status === "workspace_inactive" &&
                      "Este espacio de trabajo no se encuentra activo."}
                  </span>
                </Alert>
              ) : !user ? (
                <div className="space-y-4">
                  <Alert variant="info">
                    <span>
                      Iniciá sesión con tu cuenta invitada para aceptar el
                      acceso como <strong>{preview.role_name}</strong>.
                    </span>
                  </Alert>
                  {actionError && (
                    <Alert variant="danger">
                      <span>{actionError}</span>
                    </Alert>
                  )}
                  <form
                    onSubmit={(e) => {
                      void handleSignInToAccept(e);
                    }}
                    className="space-y-3"
                    noValidate
                  >
                    <FormField
                      label="Correo electrónico"
                      htmlFor="invite-login-email"
                      error={signInForm.formState.errors.email?.message}
                      required
                    >
                      <Input
                        id="invite-login-email"
                        type="email"
                        {...signInForm.register("email")}
                      />
                    </FormField>
                    <FormField
                      label="Contraseña"
                      htmlFor="invite-login-password"
                      error={signInForm.formState.errors.password?.message}
                      required
                    >
                      <Input
                        id="invite-login-password"
                        type="password"
                        {...signInForm.register("password")}
                      />
                    </FormField>
                    <Button
                      type="submit"
                      className="w-full"
                      disabled={!isOnline || signInForm.formState.isSubmitting}
                    >
                      {signInForm.formState.isSubmitting
                        ? "Ingresando…"
                        : "Iniciar sesión para aceptar"}
                    </Button>
                  </form>
                </div>
              ) : (
                <div className="space-y-4">
                  {actionError && (
                    <Alert variant="danger">
                      <span>{actionError}</span>
                    </Alert>
                  )}

                  {modeActivate ? (
                    <form
                      onSubmit={(e) => {
                        void handleActivateAndAccept(e);
                      }}
                      className="space-y-3"
                      noValidate
                    >
                      <p className="text-[13px] text-[var(--texto-2)]">
                        Definí tu contraseña de acceso para{" "}
                        <strong className="font-mono-data">{user.email}</strong>
                        .
                      </p>
                      <FormField
                        label="Contraseña (mínimo 10 caracteres)"
                        htmlFor="activate-pw"
                        error={activateForm.formState.errors.password?.message}
                        required
                      >
                        <Input
                          id="activate-pw"
                          type="password"
                          autoComplete="new-password"
                          {...activateForm.register("password")}
                        />
                      </FormField>
                      <FormField
                        label="Confirmar contraseña"
                        htmlFor="activate-pw-confirm"
                        error={
                          activateForm.formState.errors.confirmPassword?.message
                        }
                        required
                      >
                        <Input
                          id="activate-pw-confirm"
                          type="password"
                          autoComplete="new-password"
                          {...activateForm.register("confirmPassword")}
                        />
                      </FormField>
                      <Button
                        type="submit"
                        className="w-full"
                        disabled={
                          !isOnline ||
                          activateForm.formState.isSubmitting ||
                          accepting
                        }
                      >
                        {accepting
                          ? "Activando acceso…"
                          : "Activar cuenta y entrar al espacio"}
                      </Button>
                    </form>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-[13px] text-[var(--texto-2)]">
                        Sesión iniciada como{" "}
                        <strong className="font-mono-data">{user.email}</strong>
                        .
                      </p>
                      <Button
                        type="button"
                        className="w-full"
                        disabled={!isOnline || accepting}
                        onClick={() => {
                          void handleAccept();
                        }}
                      >
                        {accepting
                          ? "Aceptando invitación…"
                          : `Aceptar invitación como ${preview.role_name}`}
                      </Button>
                      <Button
                        type="button"
                        variant="tertiary"
                        className="w-full"
                        onClick={() => {
                          void signOut();
                        }}
                      >
                        Cambiar de cuenta
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
