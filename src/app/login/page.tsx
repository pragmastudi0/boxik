"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BoxikIcon,
  BoxikIsotipo,
  BoxikLogoHorizontal,
} from "@/components/brand/BoxikIcons";
import { Button } from "@/components/ui/Primitives";
import { useBoxik } from "@/lib/store";

export default function LoginPage() {
  const router = useRouter();
  const { ready, user, supabaseReady, loginDemo, loginSupabase, signUpSupabase } =
    useBoxik();

  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("mariana@lavaderodelparque.com.ar");
  const [password, setPassword] = useState("boxik2026");
  const [workspaceName, setWorkspaceName] = useState("Mi Lavadero");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (ready && user) {
      router.replace("/hoy");
    }
  }, [ready, user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");

    if (!email.trim() || !password.trim()) {
      setError("Ingresá tu correo y contraseña para entrar.");
      return;
    }

    if (!supabaseReady) {
      loginDemo(email);
      router.replace("/hoy");
      return;
    }

    setLoading(true);
    if (mode === "login") {
      const res = await loginSupabase(email.trim(), password);
      setLoading(false);
      if (res.error) {
        setError(res.error);
      } else {
        router.replace("/hoy");
      }
    } else {
      const res = await signUpSupabase(email.trim(), password, workspaceName.trim());
      setLoading(false);
      if (res.error) {
        setError(res.error);
      } else {
        setInfo("Cuenta creada. Revisá tu correo para confirmar e ingresar.");
        setMode("login");
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row" style={{ backgroundColor: "var(--fondo)" }}>
      {/* Panel izquierdo Asfalto con patrón Carriles al 5% */}
      <div
        className="hidden lg:flex lg:w-[50%] relative overflow-hidden p-14 flex-col"
        style={{ backgroundColor: "#101418", color: "#F5F6F6" }}
      >
        {/* Patrón Carriles */}
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 1600 800"
          className="absolute inset-0 w-[160%] h-full opacity-[0.045] pointer-events-none"
          aria-hidden="true"
        >
          <rect x="0" y="92" width="1600" height="2" fill="#F5F6F6" opacity=".5" />
          <rect x="80" y="40" width="240" height="40" rx="8" fill="#F5F6F6" />
          <rect x="460" y="40" width="120" height="40" rx="8" fill="#F5F6F6" />
          <rect x="612" y="40" width="240" height="40" rx="8" fill="#F5F6F6" />
          <rect x="0" y="168" width="1600" height="2" fill="#F5F6F6" opacity=".5" />
          <rect x="160" y="116" width="120" height="40" rx="8" fill="#F5F6F6" />
          <rect x="640" y="116" width="240" height="40" rx="8" fill="#F5F6F6" />
          <rect x="0" y="244" width="1600" height="2" fill="#F5F6F6" opacity=".5" />
          <rect x="160" y="192" width="80" height="40" rx="8" fill="#F5F6F6" />
          <rect x="380" y="192" width="180" height="40" rx="8" fill="#F5F6F6" />
          <rect x="0" y="320" width="1600" height="2" fill="#F5F6F6" opacity=".5" />
          <rect x="80" y="268" width="240" height="40" rx="8" fill="#F5F6F6" />
          <rect x="432" y="268" width="120" height="40" rx="8" fill="#F5F6F6" />
          <rect x="0" y="396" width="1600" height="2" fill="#F5F6F6" opacity=".5" />
          <rect x="240" y="344" width="180" height="40" rx="8" fill="#F5F6F6" />
          <rect x="692" y="344" width="120" height="40" rx="8" fill="#FF5A1F" />
          <rect x="0" y="472" width="1600" height="2" fill="#F5F6F6" opacity=".5" />
          <rect x="312" y="420" width="240" height="40" rx="8" fill="#F5F6F6" />
          <rect x="0" y="548" width="1600" height="2" fill="#F5F6F6" opacity=".5" />
          <rect x="328" y="496" width="240" height="40" rx="8" fill="#F5F6F6" />
          <rect x="0" y="624" width="1600" height="2" fill="#F5F6F6" opacity=".5" />
          <rect x="160" y="572" width="240" height="40" rx="8" fill="#F5F6F6" />
        </svg>

        <div className="relative z-10">
          <BoxikLogoHorizontal height={34} variant="negativo" />
        </div>

        <div className="flex-1" />

        <div className="relative z-10 max-w-[480px]">
          <h2 className="font-display text-[56px] leading-[60px] tracking-[-0.03em]">
            Tu lavadero,
            <br />
            <span style={{ color: "#FF5A1F" }}>box por box.</span>
          </h2>
          <p className="mt-5 text-[18px] leading-[28px] text-[#A9B0B6]">
            Turnos, equipo, caja y clientes de tu lavadero, en un solo lugar.
          </p>
        </div>

        <div className="relative z-10 mt-14 text-[12px] text-[#6F7E7E]">
          Un producto de PRAGMA Studio
        </div>
      </div>

      {/* Formulario */}
      <div className="flex-1 flex flex-col justify-center items-center px-6 py-10">
        {/* Isotipo en móvil */}
        <div className="lg:hidden mb-8">
          <BoxikIsotipo size={56} variant="color" />
        </div>

        <div className="w-full max-w-[360px]">
          <h1 className="font-display text-[24px] leading-[32px]">
            {mode === "login" ? "Entrá a tu espacio" : "Creá tu espacio"}
          </h1>
          <p className="mt-1.5 text-[14px]" style={{ color: "var(--texto-3)" }}>
            {mode === "login"
              ? "Usá el correo con el que te invitaron."
              : "Configurá tu lavadero en pocos pasos."}
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            {mode === "signup" && (
              <div>
                <label className="block text-[13px] font-medium mb-1.5" style={{ color: "var(--texto-2)" }}>
                  Nombre del lavadero
                </label>
                <input
                  type="text"
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  className="input-boxik w-full"
                  placeholder="Lavadero Del Parque"
                />
              </div>
            )}

            <div>
              <label className="block text-[13px] font-medium mb-1.5" style={{ color: "var(--texto-2)" }}>
                Correo
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                className="input-boxik w-full"
                placeholder="nombre@lavadero.com.ar"
              />
            </div>

            <div>
              <label className="block text-[13px] font-medium mb-1.5" style={{ color: "var(--texto-2)" }}>
                Contraseña
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                className="input-boxik w-full"
                placeholder="••••••••"
              />
            </div>

            {error && (
              <div
                className="flex items-center gap-2 px-3 py-2 rounded-[8px] text-[13px]"
                style={{ backgroundColor: "var(--cancelado-fondo)", color: "var(--cancelado)" }}
              >
                <BoxikIcon name="alerta" size={16} />
                <span>{error}</span>
              </div>
            )}

            {info && (
              <div
                className="px-3 py-2 rounded-[8px] text-[13px]"
                style={{ backgroundColor: "var(--listo-fondo)", color: "var(--listo)" }}
              >
                {info}
              </div>
            )}

            <Button type="submit" loading={loading} className="w-full h-11">
              {mode === "login" ? "Entrar" : "Crear cuenta"}
            </Button>
          </form>

          {supabaseReady && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => setMode(mode === "login" ? "signup" : "login")}
                className="text-[13px] font-medium cursor-pointer hover:underline"
                style={{ color: "var(--acero)" }}
              >
                {mode === "login"
                  ? "¿Todavía no tenés espacio? Crealo acá"
                  : "Ya tengo cuenta, quiero entrar"}
              </button>
            </div>
          )}

          {/* Acceso demo directo */}
          <div
            className="mt-6 pt-5 border-t space-y-2.5"
            style={{ borderColor: "var(--borde)" }}
          >
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() => {
                loginDemo();
                router.replace("/hoy");
              }}
            >
              Probar demo interactivo (Lavadero Del Parque)
            </Button>
            {!supabaseReady && (
              <p className="text-[12px] text-center" style={{ color: "var(--texto-3)" }}>
                Sin credenciales Supabase en <code className="font-mono-data">.env.local</code>, el acceso usa datos locales persistentes.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
