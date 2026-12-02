"use client";

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BoxikIcon,
  BoxikIsotipo,
  type BoxikIconName,
} from "@/components/brand/BoxikIcons";
import { GlobalModals } from "@/components/modals/GlobalModals";
import { useBoxik } from "@/lib/store";
import { getCustomerMetrics } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: BoxikIconName;
  badge?: number;
}

function subscribeViewport(cb: () => void) {
  const mq = window.matchMedia("(max-width: 1279px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function getViewportSnapshot() {
  return window.matchMedia("(max-width: 1279px)").matches;
}

function getViewportServerSnapshot() {
  return false;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { ready, todayISO: today, user, state, theme, toggleTheme, logout, openNewAppointment } =
    useBoxik();
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const isNarrowViewport = useSyncExternalStore(
    subscribeViewport,
    getViewportSnapshot,
    getViewportServerSnapshot
  );
  const [pinnedOverride, setPinnedOverride] = useState<boolean | null>(null);
  const isPinnedOpen = pinnedOverride !== null ? pinnedOverride : !isNarrowViewport;
  const [hoverExpanded, setHoverExpanded] = useState(false);
  const isExpanded = isPinnedOpen || hoverExpanded;
  const collapseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (collapseTimerRef.current) clearTimeout(collapseTimerRef.current);
    };
  }, []);

  const handleSidebarMouseEnter = () => {
    if (collapseTimerRef.current) {
      clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
    if (!isPinnedOpen) {
      setHoverExpanded(true);
    }
  };

  const handleSidebarMouseLeave = () => {
    if (!isPinnedOpen) {
      if (collapseTimerRef.current) clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = setTimeout(() => {
        setHoverExpanded(false);
        collapseTimerRef.current = null;
      }, 3000);
    }
  };

  const handleTogglePin = () => {
    if (collapseTimerRef.current) {
      clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
    const nextPinned = !isPinnedOpen;
    setPinnedOverride(nextPinned);
    setHoverExpanded(false);
  };

  useEffect(() => {
    if (ready && !user) {
      router.replace("/login");
    }
  }, [ready, user, router]);

  const activeJobsCount = useMemo(
    () =>
      state.appointments.filter(
        (a) =>
          a.scheduledDate === today &&
          ["pendiente", "confirmado", "recibido", "en_proceso"].includes(a.status)
      ).length,
    [state.appointments, today]
  );

  const loyaltyCount = useMemo(
    () =>
      state.customers.filter((c) => {
        const m = getCustomerMetrics(
          c,
          state.appointments,
          state.vehicles,
          state.workspace,
          today
        );
        return m.segment === "por_recuperar" || m.segment === "inactivo";
      }).length,
    [state.customers, state.appointments, state.vehicles, state.workspace, today]
  );

  const navGroups: { title: string; items: NavItem[] }[] = [
    {
      title: "OPERACIÓN",
      items: [
        { href: "/hoy", label: "Hoy", icon: "turno" },
        { href: "/agenda", label: "Agenda", icon: "agenda" },
        { href: "/trabajos", label: "Trabajos", icon: "trabajos", badge: activeJobsCount },
      ],
    },
    {
      title: "CLIENTES",
      items: [
        { href: "/clientes", label: "Clientes", icon: "cliente" },
        { href: "/vehiculos", label: "Vehículos", icon: "vehiculo" },
        {
          href: "/fidelizacion",
          label: "Fidelización",
          icon: "fidelizacion",
          badge: loyaltyCount,
        },
      ],
    },
    {
      title: "NEGOCIO",
      items: [
        { href: "/caja", label: "Caja", icon: "caja" },
        { href: "/servicios", label: "Servicios", icon: "servicios" },
        { href: "/equipo", label: "Equipo", icon: "equipo" },
        { href: "/reportes", label: "Reportes", icon: "reportes" },
      ],
    },
  ];

  return (
    <div className="min-h-screen flex flex-col md:flex-row" style={{ backgroundColor: "var(--fondo)" }}>
      {/* Contenedor reservado de barra lateral: empuja y adapta todo el layout al expandirse */}
      <div
        className={`hidden md:block shrink-0 transition-[width] duration-200 ease-out ${
          isExpanded ? "w-[248px]" : "w-16"
        }`}
      >
        <aside
          onMouseEnter={handleSidebarMouseEnter}
          onMouseLeave={handleSidebarMouseLeave}
          className={`fixed top-0 left-0 z-40 h-screen flex flex-col p-3 select-none transition-[width,background-color,color,border-color] duration-200 ease-out ${
            isExpanded ? "w-[248px]" : "w-16"
          }`}
          style={{
            backgroundColor: theme === "claro" ? "var(--superficie)" : "#101418",
            color: theme === "claro" ? "var(--texto-2)" : "#A9B0B6",
            borderRight:
              theme === "claro"
                ? "1px solid var(--borde)"
                : "1px solid rgba(245, 246, 246, 0.08)",
          }}
        >
          {/* Workspace header + botón comprimir/fijar */}
          <div className="flex items-center justify-between gap-1 mb-2">
            <Link
              href="/hoy"
              className={`flex items-center gap-2.5 p-2 rounded-[10px] transition-colors min-w-0 ${
                theme === "claro" ? "hover:bg-black/[0.04]" : "hover:bg-white/[0.04]"
              } ${isExpanded ? "flex-1" : "mx-auto"}`}
              title={`${state.workspace.name} · ${state.workspace.branch}`}
            >
              <div
                className="w-8 h-8 rounded-[8px] flex items-center justify-center font-semibold text-[13px] shrink-0"
                style={{
                  backgroundColor: "var(--marca-espacio)",
                  color: "var(--marca-espacio-texto)",
                }}
              >
                {state.workspace.initials}
              </div>
              {isExpanded && (
                <div className="min-w-0">
                  <div
                    className="text-[14px] font-semibold truncate"
                    style={{ color: theme === "claro" ? "var(--texto)" : "#F5F6F6" }}
                  >
                    {state.workspace.name}
                  </div>
                  <div
                    className="text-[12px] truncate"
                    style={{ color: theme === "claro" ? "var(--texto-3)" : "#7F8C8C" }}
                  >
                    {state.workspace.branch}
                  </div>
                </div>
              )}
            </Link>

            {isExpanded && (
              <button
                type="button"
                onClick={handleTogglePin}
                title={isPinnedOpen ? "Comprimir barra lateral" : "Fijar barra lateral abierta"}
                aria-label={isPinnedOpen ? "Comprimir barra lateral" : "Fijar barra lateral abierta"}
                className={`focus-boxik w-7 h-7 rounded-[6px] flex items-center justify-center cursor-pointer shrink-0 ${
                  theme === "claro"
                    ? "text-[#5E6871] hover:text-[#101418] hover:bg-black/[0.05]"
                    : "text-[#7D868E] hover:text-[#F5F6F6] hover:bg-white/[0.06]"
                }`}
              >
                <BoxikIcon name={isPinnedOpen ? "chevron-left" : "chevron-right"} size={16} />
              </button>
            )}
          </div>

          <nav className="flex-1 overflow-y-auto overflow-x-hidden space-y-1">
            {navGroups.map((group) => (
              <div key={group.title}>
                {isExpanded && (
                  <div
                    className="text-[11px] font-semibold tracking-[0.06em] uppercase px-2.5 pt-3.5 pb-1.5 whitespace-nowrap"
                    style={{ color: theme === "claro" ? "var(--texto-3)" : "#7D868E" }}
                  >
                    {group.title}
                  </div>
                )}
                <div className={`space-y-0.5 ${isExpanded ? "pt-0" : "pt-2"}`}>
                  {group.items.map((item) => {
                    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                    const itemCls = active
                      ? theme === "claro"
                        ? "bg-black/[0.05] text-[#101418]"
                        : "bg-[#F5F6F6]/[0.08] text-[#F5F6F6]"
                      : theme === "claro"
                      ? "text-[#2A3138] hover:bg-black/[0.04] hover:text-[#101418]"
                      : "text-[#A9B0B6] hover:bg-white/[0.04] hover:text-[#F5F6F6]";
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        title={item.label}
                        className={`focus-boxik relative flex items-center ${
                          isExpanded ? "justify-start" : "justify-center"
                        } gap-2.5 h-9 px-2.5 rounded-[6px] text-[14px] font-medium transition-colors whitespace-nowrap ${itemCls}`}
                      >
                        {active && (
                          <span
                            className="absolute -left-3 top-2 bottom-2 w-[3px] rounded-r-[2px]"
                            style={{ backgroundColor: "var(--marca-espacio)" }}
                          />
                        )}
                        <BoxikIcon name={item.icon} size={20} />
                        {isExpanded && <span className="truncate">{item.label}</span>}
                        {isExpanded && typeof item.badge === "number" && item.badge > 0 && (
                          <span
                            className={`inline-flex ml-auto text-[11px] font-medium rounded-full px-1.5 py-0.5 num-tabular ${
                              theme === "claro"
                                ? "bg-black/[0.06] text-[#101418]"
                                : "bg-[#F5F6F6]/10 text-[#F5F6F6]"
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          <div className="pt-2 space-y-1">
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === "claro" ? "Activar modo oscuro" : "Activar modo claro"}
              className={`focus-boxik w-full flex items-center ${
                isExpanded ? "justify-start" : "justify-center"
              } gap-2.5 h-9 px-2.5 rounded-[6px] text-[14px] font-medium cursor-pointer whitespace-nowrap ${
                theme === "claro"
                  ? "text-[#2A3138] hover:bg-black/[0.04] hover:text-[#101418]"
                  : "text-[#A9B0B6] hover:bg-white/[0.04] hover:text-[#F5F6F6]"
              }`}
            >
              <BoxikIcon name={theme === "claro" ? "luna" : "sol"} size={20} />
              {isExpanded && (
                <span>{theme === "claro" ? "Modo oscuro" : "Modo claro"}</span>
              )}
            </button>

            <Link
              href="/ajustes"
              title="Ajustes"
              className={`focus-boxik relative flex items-center ${
                isExpanded ? "justify-start" : "justify-center"
              } gap-2.5 h-9 px-2.5 rounded-[6px] text-[14px] font-medium transition-colors whitespace-nowrap ${
                pathname === "/ajustes"
                  ? theme === "claro"
                    ? "bg-black/[0.05] text-[#101418]"
                    : "bg-[#F5F6F6]/[0.08] text-[#F5F6F6]"
                  : theme === "claro"
                  ? "text-[#2A3138] hover:bg-black/[0.04] hover:text-[#101418]"
                  : "text-[#A9B0B6] hover:bg-white/[0.04] hover:text-[#F5F6F6]"
              }`}
            >
              {pathname === "/ajustes" && (
                <span
                  className="absolute -left-3 top-2 bottom-2 w-[3px] rounded-r-[2px]"
                  style={{ backgroundColor: "var(--marca-espacio)" }}
                />
              )}
              <BoxikIcon name="ajustes" size={20} />
              {isExpanded && <span>Ajustes</span>}
            </Link>

            <div
              className={`flex items-center ${
                isExpanded ? "justify-between" : "justify-center"
              } gap-2 px-2.5 pt-3 pb-1 mt-2 border-t`}
              style={{
                borderColor:
                  theme === "claro" ? "var(--borde)" : "rgba(245, 246, 246, 0.08)",
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[10px] font-semibold shrink-0"
                  style={{
                    backgroundColor:
                      theme === "claro" ? "var(--superficie-sutil)" : "#2A4347",
                    color: theme === "claro" ? "var(--texto)" : "#F5F6F6",
                    border: theme === "claro" ? "1px solid var(--borde)" : "none",
                  }}
                >
                  {user?.initials || "BX"}
                </div>
                {isExpanded && (
                  <span
                    className="text-[13px] font-medium truncate"
                    style={{ color: theme === "claro" ? "var(--texto)" : "#F5F6F6" }}
                  >
                    {user?.name || "Boxik"}
                  </span>
                )}
              </div>
              {isExpanded && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={logout}
                    title="Cerrar sesión"
                    className={`p-1 rounded cursor-pointer ${
                      theme === "claro"
                        ? "text-[#5E6871] hover:text-[#101418]"
                        : "text-[#A9B0B6] hover:text-[#F5F6F6]"
                    }`}
                  >
                    <BoxikIcon name="salir" size={16} />
                  </button>
                  <BoxikIsotipo
                    size={18}
                    variant={theme === "claro" ? "color" : "negativo"}
                  />
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Header Móvil */}
      <header
        className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 h-14 border-b"
        style={{
          backgroundColor: "var(--superficie)",
          borderColor: "var(--borde)",
        }}
      >
        <Link href="/hoy" className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-[8px] flex items-center justify-center font-semibold text-[13px] shrink-0"
            style={{
              backgroundColor: "var(--marca-espacio)",
              color: "var(--marca-espacio-texto)",
            }}
          >
            {state.workspace.initials}
          </div>
          <div className="min-w-0">
            <div className="text-[14px] font-semibold truncate">{state.workspace.name}</div>
            <div className="text-[11px] truncate" style={{ color: "var(--texto-3)" }}>
              {state.workspace.branch}
            </div>
          </div>
        </Link>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Cambiar tema"
            className="w-11 h-11 rounded-[8px] flex items-center justify-center"
            style={{ color: "var(--texto-2)" }}
          >
            <BoxikIcon name={theme === "claro" ? "luna" : "sol"} size={20} />
          </button>
          <button
            type="button"
            onClick={() => setMoreMenuOpen((o) => !o)}
            aria-label="Más opciones"
            className="w-11 h-11 rounded-[8px] flex items-center justify-center font-semibold text-[12px]"
            style={{ color: "var(--texto)" }}
          >
            <span
              className="w-8 h-8 rounded-[8px] flex items-center justify-center"
              style={{ backgroundColor: "var(--superficie-sutil)", border: "1px solid var(--borde)" }}
            >
              {user?.initials || "BX"}
            </span>
          </button>
        </div>
      </header>

      {/* Menú "Más" en móvil */}
      {moreMenuOpen && (
        <div
          className="md:hidden fixed inset-0 z-40"
          style={{ backgroundColor: "rgba(16, 20, 24, 0.5)" }}
          onClick={() => setMoreMenuOpen(false)}
        >
          <div
            className="absolute right-3 top-16 w-64 rounded-[12px] border p-2 space-y-1"
            style={{
              backgroundColor: "var(--superficie)",
              borderColor: "var(--borde)",
              boxShadow: "var(--sombra)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3 py-2 border-b mb-1" style={{ borderColor: "var(--borde)" }}>
              <div className="font-semibold text-[14px]">{user?.name || "Boxik"}</div>
              <div className="text-[12px] truncate" style={{ color: "var(--texto-3)" }}>
                {user?.email || ""}
              </div>
            </div>
            {[
              { href: "/trabajos", label: "Trabajos en vivo", icon: "trabajos" as BoxikIconName },
              { href: "/vehiculos", label: "Vehículos", icon: "vehiculo" as BoxikIconName },
              { href: "/fidelizacion", label: "Fidelización", icon: "fidelizacion" as BoxikIconName },
              { href: "/servicios", label: "Servicios", icon: "servicios" as BoxikIconName },
              { href: "/equipo", label: "Equipo", icon: "equipo" as BoxikIconName },
              { href: "/reportes", label: "Reportes", icon: "reportes" as BoxikIconName },
              { href: "/ajustes", label: "Ajustes", icon: "ajustes" as BoxikIconName },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMoreMenuOpen(false)}
                className="flex items-center gap-2.5 h-11 px-3 rounded-[8px] text-[14px] font-medium hover:bg-black/5"
              >
                <BoxikIcon name={item.icon} size={18} />
                <span>{item.label}</span>
              </Link>
            ))}
            <button
              type="button"
              onClick={() => {
                setMoreMenuOpen(false);
                logout();
              }}
              className="w-full flex items-center gap-2.5 h-11 px-3 rounded-[8px] text-[14px] font-medium text-left"
              style={{ color: "var(--cancelado)" }}
            >
              <BoxikIcon name="salir" size={18} />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </div>
      )}

      {/* Contenido principal */}
      <main className="flex-1 min-w-0 pb-24 md:pb-8">
        <div className="max-w-[1280px] mx-auto px-4 py-5 md:px-8 md:py-7">
          {children}
        </div>
      </main>

      {/* Navegación inferior móvil */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t grid grid-cols-5 items-center h-[68px] pb-[env(safe-area-inset-bottom)]"
        style={{
          backgroundColor: "var(--superficie)",
          borderColor: "var(--borde)",
        }}
        aria-label="Navegación principal móvil"
      >
        <MobileTab href="/hoy" icon="turno" label="Hoy" active={pathname === "/hoy"} />
        <MobileTab href="/agenda" icon="agenda" label="Agenda" active={pathname === "/agenda"} />
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={() => openNewAppointment()}
            aria-label="Nuevo turno"
            className="w-[52px] h-[52px] -mt-2 rounded-[14px] flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
            style={{ backgroundColor: "#FF5A1F", color: "#101418" }}
          >
            <BoxikIcon name="mas" size={24} />
          </button>
        </div>
        <MobileTab
          href="/clientes"
          icon="cliente"
          label="Clientes"
          active={pathname === "/clientes" || pathname === "/fidelizacion"}
        />
        <MobileTab href="/caja" icon="caja" label="Caja" active={pathname === "/caja"} />
      </nav>

      <GlobalModals />

      {(!ready || !user) && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center"
          style={{ backgroundColor: "#101418" }}
          aria-hidden="true"
        >
          <BoxikIsotipo size={72} variant="negativo" />
        </div>
      )}
    </div>
  );
}

function MobileTab({
  href,
  icon,
  label,
  active,
}: {
  href: string;
  icon: BoxikIconName;
  label: string;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      className="flex flex-col items-center justify-center gap-0.5 min-h-[48px] text-[11px] font-medium"
      style={{ color: active ? "var(--texto)" : "var(--texto-3)" }}
    >
      <BoxikIcon name={icon} size={20} />
      <span>{label}</span>
    </Link>
  );
}
