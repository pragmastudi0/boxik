import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { useAppTheme } from "@/app/theme-context";
import { AppShell, type ShellNavGroup } from "@/shared/components/AppShell";
import { BoxikIcon } from "@/shared/components/BoxikIcons";
import { ConfirmDialog } from "@/shared/components/ConfirmDialog";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import { StatusChip } from "@/shared/components/StatusChip";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { env, isSupabaseConfigured } from "@/shared/lib/env";
import { formatMoneyFromMinor, parseUserMoneyInput } from "@/shared/lib/money";
import { normalizePhoneToE164 } from "@/shared/lib/phone";
import { validateAndNormalizePlate } from "@/shared/lib/plate";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { FormField } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

const NAV_GROUPS: ShellNavGroup[] = [
  {
    title: "FUNDACIÓN",
    items: [
      {
        to: "/",
        label: "Estado del entorno",
        shortLabel: "Estado",
        icon: "turno",
      },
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
    ],
  },
];

function FoundationLayout({ children }: { children: React.ReactNode }) {
  const { theme, toggleTheme } = useAppTheme();
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <>
      <AppShell
        workspaceTitle="Boxik"
        workspaceSubtitle="Fase 1 · Fundación"
        workspaceInitials="BX"
        navGroups={NAV_GROUPS}
        theme={theme}
        onToggleTheme={toggleTheme}
        primaryActionLabel="Verificar estado"
        onPrimaryAction={() => {
          setDialogOpen(true);
        }}
      >
        {children}
      </AppShell>

      <ConfirmDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="Base operativa en Fase 1"
        description="Los módulos comerciales (turnos, clientes, caja, CRM) se habilitan de forma incremental entre las Fases 2 y 7 sobre esta fundación."
        confirmLabel="Entendido"
        onConfirm={() => {
          setDialogOpen(false);
          toast.info(
            "Fundación local lista. Próxima etapa: Fase 2 (Multi-workspace y RBAC).",
          );
        }}
      />
    </>
  );
}

function EnvironmentOverviewPage() {
  const isOnline = useOnlineStatus();
  const supabaseConfigured = isSupabaseConfigured();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[24px] leading-[32px]">
          Fundación local de Boxik
        </h1>
        <p className="text-[13px] text-[var(--texto-3)] mt-1">
          Fase 1 completada sobre Vite, React, TypeScript estricto, Tailwind
          CSS, shadcn/ui y Supabase local.
        </p>
      </div>

      <Alert variant={supabaseConfigured ? "success" : "warning"}>
        <BoxikIcon name={supabaseConfigured ? "listo" : "alerta"} size={18} />
        <div>
          <strong>Entorno:</strong> {env.VITE_APP_ENV} ·{" "}
          {supabaseConfigured
            ? `Supabase configurado en ${env.VITE_SUPABASE_URL}`
            : "VITE_SUPABASE_ANON_KEY aún no configurada en .env.local (revisá docs/LOCAL_DEVELOPMENT.md)."}
        </div>
      </Alert>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-5 space-y-2">
          <div className="text-[12px] font-medium text-[var(--texto-3)]">
            Conectividad
          </div>
          <div className="font-display text-[22px]">
            {isOnline ? "En línea" : "Sin conexión"}
          </div>
          <p className="text-[13px] text-[var(--texto-2)]">
            Las escrituras se bloquean automáticamente cuando no hay red.
          </p>
        </Card>

        <Card className="p-5 space-y-2">
          <div className="text-[12px] font-medium text-[var(--texto-3)]">
            Superficies
          </div>
          <div className="font-display text-[22px]">2 entrypoints</div>
          <p className="text-[13px] text-[var(--texto-2)]">
            App operativa con PWA y consola{" "}
            <a
              href="/platform.html"
              className="underline font-medium text-[var(--acero)]"
            >
              platform.html
            </a>{" "}
            aislada del Service Worker.
          </p>
        </Card>

        <Card className="p-5 space-y-2">
          <div className="text-[12px] font-medium text-[var(--texto-3)]">
            Módulos de negocio
          </div>
          <div className="font-display text-[22px]">Fases 2 a 7</div>
          <p className="text-[13px] text-[var(--texto-2)]">
            Sin datos ficticios ni lógica de negocio adelantada.
          </p>
        </Card>
      </div>

      <Card className="p-5">
        <EmptyState
          title="Todavía no hay módulos operativos activos"
          description="Esta es la fundación técnica de la Fase 1. En la Fase 2 se incorporan autenticación, workspaces, RBAC y aislamiento RLS."
          actionLabel="Probar aviso del sistema"
          onAction={() => {
            toast.success("Sistema de notificaciones operativo.");
          }}
        />
      </Card>
    </div>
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
    defaultValues: {
      plate: "",
      phone: "",
      amount: "",
    },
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
          Verificación real de normalización de patentes argentinas, teléfonos
          E.164 e importes en centavos.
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
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [showError, setShowError] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">
            Sistema visual
          </h1>
          <p className="text-[13px] text-[var(--texto-3)]">
            Tokens, tipografía Archivo + IBM Plex Mono, estados y componentes
            base de Boxik.
          </p>
        </div>
        <Button type="button" variant="secondary" onClick={toggleTheme}>
          <BoxikIcon name={theme === "claro" ? "luna" : "sol"} size={16} />
          {theme === "claro" ? "Probar modo oscuro" : "Probar modo claro"}
        </Button>
      </div>

      <Card className="p-5 space-y-4">
        <h2 className="text-[15px] font-semibold">
          Estados operativos y etiquetas
        </h2>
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

      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">
            Estados de carga y error
          </h2>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setShowSkeleton((s) => !s);
              }}
            >
              {showSkeleton ? "Ocultar skeleton" : "Ver skeleton"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setShowError((s) => !s);
              }}
            >
              {showError ? "Ocultar error" : "Ver error"}
            </Button>
          </div>
        </div>

        {showSkeleton && <LoadingSkeleton rows={3} />}
        {showError && (
          <ErrorState
            onRetry={() => {
              setShowError(false);
              toast.info("Reintento ejecutado.");
            }}
          />
        )}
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
        "Sin registro activo (en dev Vite SW solo se activa en build/preview)",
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
          Manifest, Service Worker Workbox (solo shell estática, NetworkOnly
          para APIs) y aislamiento de platform.html.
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
      <FoundationLayout>
        <Routes>
          <Route path="/" element={<EnvironmentOverviewPage />} />
          <Route path="/sistema" element={<ValidatorsPage />} />
          <Route path="/componentes" element={<DesignSystemPage />} />
          <Route path="/pwa" element={<PwaStatusPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </FoundationLayout>
    </BrowserRouter>
  );
}
