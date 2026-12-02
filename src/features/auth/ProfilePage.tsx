import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router";
import { toast } from "sonner";
import {
  passwordUpdateSchema,
  profileSchema,
  type PasswordUpdateValues,
  type ProfileValues,
} from "@/features/auth/schemas";
import { useAuth } from "@/features/auth/useAuth";
import { BoxikLogoHorizontal } from "@/shared/components/BoxikIcons";
import { ConnectivityBanner } from "@/shared/components/ConnectivityBanner";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { normalizePhoneToE164 } from "@/shared/lib/phone";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { FormField } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

export function ProfilePage() {
  const { user, profile, refreshProfile, signOut, updatePassword } = useAuth();
  const isOnline = useOnlineStatus();
  const supabase = getSupabaseClient();
  const [profileErr, setProfileErr] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  const profileForm = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    values: {
      fullName: profile?.full_name ?? "",
      phone: profile?.phone_e164 ?? "",
      locale: profile?.locale === "es-ES" ? "es-ES" : "es-AR",
    },
  });

  const pwForm = useForm<PasswordUpdateValues>({
    resolver: zodResolver(passwordUpdateSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const saveProfile = profileForm.handleSubmit(async (values) => {
    if (!supabase || !user) return;
    setProfileErr(null);

    let normalizedPhone: string | null = null;
    if (values.phone && values.phone.trim().length > 0) {
      const parsed = normalizePhoneToE164(values.phone);
      if (!parsed.valid || !parsed.e164) {
        setProfileErr(
          parsed.error ?? "Ingresá un teléfono válido (ej. +54 9 11 ...).",
        );
        return;
      }
      normalizedPhone = parsed.e164;
    }

    const { error } = await supabase
      .from("user_profiles")
      .update({
        full_name: values.fullName.trim(),
        phone_e164: normalizedPhone,
        locale: values.locale,
      })
      .eq("id", user.id);

    if (error) {
      setProfileErr(mapDatabaseErrorMessage(error));
      return;
    }

    await refreshProfile();
    toast.success("Perfil actualizado.");
  });

  const savePassword = pwForm.handleSubmit(async (values) => {
    setPwErr(null);
    try {
      await updatePassword(values.password);
      pwForm.reset();
      toast.success("Contraseña actualizada.");
    } catch (err) {
      setPwErr(
        err instanceof Error ? err.message : "Error cambiando contraseña.",
      );
    }
  });

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: "var(--fondo)", color: "var(--texto)" }}
    >
      <ConnectivityBanner />

      <header className="border-b border-[var(--borde)] bg-[var(--superficie)]">
        <div className="max-w-[920px] mx-auto px-4 h-16 flex items-center justify-between">
          <BoxikLogoHorizontal height={24} variant="color" />
          <div className="flex items-center gap-3">
            <Link to="/espacios" className="text-[13px] font-medium underline">
              Mis espacios
            </Link>
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => {
                void signOut();
              }}
            >
              Cerrar sesión
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-[920px] w-full mx-auto px-4 py-8 space-y-6">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">Tu perfil</h1>
          <p className="text-[14px] text-[var(--texto-3)]">
            Identidad personal compartida entre tus espacios de trabajo en
            Boxik.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="p-5 space-y-4">
            <h2 className="text-[16px] font-semibold">Datos personales</h2>
            {profileErr && (
              <Alert variant="danger">
                <span>{profileErr}</span>
              </Alert>
            )}
            <form
              onSubmit={(e) => {
                void saveProfile(e);
              }}
              className="space-y-3"
              noValidate
            >
              <FormField label="Correo" htmlFor="prof-email">
                <Input
                  id="prof-email"
                  value={user?.email ?? ""}
                  disabled
                  readOnly
                />
              </FormField>

              <FormField
                label="Nombre completo"
                htmlFor="prof-name"
                error={profileForm.formState.errors.fullName?.message}
                required
              >
                <Input id="prof-name" {...profileForm.register("fullName")} />
              </FormField>

              <FormField
                label="Teléfono"
                htmlFor="prof-phone"
                error={profileForm.formState.errors.phone?.message}
              >
                <Input
                  id="prof-phone"
                  placeholder="+54 9 11 5555-0000"
                  {...profileForm.register("phone")}
                />
              </FormField>

              <Button
                type="submit"
                disabled={!isOnline || profileForm.formState.isSubmitting}
              >
                {profileForm.formState.isSubmitting
                  ? "Guardando…"
                  : "Guardar perfil"}
              </Button>
            </form>
          </Card>

          <Card className="p-5 space-y-4">
            <h2 className="text-[16px] font-semibold">Seguridad de acceso</h2>
            {pwErr && (
              <Alert variant="danger">
                <span>{pwErr}</span>
              </Alert>
            )}
            <form
              onSubmit={(e) => {
                void savePassword(e);
              }}
              className="space-y-3"
              noValidate
            >
              <FormField
                label="Nueva contraseña"
                htmlFor="prof-pw"
                error={pwForm.formState.errors.password?.message}
                required
              >
                <Input
                  id="prof-pw"
                  type="password"
                  autoComplete="new-password"
                  {...pwForm.register("password")}
                />
              </FormField>
              <FormField
                label="Confirmar contraseña"
                htmlFor="prof-pw2"
                error={pwForm.formState.errors.confirmPassword?.message}
                required
              >
                <Input
                  id="prof-pw2"
                  type="password"
                  autoComplete="new-password"
                  {...pwForm.register("confirmPassword")}
                />
              </FormField>
              <Button
                type="submit"
                disabled={!isOnline || pwForm.formState.isSubmitting}
              >
                {pwForm.formState.isSubmitting
                  ? "Actualizando…"
                  : "Cambiar contraseña"}
              </Button>
            </form>

            <div className="pt-4 border-t border-[var(--borde)]">
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                disabled={!isOnline}
                onClick={() => {
                  void signOut("global").then(() => {
                    toast.info("Se cerraron todas tus sesiones activas.");
                  });
                }}
              >
                Cerrar sesión en todos los dispositivos
              </Button>
            </div>
          </Card>
        </div>
      </main>
    </div>
  );
}
