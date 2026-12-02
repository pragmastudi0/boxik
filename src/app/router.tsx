import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { useAppTheme } from "@/app/theme-context";
import { AcceptInvitationPage } from "@/features/auth/AcceptInvitationPage";
import { ForgotPasswordPage } from "@/features/auth/ForgotPasswordPage";
import { LoginPage } from "@/features/auth/LoginPage";
import { ProfilePage } from "@/features/auth/ProfilePage";
import { ResetPasswordPage } from "@/features/auth/ResetPasswordPage";
import { useAuth } from "@/features/auth/useAuth";
import { MembersPage } from "@/features/members/MembersPage";
import { AuditLogsPage } from "@/features/settings/AuditLogsPage";
import { WorkspaceSettingsPage } from "@/features/settings/WorkspaceSettingsPage";
import { NoWorkspacePage } from "@/features/workspaces/NoWorkspacePage";
import { SuspendedWorkspacePage } from "@/features/workspaces/SuspendedWorkspacePage";
import { WorkspaceOverviewPage } from "@/features/workspaces/WorkspaceOverviewPage";
import { WorkspaceSelectorPage } from "@/features/workspaces/WorkspaceSelectorPage";
import { useWorkspace } from "@/features/workspaces/useWorkspace";
import { AppShell, type ShellNavGroup } from "@/shared/components/AppShell";
import { BoxikIcon } from "@/shared/components/BoxikIcons";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import { StatusChip } from "@/shared/components/StatusChip";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { formatMoneyFromMinor, parseUserMoneyInput } from "@/shared/lib/money";
import { normalizePhoneToE164 } from "@/shared/lib/phone";
import { validateAndNormalizePlate } from "@/shared/lib/plate";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { FormField } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "BX";
  const first = parts[0]?.[0] ?? "B";
  const second = parts[1]?.[0] ?? parts[0]?.[1] ?? "X";
  return `${first}${second}`.toUpperCase();
}

function HomeEntryRedirect() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="p-8 max-w-[720px] mx-auto">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }
  return <Navigate to={user ? "/espacios" : "/login"} replace />;
}

function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="p-8 max-w-[720px] mx-auto">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <Outlet />;
}

function WorkspaceRouteShell() {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const { theme, toggleTheme } = useAppTheme();
  const {
    workspaces,
    workspacesLoading,
    activeWorkspace,
    setActiveSlug,
    hasPermission,
  } = useWorkspace();

  useEffect(() => {
    setActiveSlug(slug || null);
  }, [slug, setActiveSlug]);

  if (workspacesLoading) {
    return (
      <div className="p-8 max-w-[960px] mx-auto">
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  const matched = workspaces.find((w) => w.slug === slug);
  if (!matched) {
    return <Navigate to="/espacios" replace />;
  }

  if (matched.status !== "active") {
    return (
      <SuspendedWorkspacePage
        workspace={matched}
        canSwitchWorkspace={workspaces.length > 1}
      />
    );
  }

  const basePath = `/w/${matched.slug}`;
  const navItems: ShellNavGroup["items"] = [
    { to: basePath, label: "Inicio", shortLabel: "Inicio", icon: "turno" },
  ];

  if (hasPermission("members.read")) {
    navItems.push({
      to: `${basePath}/equipo`,
      label: "Equipo y roles",
      shortLabel: "Equipo",
      icon: "equipo",
    });
  }
  if (hasPermission("workspace.settings.manage")) {
    navItems.push({
      to: `${basePath}/configuracion`,
      label: "Configuración",
      shortLabel: "Ajustes",
      icon: "ajustes",
    });
  }
  if (hasPermission("audit.read")) {
    navItems.push({
      to: `${basePath}/auditoria`,
      label: "Auditoría",
      shortLabel: "Auditoría",
      icon: "reportes",
    });
  }

  navItems.push({
    to: `${basePath}/pwa`,
    label: "PWA y red",
    shortLabel: "PWA",
    icon: "box",
  });

  const navGroups: ShellNavGroup[] = [
    { title: matched.role_name.toUpperCase(), items: navItems },
  ];

  return (
    <AppShell
      workspaceTitle={activeWorkspace?.name ?? matched.name}
      workspaceSubtitle={matched.role_name}
      workspaceInitials={getInitials(matched.name)}
      homePath={basePath}
      navGroups={navGroups}
      theme={theme}
      onToggleTheme={toggleTheme}
      primaryActionLabel="Perfil y sesión"
      onPrimaryAction={() => {
        void navigate("/perfil");
      }}
      onSwitchWorkspace={
        workspaces.length > 1
          ? () => {
              void navigate("/espacios");
            }
          : undefined
      }
      profilePath="/perfil"
      onSignOut={() => {
        void signOut().then(() => {
          void navigate("/login", { replace: true });
        });
      }}
    >
      <Outlet />
    </AppShell>
  );
}

const DIAGNOSTIC_NAV: ShellNavGroup[] = [
  {
    title: "DIAGNÓSTICO",
    items: [
      {
        to: "/sistema",
        label: "Validadores",
        shortLabel: "Validar",
        icon: "servicios",
      },
      {
        to: "/componentes",
        label: "Sistema visual",
        shortLabel: "Visual",
        icon: "box",
      },
      { to: "/pwa", label: "PWA y red", shortLabel: "PWA", icon: "ajustes" },
      {
        to: "/login",
        label: "Iniciar sesión",
        shortLabel: "Entrar",
        icon: "cliente",
      },
    ],
  },
];

function DiagnosticLayout({ children }: { children: React.ReactNode }) {
  const { theme, toggleTheme } = useAppTheme();
  const navigate = useNavigate();

  return (
    <AppShell
      workspaceTitle="Boxik"
      workspaceSubtitle="Diagnóstico local"
      workspaceInitials="BX"
      homePath="/sistema"
      navGroups={DIAGNOSTIC_NAV}
      theme={theme}
      onToggleTheme={toggleTheme}
      primaryActionLabel="Ir a iniciar sesión"
      onPrimaryAction={() => {
        void navigate("/login");
      }}
    >
      {children}
    </AppShell>
  );
}

const validatorFormSchema = z.object({
  plate: z.string().min(1, "Ingresá una patente."),
  phone: z.string().min(1, "Ingresá un teléfono."),
  amount: z.string().min(1, "Ingresá un importe."),
});

type ValidatorFormValues = z.infer<typeof validatorFormSchema>;

function ValidatorsPage() {
  const isOnline = useOnlineStatus();
  const [resultSummary, setResultSummary] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ValidatorFormValues>({
    resolver: zodResolver(validatorFormSchema),
    defaultValues: { plate: "", phone: "", amount: "" },
  });

  const onSubmit = (values: ValidatorFormValues) => {
    const plate = validateAndNormalizePlate(values.plate);
    if (!plate.valid) {
      setError("plate", { message: plate.error ?? "Patente inválida." });
      return;
    }
    const phone = normalizePhoneToE164(values.phone, "AR");
    if (!phone.valid || !phone.e164) {
      setError("phone", { message: phone.error ?? "Teléfono inválido." });
      return;
    }
    const minor = parseUserMoneyInput(values.amount);
    if (minor === null || minor < 0) {
      setError("amount", {
        message: "Importe inválido (ej. 18500 o 18500,50).",
      });
      return;
    }

    setResultSummary(
      `Patente: ${plate.formatted} (${plate.format}) · Teléfono: ${phone.e164} · Importe: ${formatMoneyFromMinor(minor)} (${String(minor)} centavos)`,
    );
    toast.success("Validación de dominio correcta.");
  };

  return (
    <div className="space-y-6 max-w-[680px]">
      <div>
        <h1 className="font-display text-[24px] leading-[32px]">
          Validadores de dominio
        </h1>
        <p className="text-[13px] text-[var(--texto-3)] mt-1">
          Verificación de normalización de patentes argentinas, teléfonos E.164
          e importes en centavos.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Formulario base (React Hook Form + Zod)</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              void handleSubmit(onSubmit)(e);
            }}
            className="space-y-4"
          >
            <FormField
              label="Patente"
              htmlFor="val-plate"
              hint="Formatos AR: AB 123 CD, A 123 BCD, ABC 123"
              error={errors.plate?.message}
            >
              <Input
                id="val-plate"
                placeholder="AB 123 CD"
                className="patente"
                {...register("plate")}
              />
            </FormField>
            <FormField
              label="Teléfono"
              htmlFor="val-phone"
              hint="Se normaliza a formato internacional E.164"
              error={errors.phone?.message}
            >
              <Input
                id="val-phone"
                placeholder="11 5544 3322"
                {...register("phone")}
              />
            </FormField>
            <FormField
              label="Importe (ARS)"
              htmlFor="val-amount"
              error={errors.amount?.message}
            >
              <Input
                id="val-amount"
                placeholder="22000"
                className="num-tabular"
                {...register("amount")}
              />
            </FormField>
            <Button type="submit" disabled={!isOnline}>
              Validar formato
            </Button>
          </form>
          {resultSummary && (
            <Alert variant="info" className="mt-4">
              <span className="font-mono-data text-[12px]">
                {resultSummary}
              </span>
            </Alert>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function DesignSystemPage() {
  const { theme, toggleTheme } = useAppTheme();
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">
            Sistema visual
          </h1>
          <p className="text-[13px] text-[var(--texto-3)]">
            Tokens, tipografía Archivo + IBM Plex Mono y estados base.
          </p>
        </div>
        <Button type="button" variant="secondary" onClick={toggleTheme}>
          <BoxikIcon name={theme === "claro" ? "luna" : "sol"} size={16} />
          {theme === "claro" ? "Probar modo oscuro" : "Probar modo claro"}
        </Button>
      </div>
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          <StatusChip status="reserved" />
          <StatusChip status="received" />
          <StatusChip status="in_progress" />
          <StatusChip status="ready" />
          <StatusChip status="delivered" />
          <StatusChip status="cancelled" />
          <StatusChip status="no_show" />
          <Badge variant="accent">Acento de marca</Badge>
        </div>
      </Card>
    </div>
  );
}

function PwaStatusPage() {
  const isOnline = useOnlineStatus();
  const [swState, setSwState] = useState<string>("Verificando...");

  const checkServiceWorker = async () => {
    if (!("serviceWorker" in navigator)) {
      setSwState("Navegador sin soporte de Service Worker");
      return;
    }
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) {
      setSwState(
        "Sin registro activo (en dev Vite SW solo se activa en preview)",
      );
      return;
    }
    setSwState(
      `Activo en scope ${reg.scope} (${reg.active ? "active" : "instalando"})`,
    );
  };

  return (
    <div className="space-y-5 max-w-[680px]">
      <div>
        <h1 className="font-display text-[24px] leading-[32px]">
          PWA y conectividad
        </h1>
        <p className="text-[13px] text-[var(--texto-3)] mt-1">
          Manifest, Service Worker Workbox (NetworkOnly para APIs) y aislamiento
          de platform.html.
        </p>
      </div>
      <Card className="p-5 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[14px] font-medium">Estado de red</span>
          <Badge variant={isOnline ? "success" : "warning"}>
            {isOnline ? "En línea" : "Sin conexión"}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--borde)]">
          <span className="text-[13px] text-[var(--texto-2)]">{swState}</span>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => {
              void checkServiceWorker();
            }}
          >
            Consultar Service Worker
          </Button>
        </div>
      </Card>
    </div>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomeEntryRedirect />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/recuperar-clave" element={<ForgotPasswordPage />} />
        <Route path="/restablecer-clave" element={<ResetPasswordPage />} />
        <Route path="/invitacion/:token" element={<AcceptInvitationPage />} />

        {/* Rutas públicas de diagnóstico de fundación (preserva tests PWA de Fase 1) */}
        <Route
          path="/sistema"
          element={
            <DiagnosticLayout>
              <ValidatorsPage />
            </DiagnosticLayout>
          }
        />
        <Route
          path="/componentes"
          element={
            <DiagnosticLayout>
              <DesignSystemPage />
            </DiagnosticLayout>
          }
        />
        <Route
          path="/pwa"
          element={
            <DiagnosticLayout>
              <PwaStatusPage />
            </DiagnosticLayout>
          }
        />

        {/* Rutas autenticadas */}
        <Route element={<RequireAuth />}>
          <Route path="/espacios" element={<WorkspaceSelectorPage />} />
          <Route path="/sin-espacio" element={<NoWorkspacePage />} />
          <Route path="/perfil" element={<ProfilePage />} />

          <Route path="/w/:slug" element={<WorkspaceRouteShell />}>
            <Route index element={<WorkspaceOverviewPage />} />
            <Route path="equipo" element={<MembersPage />} />
            <Route path="configuracion" element={<WorkspaceSettingsPage />} />
            <Route path="auditoria" element={<AuditLogsPage />} />
            <Route path="pwa" element={<PwaStatusPage />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
