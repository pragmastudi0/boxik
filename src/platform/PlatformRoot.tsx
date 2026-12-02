import { BoxikLogoHorizontal } from "@/shared/components/BoxikIcons";
import { Alert } from "@/shared/ui/alert";
import { Card } from "@/shared/ui/card";

export function PlatformRoot() {
  return (
    <div
      className="min-h-screen flex flex-col justify-between p-6 md:p-10"
      style={{ backgroundColor: "#101418", color: "#F5F6F6" }}
    >
      <header className="flex items-center justify-between max-w-[960px] w-full mx-auto">
        <BoxikLogoHorizontal height={28} variant="negativo" />
        <a
          href="/"
          className="text-[13px] font-medium text-[#A9B0B6] hover:text-[#F5F6F6] underline"
        >
          Volver a la app operativa
        </a>
      </header>

      <main className="max-w-[560px] w-full mx-auto my-12">
        <Card
          className="p-6 space-y-4"
          style={{
            backgroundColor: "#1A2026",
            borderColor: "rgba(245, 246, 246, 0.12)",
            color: "#F5F6F6",
          }}
        >
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#FF5A1F]">
            PRAGMA Studio · Superficie aislada
          </div>
          <h1 className="font-display text-[24px] leading-[32px]">
            Panel SUPERADMIN de plataforma
          </h1>
          <p className="text-[14px] leading-[20px] text-[#A9B0B6]">
            Esta entrada vive en un entrypoint separado (
            <code className="font-mono-data">platform.html</code>) sin
            manifiesto PWA ni registro de Service Worker.
          </p>
          <Alert variant="info">
            <span>
              En la Fase 2 se habilitan autenticación independiente, MFA
              obligatorio (aal2) y gestión administrativa de organizaciones,
              planes y workspaces.
            </span>
          </Alert>
        </Card>
      </main>

      <footer className="max-w-[960px] w-full mx-auto text-[12px] text-[#7D868E]">
        Boxik Platform · Acceso exclusivo PRAGMA Studio
      </footer>
    </div>
  );
}
