import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { loginSchema, type LoginValues } from "@/features/auth/schemas";
import { AuditRetentionPanel } from "@/features/platform-admin/AuditRetentionPanel";
import { PlatformOnboarding } from "@/features/platform-admin/PlatformOnboarding";
import { PlatformPlansSection } from "@/features/platform-admin/PlatformPlansSection";
import {
  createPlatformWorkspaceSchema,
  suspendWorkspaceSchema,
  type CreatePlatformWorkspaceValues,
  type SuspendWorkspaceValues,
} from "@/features/platform-admin/schemas";
import { BoxikLogoHorizontal } from "@/shared/components/BoxikIcons";
import { ConnectivityBanner } from "@/shared/components/ConnectivityBanner";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { resetWorkspaceCache } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { FormField } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

export function PlatformConsoleApp() {
  const supabase = getSupabaseClient();
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();

  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(Boolean(supabase));
  const [loginError, setLoginError] = useState<string | null>(null);

  // MFA state
  const [enrolledFactor, setEnrolledFactor] = useState<{
    id: string;
    qrCode: string;
    secret: string;
  } | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [mfaBusy, setMfaBusy] = useState(false);

  // Dialog states
  const [createOpen, setCreateOpen] = useState(false);
  const [suspendTarget, setSuspendTarget] = useState<{
    workspace_id: string;
    name: string;
  } | null>(null);
  const [inviteOwnerTarget, setInviteOwnerTarget] = useState<{
    workspace_id: string;
    name: string;
  } | null>(null);
  const [inviteOwnerEmail, setInviteOwnerEmail] = useState("");
  const [retentionDaysInput, setRetentionDaysInput] = useState("731");

  useEffect(() => {
    if (!supabase) {
      return;
    }

    let mounted = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        setSession(data.session);
        setAuthLoading(false);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        if (event === "SIGNED_OUT") {
          void resetWorkspaceCache(queryClient);
          setEnrolledFactor(null);
        }
        if (mounted) {
          setSession(nextSession);
          setAuthLoading(false);
        }
      },
    );

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [queryClient, supabase]);

  const platformStatusQuery = useQuery({
    queryKey: [
      "platform",
      "status",
      session?.user.id ?? "anon",
      session ? session.access_token.slice(-12) : "",
    ],
    enabled: Boolean(supabase && session?.user.id),
    queryFn: async () => {
      if (!supabase) return null;
      const { data, error } = await supabase.rpc("get_my_platform_status");
      if (error) throw error;
      return data[0] ?? null;
    },
  });

  const status = platformStatusQuery.data;
  const isPlatformAdmin = Boolean(status?.is_platform_admin);
  const requiresMfa = Boolean(status?.requires_mfa);
  const isAal2 = isPlatformAdmin && !requiresMfa;

  const factorsQuery = useQuery({
    queryKey: ["platform", "mfa-factors", session?.user.id ?? "anon"],
    enabled: Boolean(supabase && session && isPlatformAdmin && requiresMfa),
    queryFn: async () => {
      if (!supabase) return [];
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) throw error;
      return data.totp;
    },
  });

  const metricsQuery = useQuery({
    queryKey: ["platform", "metrics"],
    enabled: Boolean(supabase && isAal2),
    queryFn: async () => {
      if (!supabase) return null;
      const [{ data, error }, { data: opData, error: opErr }] =
        await Promise.all([
          supabase.rpc("platform_metrics"),
          supabase.rpc("platform_operational_summary"),
        ]);
      if (error) throw error;
      if (opErr) throw opErr;
      const row = data[0] ?? null;
      const opRow = opData[0] ?? null;
      if (row) {
        setRetentionDaysInput(String(row.audit_retention_days));
      }
      return row ? { ...row, op: opRow } : null;
    },
  });

  const workspacesQuery = useQuery({
    queryKey: ["platform", "workspaces"],
    enabled: Boolean(supabase && isAal2),
    queryFn: async () => {
      if (!supabase) return [];
      const { data, error } = await supabase.rpc("platform_list_workspaces");
      if (error) throw error;
      return data;
    },
  });

  const platformLogsQuery = useQuery({
    queryKey: ["platform", "audit-logs"],
    enabled: Boolean(supabase && isAal2),
    queryFn: async () => {
      if (!supabase) return [];
      const { data, error } = await supabase
        .from("audit_logs")
        .select("id, action, entity_type, entity_id, after, created_at")
        .is("workspace_id", null)
        .order("created_at", { ascending: false })
        .limit(40);
      if (error) throw error;
      return data;
    },
  });

  const loginForm = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const createWsForm = useForm<CreatePlatformWorkspaceValues>({
    resolver: zodResolver(createPlatformWorkspaceSchema),
    defaultValues: {
      organizationDisplayName: "",
      workspaceName: "",
      workspaceSlug: "",
      ownerEmail: "",
    },
  });

  const suspendForm = useForm<SuspendWorkspaceValues>({
    resolver: zodResolver(suspendWorkspaceSchema),
    defaultValues: { reason: "" },
  });

  const refreshPlatformData = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["platform"] });
  }, [queryClient]);

  const handleLogin = loginForm.handleSubmit(async (values) => {
    if (!supabase) return;
    setLoginError(null);
    const { error } = await supabase.auth.signInWithPassword({
      email: values.email.trim().toLowerCase(),
      password: values.password,
    });
    if (error) {
      setLoginError("Credenciales inválidas para consola de plataforma.");
    }
  });

  const handleSignOut = async () => {
    await resetWorkspaceCache(queryClient);
    setEnrolledFactor(null);
    setSession(null);
    if (supabase) {
      await supabase.auth.signOut();
    }
  };

  const handleEnrollTotp = async () => {
    if (!supabase) return;
    setMfaError(null);
    setMfaBusy(true);
    try {
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `Boxik Platform ${Date.now().toString().slice(-4)}`,
      });
      if (error) {
        setMfaError(error.message);
        return;
      }
      setEnrolledFactor({
        id: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
      });
    } finally {
      setMfaBusy(false);
    }
  };

  const handleVerifyTotp = async (factorId: string) => {
    if (!supabase) return;
    setMfaError(null);
    setMfaBusy(true);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId,
        code: totpCode.trim(),
      });
      if (error) {
        setMfaError("Código TOTP inválido. Verificá tu app autenticadora.");
        return;
      }
      const { data: sessionData } = await supabase.auth.getSession();
      setSession(sessionData.session);
      setTotpCode("");
      setEnrolledFactor(null);
      await refreshPlatformData();
      toast.success("Verificación MFA completada (aal2).");
    } finally {
      setMfaBusy(false);
    }
  };

  const handleCreateWorkspace = createWsForm.handleSubmit(async (values) => {
    if (!supabase) return;
    const res = await supabase.functions.invoke<{
      ok?: boolean;
      error?: string;
      workspace_name?: string;
      invite_path?: string | null;
    }>("boxik-invite-user", {
      body: {
        action: "platform_create_workspace",
        organization_display_name: values.organizationDisplayName.trim(),
        workspace_name: values.workspaceName.trim(),
        workspace_slug: values.workspaceSlug.trim().toLowerCase(),
        owner_email: values.ownerEmail?.trim() || null,
        idempotency_key: crypto.randomUUID(),
        app_origin: window.location.origin,
      },
    });

    if (Boolean(res.error) || !res.data?.ok) {
      toast.error(
        res.data?.error
          ? mapDatabaseErrorMessage({ message: res.data.error })
          : "No pudimos crear el lavadero.",
      );
      return;
    }

    toast.success(
      `Espacio "${res.data.workspace_name ?? values.workspaceName}" creado.`,
    );
    createWsForm.reset();
    setCreateOpen(false);
    await refreshPlatformData();
  });

  const handleSuspendWorkspace = suspendForm.handleSubmit(async (values) => {
    if (!supabase || !suspendTarget) return;
    const { error } = await supabase.rpc("suspend_workspace", {
      p_workspace_id: suspendTarget.workspace_id,
      p_reason: values.reason.trim(),
    });
    if (error) {
      toast.error(mapDatabaseErrorMessage(error));
      return;
    }
    toast.success(`Espacio "${suspendTarget.name}" suspendido.`);
    suspendForm.reset();
    setSuspendTarget(null);
    await refreshPlatformData();
  });

  const handleReactivateWorkspace = async (wsId: string, name: string) => {
    if (!supabase) return;
    const { error } = await supabase.rpc("reactivate_workspace", {
      p_workspace_id: wsId,
    });
    if (error) {
      toast.error(mapDatabaseErrorMessage(error));
      return;
    }
    toast.success(`Espacio "${name}" reactivado.`);
    await refreshPlatformData();
  };

  const handlePlatformInviteOwner = async () => {
    if (!supabase || !inviteOwnerTarget || !inviteOwnerEmail.trim()) return;
    const res = await supabase.functions.invoke<{
      ok?: boolean;
      error?: string;
    }>("boxik-invite-user", {
      body: {
        action: "platform_invite_owner",
        workspace_id: inviteOwnerTarget.workspace_id,
        email: inviteOwnerEmail.trim().toLowerCase(),
        app_origin: window.location.origin,
      },
    });
    if (Boolean(res.error) || !res.data?.ok) {
      toast.error(
        res.data?.error
          ? mapDatabaseErrorMessage({ message: res.data.error })
          : "No pudimos enviar la invitación de Propietario.",
      );
      return;
    }
    toast.success("Invitación de Propietario enviada.");
    setInviteOwnerEmail("");
    setInviteOwnerTarget(null);
    await refreshPlatformData();
  };

  const handleUpdateRetention = async () => {
    if (!supabase) return;
    const days = Number.parseInt(retentionDaysInput, 10);
    if (Number.isNaN(days)) {
      toast.error("Ingresá una cantidad válida de días.");
      return;
    }
    const { error } = await supabase.rpc("platform_update_audit_retention", {
      p_retention_days: days,
    });
    if (error) {
      toast.error(mapDatabaseErrorMessage(error));
      return;
    }
    toast.success("Política de retención de auditoría actualizada.");
    await refreshPlatformData();
  };

  const verifiedFactors = factorsQuery.data ?? [];
  const activeFactorId = enrolledFactor?.id ?? verifiedFactors[0]?.id ?? null;

  return (
    <div
      className="min-h-screen flex flex-col justify-between"
      style={{ backgroundColor: "#101418", color: "#F5F6F6" }}
    >
      <ConnectivityBanner />

      <header className="border-b border-white/10 px-6 py-4">
        <div className="max-w-[1040px] w-full mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BoxikLogoHorizontal height={28} variant="negativo" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#FF5A1F]">
              Consola SUPERADMIN
            </span>
          </div>

          <div className="flex items-center gap-4">
            <a
              href="/"
              className="text-[13px] font-medium text-[#A9B0B6] hover:text-[#F5F6F6] underline"
            >
              Volver a la app operativa
            </a>
            {session && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  void handleSignOut();
                }}
              >
                Cerrar sesión
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-[1040px] w-full mx-auto px-6 py-8 flex-1 space-y-6">
        <div className="space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#FF5A1F]">
            PRAGMA Studio · Superficie aislada (sin Service Worker)
          </div>
          <h1 className="font-display text-[24px] leading-[32px] text-[#F5F6F6]">
            Panel SUPERADMIN de plataforma
          </h1>
        </div>

        {authLoading || (session && platformStatusQuery.isLoading) ? (
          <LoadingSkeleton rows={4} />
        ) : !session ? (
          <Card
            className="max-w-[440px] p-6 space-y-4"
            style={{
              backgroundColor: "#1A2026",
              borderColor: "rgba(245, 246, 246, 0.12)",
              color: "#F5F6F6",
            }}
          >
            <p className="text-[14px] text-[#A9B0B6]">
              Acceso administrativo exclusivo de PRAGMA Studio. Requiere cuenta
              autorizada en <code>platform_admins</code> y verificación MFA
              TOTP.
            </p>
            {loginError && (
              <Alert variant="danger">
                <span>{loginError}</span>
              </Alert>
            )}
            <form
              onSubmit={(e) => {
                void handleLogin(e);
              }}
              className="space-y-3"
              noValidate
            >
              <FormField
                label="Correo administrativo"
                htmlFor="plat-email"
                error={loginForm.formState.errors.email?.message}
                required
              >
                <Input
                  id="plat-email"
                  type="email"
                  placeholder="superadmin@pragma.test.local"
                  {...loginForm.register("email")}
                />
              </FormField>
              <FormField
                label="Contraseña"
                htmlFor="plat-pw"
                error={loginForm.formState.errors.password?.message}
                required
              >
                <Input
                  id="plat-pw"
                  type="password"
                  {...loginForm.register("password")}
                />
              </FormField>
              <Button
                type="submit"
                className="w-full"
                disabled={!isOnline || loginForm.formState.isSubmitting}
              >
                {loginForm.formState.isSubmitting
                  ? "Verificando…"
                  : "Ingresar a consola"}
              </Button>
            </form>
          </Card>
        ) : !isPlatformAdmin ? (
          <Card
            className="max-w-[540px] p-6 space-y-4"
            style={{
              backgroundColor: "#1A2026",
              borderColor: "rgba(245, 246, 246, 0.12)",
              color: "#F5F6F6",
            }}
          >
            <Alert variant="danger">
              <span>
                Acceso denegado: la cuenta{" "}
                <strong className="font-mono-data">{session.user.email}</strong>{" "}
                no tiene permisos de SUPERADMIN de plataforma.
              </span>
            </Alert>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                void handleSignOut();
              }}
            >
              Cerrar sesión
            </Button>
          </Card>
        ) : requiresMfa ? (
          <Card
            className="max-w-[520px] p-6 space-y-4"
            style={{
              backgroundColor: "#1A2026",
              borderColor: "rgba(245, 246, 246, 0.12)",
              color: "#F5F6F6",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[18px] font-semibold">
                Verificación MFA obligatoria (TOTP)
              </h2>
              <Badge variant="warning">AAL1 → AAL2 requerido</Badge>
            </div>
            <p className="text-[13px] text-[#A9B0B6]">
              Por seguridad (D-07), todas las operaciones de SUPERADMIN exigen
              segundo factor TOTP validado en PostgreSQL.
            </p>

            {mfaError && (
              <Alert variant="danger">
                <span>{mfaError}</span>
              </Alert>
            )}

            {!activeFactorId ? (
              <Button
                type="button"
                disabled={!isOnline || mfaBusy}
                onClick={() => {
                  void handleEnrollTotp();
                }}
              >
                {mfaBusy ? "Generando clave TOTP…" : "Configurar MFA TOTP"}
              </Button>
            ) : (
              <div className="space-y-4">
                {enrolledFactor && (
                  <div className="space-y-2 p-3 rounded-[10px] bg-black/30 border border-white/10">
                    <div className="bg-white p-2 rounded-[8px] w-fit">
                      <img
                        src={enrolledFactor.qrCode}
                        alt="Código QR para app autenticadora TOTP"
                        width={160}
                        height={160}
                      />
                    </div>
                    <div className="text-[12px] text-[#A9B0B6]">
                      Secreto manual:{" "}
                      <code className="font-mono-data text-[#F5F6F6]">
                        {enrolledFactor.secret}
                      </code>
                    </div>
                  </div>
                )}

                <FormField label="Código de 6 dígitos" htmlFor="totp-code">
                  <Input
                    id="totp-code"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="123456"
                    value={totpCode}
                    onChange={(e) => {
                      setTotpCode(e.target.value);
                    }}
                  />
                </FormField>

                <Button
                  type="button"
                  disabled={!isOnline || mfaBusy || totpCode.trim().length < 6}
                  onClick={() => {
                    void handleVerifyTotp(activeFactorId);
                  }}
                >
                  {mfaBusy ? "Validando…" : "Verificar MFA y entrar"}
                </Button>
              </div>
            )}
          </Card>
        ) : (
          <PlatformOnboarding userId={session.user.id}>
            <div className="space-y-6">
              {/* Métricas agregadas (sin datos operativos ni impersonación — D-09) */}
              <div
                className="grid grid-cols-2 md:grid-cols-5 gap-4"
                data-tour="platform-metrics"
              >
                <Card
                  className="p-4"
                  style={{
                    backgroundColor: "#1A2026",
                    borderColor: "rgba(245, 246, 246, 0.12)",
                    color: "#F5F6F6",
                  }}
                >
                  <div className="text-[12px] text-[#A9B0B6]">
                    Organizaciones
                  </div>
                  <div className="text-[24px] font-bold">
                    {metricsQuery.data?.total_organizations ?? "—"}
                  </div>
                </Card>
                <Card
                  className="p-4"
                  style={{
                    backgroundColor: "#1A2026",
                    borderColor: "rgba(245, 246, 246, 0.12)",
                    color: "#F5F6F6",
                  }}
                >
                  <div className="text-[12px] text-[#A9B0B6]">
                    Espacios activos
                  </div>
                  <div className="text-[24px] font-bold text-[#1F9E68]">
                    {metricsQuery.data?.active_workspaces ?? "—"}
                  </div>
                </Card>
                <Card
                  className="p-4"
                  style={{
                    backgroundColor: "#1A2026",
                    borderColor: "rgba(245, 246, 246, 0.12)",
                    color: "#F5F6F6",
                  }}
                >
                  <div className="text-[12px] text-[#A9B0B6]">Suspendidos</div>
                  <div className="text-[24px] font-bold text-[#F59E0B]">
                    {metricsQuery.data?.suspended_workspaces ?? "—"}
                  </div>
                </Card>
                <Card
                  className="p-4"
                  style={{
                    backgroundColor: "#1A2026",
                    borderColor: "rgba(245, 246, 246, 0.12)",
                    color: "#F5F6F6",
                  }}
                >
                  <div className="text-[12px] text-[#A9B0B6]">
                    Miembros activos
                  </div>
                  <div className="text-[24px] font-bold">
                    {metricsQuery.data?.total_active_members ?? "—"}
                  </div>
                </Card>
                <Card
                  className="p-4"
                  style={{
                    backgroundColor: "#1A2026",
                    borderColor: "rgba(245, 246, 246, 0.12)",
                    color: "#F5F6F6",
                  }}
                >
                  <div className="text-[12px] text-[#A9B0B6]">
                    Turnos agregados (30d)
                  </div>
                  <div className="text-[24px] font-bold">
                    {metricsQuery.data?.op?.total_appointments_30d ?? "—"}
                  </div>
                </Card>
              </div>

              {/* Empresas y Workspaces */}
              <Card
                data-tour="platform-workspaces"
                className="p-5 space-y-4"
                style={{
                  backgroundColor: "#1A2026",
                  borderColor: "rgba(245, 246, 246, 0.12)",
                  color: "#F5F6F6",
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-[18px] font-semibold">
                    Empresas y lavaderos registrados
                  </h2>
                  <Button
                    data-tour="platform-new-workspace"
                    type="button"
                    disabled={!isOnline}
                    onClick={() => {
                      setCreateOpen(true);
                    }}
                  >
                    Nuevo lavadero
                  </Button>
                </div>

                <div className="divide-y divide-white/10">
                  {(workspacesQuery.data ?? []).map((ws) => (
                    <div
                      key={ws.workspace_id}
                      className="py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-[15px]">
                            {ws.name}
                          </span>
                          <Badge
                            variant={
                              ws.status === "active" ? "success" : "warning"
                            }
                          >
                            {ws.status === "active" ? "Activo" : "Suspendido"}
                          </Badge>
                          <span className="text-[12px] font-mono-data text-[#A9B0B6]">
                            /{ws.slug}
                          </span>
                        </div>
                        <div className="text-[12px] text-[#A9B0B6]">
                          {ws.organization_name} · {ws.active_members_count}{" "}
                          miembros · {ws.pending_invitations_count} invitaciones
                          pendientes
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {ws.status === "active" ? (
                          <>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={!isOnline}
                              onClick={() => {
                                setInviteOwnerTarget({
                                  workspace_id: ws.workspace_id,
                                  name: ws.name,
                                });
                              }}
                            >
                              Invitar Owner
                            </Button>
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              disabled={!isOnline}
                              onClick={() => {
                                setSuspendTarget({
                                  workspace_id: ws.workspace_id,
                                  name: ws.name,
                                });
                              }}
                            >
                              Suspender
                            </Button>
                          </>
                        ) : (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={!isOnline}
                            onClick={() => {
                              void handleReactivateWorkspace(
                                ws.workspace_id,
                                ws.name,
                              );
                            }}
                          >
                            Reactivar
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              <div data-tour="platform-plans">
                <PlatformPlansSection
                  organizations={[
                    ...new Map(
                      (workspacesQuery.data ?? []).map((ws) => [
                        ws.organization_id,
                        { id: ws.organization_id, name: ws.organization_name },
                      ]),
                    ).values(),
                  ]}
                  onChanged={refreshPlatformData}
                />
              </div>

              {/* Política retención auditoría (D-10) y log administrativo */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card
                  data-tour="platform-retention"
                  className="p-5 space-y-3"
                  style={{
                    backgroundColor: "#1A2026",
                    borderColor: "rgba(245, 246, 246, 0.12)",
                    color: "#F5F6F6",
                  }}
                >
                  <h2 className="text-[16px] font-semibold">
                    Retención de auditoría (D-16)
                  </h2>
                  <p className="text-[13px] text-[#A9B0B6]">
                    Auditoría operativa general. Plazo actual:{" "}
                    {metricsQuery.data?.audit_retention_days ?? "—"} días
                    (mínimo 180, máximo 3650).
                  </p>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      min={180}
                      aria-label="Días de retención"
                      max={3650}
                      value={retentionDaysInput}
                      onChange={(e) => {
                        setRetentionDaysInput(e.target.value);
                      }}
                      className="max-w-[140px]"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={!isOnline}
                      onClick={() => {
                        void handleUpdateRetention();
                      }}
                    >
                      Actualizar días
                    </Button>
                  </div>
                  <AuditRetentionPanel />
                </Card>

                <Card
                  data-tour="platform-audit"
                  className="p-5 space-y-3"
                  style={{
                    backgroundColor: "#1A2026",
                    borderColor: "rgba(245, 246, 246, 0.12)",
                    color: "#F5F6F6",
                  }}
                >
                  <h2 className="text-[16px] font-semibold">
                    Auditoría administrativa reciente
                  </h2>
                  <div className="max-h-48 overflow-y-auto space-y-2 text-[12px]">
                    {(platformLogsQuery.data ?? []).map((log) => (
                      <div
                        key={log.id}
                        className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5"
                      >
                        <span className="font-mono-data text-[#F5F6F6]">
                          {log.action}
                        </span>
                        <span className="text-[#A9B0B6]">
                          {new Date(log.created_at).toLocaleString("es-AR")}
                        </span>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            </div>
          </PlatformOnboarding>
        )}
      </main>

      <footer className="max-w-[1040px] w-full mx-auto px-6 py-4 text-[12px] text-[#7D868E]">
        Boxik Platform · Acceso exclusivo PRAGMA Studio
      </footer>

      {/* Modal Nuevo Lavadero */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Alta de empresa y lavadero</DialogTitle>
            <DialogDescription>
              Crea la organización, el workspace inicial y opcionalmente invita
              a su Propietario.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              void handleCreateWorkspace(e);
            }}
            className="space-y-3"
            noValidate
          >
            <FormField
              label="Nombre de la organización"
              htmlFor="pl-org"
              error={
                createWsForm.formState.errors.organizationDisplayName?.message
              }
              required
            >
              <Input
                id="pl-org"
                placeholder="Lavadero Ejemplo S.R.L."
                {...createWsForm.register("organizationDisplayName")}
              />
            </FormField>
            <FormField
              label="Nombre del lavadero"
              htmlFor="pl-ws-name"
              error={createWsForm.formState.errors.workspaceName?.message}
              required
            >
              <Input
                id="pl-ws-name"
                placeholder="Lavadero Centro"
                {...createWsForm.register("workspaceName")}
              />
            </FormField>
            <FormField
              label="Slug (URL única)"
              htmlFor="pl-ws-slug"
              error={createWsForm.formState.errors.workspaceSlug?.message}
              required
            >
              <Input
                id="pl-ws-slug"
                placeholder="lavadero-centro"
                className="font-mono-data"
                {...createWsForm.register("workspaceSlug")}
              />
            </FormField>
            <FormField
              label="Correo del Propietario inicial (opcional)"
              htmlFor="pl-owner-email"
              error={createWsForm.formState.errors.ownerEmail?.message}
            >
              <Input
                id="pl-owner-email"
                type="email"
                placeholder="dueno@lavadero.com"
                {...createWsForm.register("ownerEmail")}
              />
            </FormField>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setCreateOpen(false);
                }}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={!isOnline || createWsForm.formState.isSubmitting}
              >
                {createWsForm.formState.isSubmitting
                  ? "Creando…"
                  : "Crear empresa y espacio"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Suspender */}
      <Dialog
        open={Boolean(suspendTarget)}
        onOpenChange={(open) => {
          if (!open) setSuspendTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Suspender espacio</DialogTitle>
            <DialogDescription>
              {suspendTarget?.name} dejará de admitir operaciones comerciales.
              El Propietario conservará su exportación propia (D-06).
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              void handleSuspendWorkspace(e);
            }}
            className="space-y-3"
            noValidate
          >
            <FormField
              label="Motivo de suspensión"
              htmlFor="susp-reason"
              error={suspendForm.formState.errors.reason?.message}
              required
            >
              <Input
                id="susp-reason"
                placeholder="Ej. Solicitud administrativa temporal"
                {...suspendForm.register("reason")}
              />
            </FormField>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setSuspendTarget(null);
                }}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={!isOnline || suspendForm.formState.isSubmitting}
              >
                Confirmar suspensión
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Invitar Owner */}
      <Dialog
        open={Boolean(inviteOwnerTarget)}
        onOpenChange={(open) => {
          if (!open) setInviteOwnerTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invitar Propietario</DialogTitle>
            <DialogDescription>
              Espacio: {inviteOwnerTarget?.name}
            </DialogDescription>
          </DialogHeader>
          <FormField label="Correo del Propietario" htmlFor="inv-owner-mail">
            <Input
              id="inv-owner-mail"
              type="email"
              value={inviteOwnerEmail}
              onChange={(e) => {
                setInviteOwnerEmail(e.target.value);
              }}
            />
          </FormField>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setInviteOwnerTarget(null);
              }}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!isOnline || !inviteOwnerEmail.trim()}
              onClick={() => {
                void handlePlatformInviteOwner();
              }}
            >
              Enviar invitación
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
