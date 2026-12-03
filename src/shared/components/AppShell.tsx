import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link, useLocation } from "react-router";
import {
  BoxikIcon,
  BoxikIsotipo,
  type BoxikIconName,
} from "@/shared/components/BoxikIcons";
import { ConnectivityBanner } from "@/shared/components/ConnectivityBanner";
import type { BoxikTheme } from "@/shared/hooks/useTheme";

export interface ShellNavItem {
  to: string;
  label: string;
  shortLabel?: string;
  icon: BoxikIconName;
}

export interface ShellNavGroup {
  title: string;
  items: ShellNavItem[];
}

function subscribeViewport(cb: () => void): () => void {
  const mq = window.matchMedia("(max-width: 1279px)");
  mq.addEventListener("change", cb);
  return () => {
    mq.removeEventListener("change", cb);
  };
}

function getViewportSnapshot(): boolean {
  return window.matchMedia("(max-width: 1279px)").matches;
}

function getViewportServerSnapshot(): boolean {
  return false;
}

export function AppShell({
  workspaceTitle,
  workspaceSubtitle,
  workspaceInitials,
  workspaceLogoUrl,
  homePath = "/",
  navGroups,
  theme,
  onToggleTheme,
  primaryActionLabel,
  onPrimaryAction,
  onSwitchWorkspace,
  profilePath,
  onSignOut,
  renderHelpMenu,
  children,
}: {
  workspaceTitle: string;
  workspaceSubtitle: string;
  workspaceInitials: string;
  workspaceLogoUrl?: string | null;
  homePath?: string;
  navGroups: ShellNavGroup[];
  theme: BoxikTheme;
  onToggleTheme: () => void;
  primaryActionLabel: string;
  onPrimaryAction: () => void;
  onSwitchWorkspace?: () => void;
  profilePath?: string;
  onSignOut?: () => void;
  /** Contenido del menú de Ayuda; sin él, el botón no se muestra. */
  renderHelpMenu?: (close: () => void) => React.ReactNode;
  children: React.ReactNode;
}) {
  const { pathname } = useLocation();
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const closeHelp = () => {
    setHelpOpen(false);
  };

  useEffect(() => {
    if (!helpOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setHelpOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [helpOpen]);

  const isNarrowViewport = useSyncExternalStore(
    subscribeViewport,
    getViewportSnapshot,
    getViewportServerSnapshot,
  );
  const [pinnedOverride, setPinnedOverride] = useState<boolean | null>(null);
  const isPinnedOpen =
    pinnedOverride !== null ? pinnedOverride : !isNarrowViewport;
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
    setPinnedOverride(!isPinnedOpen);
    setHoverExpanded(false);
  };

  const isLight = theme === "claro";
  const flatItems = navGroups.flatMap((g) => g.items);
  const mobilePrimary = flatItems.slice(0, 2);
  const mobileSecondary = flatItems.slice(2, 4);

  return (
    <div
      className="min-h-screen flex flex-col md:flex-row overflow-x-hidden"
      style={{ backgroundColor: "var(--fondo)" }}
    >
      {/* Sidebar desktop / tablet con auto-expansión en hover + 3s de permanencia */}
      <div
        className={`hidden md:block shrink-0 transition-[width] duration-200 ease-out ${
          isExpanded ? "w-[248px]" : "w-16"
        }`}
      >
        <aside
          onMouseEnter={handleSidebarMouseEnter}
          onMouseLeave={handleSidebarMouseLeave}
          aria-label="Navegación principal"
          className={`fixed top-0 left-0 z-40 h-screen flex flex-col p-3 select-none transition-[width] duration-200 ease-out ${
            isExpanded ? "w-[248px]" : "w-16"
          }`}
          style={{
            backgroundColor: isLight ? "var(--superficie)" : "#101418",
            color: isLight ? "var(--texto-2)" : "#A9B0B6",
            borderRight: isLight
              ? "1px solid var(--borde)"
              : "1px solid rgba(245, 246, 246, 0.08)",
          }}
        >
          <div className="flex items-center justify-between gap-1 mb-2">
            <Link
              to={homePath}
              className={`flex items-center gap-2.5 p-2 rounded-[10px] transition-colors min-w-0 ${
                isLight ? "hover:bg-black/[0.04]" : "hover:bg-white/[0.04]"
              } ${isExpanded ? "flex-1" : "mx-auto"}`}
              title={`${workspaceTitle} · ${workspaceSubtitle}`}
            >
              <div
                className="w-8 h-8 rounded-[8px] flex items-center justify-center font-semibold text-[13px] shrink-0"
                style={{
                  backgroundColor: "var(--marca-espacio)",
                  color: "var(--marca-espacio-texto)",
                }}
              >
                {workspaceLogoUrl ? (
                  <img
                    src={workspaceLogoUrl}
                    alt=""
                    className="h-full w-full rounded-[inherit] object-contain"
                  />
                ) : (
                  workspaceInitials
                )}
              </div>
              {isExpanded && (
                <div className="min-w-0">
                  <div
                    className="text-[14px] font-semibold truncate"
                    style={{ color: isLight ? "var(--texto)" : "#F5F6F6" }}
                  >
                    {workspaceTitle}
                  </div>
                  <div
                    className="text-[12px] truncate"
                    style={{ color: isLight ? "var(--texto-3)" : "#7F8C8C" }}
                  >
                    {workspaceSubtitle}
                  </div>
                </div>
              )}
            </Link>

            {isExpanded && (
              <button
                type="button"
                onClick={handleTogglePin}
                title={
                  isPinnedOpen
                    ? "Comprimir barra lateral"
                    : "Fijar barra lateral abierta"
                }
                aria-label={
                  isPinnedOpen
                    ? "Comprimir barra lateral"
                    : "Fijar barra lateral abierta"
                }
                className={`focus-boxik w-7 h-7 rounded-[6px] flex items-center justify-center cursor-pointer shrink-0 ${
                  isLight
                    ? "text-[#5E6871] hover:text-[#101418] hover:bg-black/[0.05]"
                    : "text-[#7D868E] hover:text-[#F5F6F6] hover:bg-white/[0.06]"
                }`}
              >
                <BoxikIcon
                  name={isPinnedOpen ? "chevron-left" : "chevron-right"}
                  size={16}
                />
              </button>
            )}
          </div>

          <nav
            data-tour="shell-nav"
            className="flex-1 overflow-y-auto overflow-x-hidden space-y-1"
          >
            {navGroups.map((group) => (
              <div key={group.title}>
                {isExpanded && (
                  <div
                    className="text-[11px] font-semibold tracking-[0.06em] uppercase px-2.5 pt-3.5 pb-1.5 whitespace-nowrap"
                    style={{ color: isLight ? "var(--texto-3)" : "#7D868E" }}
                  >
                    {group.title}
                  </div>
                )}
                <div className={`space-y-0.5 ${isExpanded ? "pt-0" : "pt-2"}`}>
                  {group.items.map((item) => {
                    const active = pathname === item.to;
                    const itemCls = active
                      ? isLight
                        ? "bg-black/[0.05] text-[#101418]"
                        : "bg-[#F5F6F6]/[0.08] text-[#F5F6F6]"
                      : isLight
                        ? "text-[#2A3138] hover:bg-black/[0.04] hover:text-[#101418]"
                        : "text-[#A9B0B6] hover:bg-white/[0.04] hover:text-[#F5F6F6]";
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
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
                        {isExpanded && (
                          <span className="truncate">{item.label}</span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          <div className="pt-2 space-y-1">
            {renderHelpMenu && (
              <button
                type="button"
                data-tour="shell-help"
                onClick={() => {
                  setHelpOpen((o) => !o);
                }}
                title="Ayuda"
                aria-haspopup="menu"
                aria-expanded={helpOpen}
                className={`focus-boxik w-full flex items-center ${
                  isExpanded ? "justify-start" : "justify-center"
                } gap-2.5 h-9 px-2.5 rounded-[6px] text-[14px] font-medium cursor-pointer whitespace-nowrap ${
                  isLight
                    ? "text-[#2A3138] hover:bg-black/[0.04] hover:text-[#101418]"
                    : "text-[#A9B0B6] hover:bg-white/[0.04] hover:text-[#F5F6F6]"
                }`}
              >
                <BoxikIcon name="ayuda" size={20} />
                {isExpanded ? (
                  <span>Ayuda</span>
                ) : (
                  <span className="sr-only">Ayuda</span>
                )}
              </button>
            )}

            {onSwitchWorkspace && (
              <button
                type="button"
                onClick={onSwitchWorkspace}
                title="Cambiar de espacio"
                className={`focus-boxik w-full flex items-center ${
                  isExpanded ? "justify-start" : "justify-center"
                } gap-2.5 h-9 px-2.5 rounded-[6px] text-[14px] font-medium cursor-pointer whitespace-nowrap ${
                  isLight
                    ? "text-[#2A3138] hover:bg-black/[0.04] hover:text-[#101418]"
                    : "text-[#A9B0B6] hover:bg-white/[0.04] hover:text-[#F5F6F6]"
                }`}
              >
                <BoxikIcon name="empresa" size={20} />
                {isExpanded && <span>Cambiar espacio</span>}
              </button>
            )}

            {profilePath && (
              <Link
                to={profilePath}
                title="Mi perfil"
                className={`focus-boxik w-full flex items-center ${
                  isExpanded ? "justify-start" : "justify-center"
                } gap-2.5 h-9 px-2.5 rounded-[6px] text-[14px] font-medium whitespace-nowrap ${
                  isLight
                    ? "text-[#2A3138] hover:bg-black/[0.04] hover:text-[#101418]"
                    : "text-[#A9B0B6] hover:bg-white/[0.04] hover:text-[#F5F6F6]"
                }`}
              >
                <BoxikIcon name="cliente" size={20} />
                {isExpanded && <span>Mi perfil</span>}
              </Link>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              title={isLight ? "Activar modo oscuro" : "Activar modo claro"}
              className={`focus-boxik w-full flex items-center ${
                isExpanded ? "justify-start" : "justify-center"
              } gap-2.5 h-9 px-2.5 rounded-[6px] text-[14px] font-medium cursor-pointer whitespace-nowrap ${
                isLight
                  ? "text-[#2A3138] hover:bg-black/[0.04] hover:text-[#101418]"
                  : "text-[#A9B0B6] hover:bg-white/[0.04] hover:text-[#F5F6F6]"
              }`}
            >
              <BoxikIcon name={isLight ? "luna" : "sol"} size={20} />
              {isExpanded && (
                <span>{isLight ? "Modo oscuro" : "Modo claro"}</span>
              )}
            </button>

            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                title="Cerrar sesión"
                className={`focus-boxik w-full flex items-center ${
                  isExpanded ? "justify-start" : "justify-center"
                } gap-2.5 h-9 px-2.5 rounded-[6px] text-[14px] font-medium cursor-pointer whitespace-nowrap ${
                  isLight
                    ? "text-[#2A3138] hover:bg-black/[0.04] hover:text-[#101418]"
                    : "text-[#A9B0B6] hover:bg-white/[0.04] hover:text-[#F5F6F6]"
                }`}
              >
                <BoxikIcon name="salir" size={20} />
                {isExpanded && <span>Cerrar sesión</span>}
              </button>
            )}

            <div
              className={`flex items-center ${
                isExpanded ? "justify-between" : "justify-center"
              } gap-2 px-2.5 pt-3 pb-1 mt-2 border-t`}
              style={{
                borderColor: isLight
                  ? "var(--borde)"
                  : "rgba(245, 246, 246, 0.08)",
              }}
            >
              {isExpanded && (
                <span
                  className="text-[12px] font-medium truncate"
                  style={{ color: isLight ? "var(--texto-3)" : "#7D868E" }}
                >
                  PRAGMA Studio
                </span>
              )}
              <BoxikIsotipo
                size={18}
                variant={isLight ? "color" : "negativo"}
              />
            </div>
          </div>
        </aside>
      </div>

      {/* Columna principal */}
      <div className="flex-1 min-w-0 flex flex-col">
        <ConnectivityBanner />

        {/* Header móvil */}
        <header
          className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 h-14 border-b"
          style={{
            backgroundColor: "var(--superficie)",
            borderColor: "var(--borde)",
          }}
        >
          <Link to={homePath} className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-[8px] flex items-center justify-center font-semibold text-[13px] shrink-0"
              style={{
                backgroundColor: "var(--marca-espacio)",
                color: "var(--marca-espacio-texto)",
              }}
            >
              {workspaceLogoUrl ? (
                <img
                  src={workspaceLogoUrl}
                  alt=""
                  className="h-full w-full rounded-[inherit] object-contain"
                />
              ) : (
                workspaceInitials
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold truncate">
                {workspaceTitle}
              </div>
              <div className="text-[11px] truncate text-[var(--texto-3)]">
                {workspaceSubtitle}
              </div>
            </div>
          </Link>

          <div className="flex items-center gap-1">
            {renderHelpMenu && (
              <button
                type="button"
                data-tour="shell-help"
                onClick={() => {
                  setHelpOpen((o) => !o);
                }}
                aria-label="Ayuda"
                aria-haspopup="menu"
                aria-expanded={helpOpen}
                className="w-11 h-11 rounded-[8px] flex items-center justify-center text-[var(--texto-2)] cursor-pointer"
              >
                <BoxikIcon name="ayuda" size={20} />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                isLight ? "Activar modo oscuro" : "Activar modo claro"
              }
              className="w-11 h-11 rounded-[8px] flex items-center justify-center text-[var(--texto-2)] cursor-pointer"
            >
              <BoxikIcon name={isLight ? "luna" : "sol"} size={20} />
            </button>
            <button
              type="button"
              onClick={() => {
                setMoreMenuOpen((o) => !o);
              }}
              aria-label="Abrir menú"
              data-tour="shell-mobile-menu"
              className="w-11 h-11 rounded-[8px] flex items-center justify-center text-[var(--texto)] cursor-pointer"
            >
              <BoxikIsotipo
                size={22}
                variant={isLight ? "color" : "negativo"}
              />
            </button>
          </div>
        </header>

        {moreMenuOpen && (
          <div
            className="md:hidden fixed inset-0 z-40 bg-[#101418]/50"
            onClick={() => {
              setMoreMenuOpen(false);
            }}
          >
            <div
              className="absolute right-3 top-16 w-64 rounded-[12px] border border-[var(--borde)] bg-[var(--superficie)] p-2 shadow-[var(--sombra)] space-y-1"
              onClick={(e) => {
                e.stopPropagation();
              }}
            >
              {flatItems.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => {
                    setMoreMenuOpen(false);
                  }}
                  className="flex items-center gap-2.5 h-11 px-3 rounded-[8px] text-[14px] font-medium hover:bg-black/5"
                >
                  <BoxikIcon name={item.icon} size={18} />
                  <span>{item.label}</span>
                </Link>
              ))}
              {onSwitchWorkspace && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onSwitchWorkspace();
                  }}
                  className="w-full flex items-center gap-2.5 h-11 px-3 rounded-[8px] text-[14px] font-medium hover:bg-black/5 cursor-pointer"
                >
                  <BoxikIcon name="empresa" size={18} />
                  <span>Cambiar espacio</span>
                </button>
              )}
              {profilePath && (
                <Link
                  to={profilePath}
                  onClick={() => {
                    setMoreMenuOpen(false);
                  }}
                  className="flex items-center gap-2.5 h-11 px-3 rounded-[8px] text-[14px] font-medium hover:bg-black/5"
                >
                  <BoxikIcon name="cliente" size={18} />
                  <span>Mi perfil</span>
                </Link>
              )}
              {onSignOut && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full flex items-center gap-2.5 h-11 px-3 rounded-[8px] text-[14px] font-medium text-[var(--peligro)] hover:bg-black/5 cursor-pointer"
                >
                  <BoxikIcon name="salir" size={18} />
                  <span>Cerrar sesión</span>
                </button>
              )}
            </div>
          </div>
        )}

        {helpOpen && renderHelpMenu && (
          <div className="fixed inset-0 z-50" onClick={closeHelp}>
            <div
              role="menu"
              aria-label="Ayuda"
              className={`absolute w-[min(300px,calc(100vw-24px))] rounded-[12px] border border-[var(--borde)] bg-[var(--superficie)] text-[var(--texto)] p-2 shadow-[var(--sombra)] right-3 top-16 md:right-auto md:top-auto md:bottom-4 ${
                isExpanded ? "md:left-[256px]" : "md:left-[72px]"
              }`}
              onClick={(e) => {
                e.stopPropagation();
              }}
            >
              {renderHelpMenu(closeHelp)}
            </div>
          </div>
        )}

        <main className="flex-1 min-w-0 pb-24 md:pb-8">
          <div className="max-w-[1280px] mx-auto px-4 py-5 md:px-8 md:py-7">
            {children}
          </div>
        </main>
      </div>

      {/* Barra inferior móvil */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--borde)] bg-[var(--superficie)] grid grid-cols-5 items-center h-[68px] pb-[env(safe-area-inset-bottom)]"
        aria-label="Navegación móvil"
      >
        {mobilePrimary.map((item) => (
          <MobileTab
            key={item.to}
            to={item.to}
            icon={item.icon}
            label={item.shortLabel ?? item.label}
            active={pathname === item.to}
          />
        ))}
        <div className="col-start-3 flex items-center justify-center">
          <button
            type="button"
            onClick={onPrimaryAction}
            aria-label={primaryActionLabel}
            className="w-[52px] h-[52px] -mt-2 rounded-[14px] flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
            style={{ backgroundColor: "#FF5A1F", color: "#101418" }}
          >
            <BoxikIcon name="mas" size={24} />
          </button>
        </div>
        {mobileSecondary.map((item) => (
          <MobileTab
            key={item.to}
            to={item.to}
            icon={item.icon}
            label={item.shortLabel ?? item.label}
            active={pathname === item.to}
          />
        ))}
      </nav>
    </div>
  );
}

function MobileTab({
  to,
  icon,
  label,
  active,
}: {
  to: string;
  icon: BoxikIconName;
  label: string;
  active: boolean;
}) {
  return (
    <Link
      to={to}
      className="flex flex-col items-center justify-center gap-0.5 min-h-[48px] text-[11px] font-medium"
      style={{ color: active ? "var(--texto)" : "var(--texto-3)" }}
    >
      <BoxikIcon name={icon} size={20} />
      <span className="truncate max-w-[64px]">{label}</span>
    </Link>
  );
}
