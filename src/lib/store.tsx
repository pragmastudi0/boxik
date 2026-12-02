"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { createSeedState, DEMO_USER } from "@/lib/seed-data";
import {
  createSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import {
  formatARS,
  formatPlate,
  getTodayISO,
  validateWorkspaceColor,
} from "@/lib/utils";
import type {
  Appointment,
  AppointmentStatus,
  Box,
  BoxikState,
  BoxikUser,
  CashMovement,
  Customer,
  LoyaltyFollowupStatus,
  PaymentMethod,
  ServiceItem,
  TeamMember,
  Vehicle,
  Workspace,
} from "@/types/boxik";

const STORAGE_KEY = "boxik-state-v1";
const SESSION_KEY = "boxik-session-v1";
const THEME_KEY = "boxik-tema";

export interface ToastItem {
  id: string;
  message: string;
  tone: "ok" | "error" | "info";
  undo?: () => void;
}

export interface NewAppointmentPayload {
  boxId: string;
  scheduledDate: string;
  startTime: string;
  serviceIds: string[];
  customerId?: string;
  newCustomerName?: string;
  newCustomerPhone?: string;
  vehicleId?: string;
  newVehiclePlate?: string;
  newVehicleModel?: string;
  newVehicleColor?: string;
  washedById?: string;
  observations?: string;
  status?: AppointmentStatus;
}

interface BoxikContextValue {
  ready: boolean;
  todayISO: string;
  user: BoxikUser | null;
  state: BoxikState;
  theme: "claro" | "oscuro";
  supabaseReady: boolean;
  toasts: ToastItem[];
  newAppointmentModalOpen: boolean;
  newAppointmentDefaults: Partial<NewAppointmentPayload> | null;
  chargeAppointmentId: string | null;
  whatsappTarget: { appointmentId?: string; customerId?: string } | null;
  setTheme: (theme: "claro" | "oscuro") => void;
  toggleTheme: () => void;
  loginDemo: (email?: string) => void;
  loginSupabase: (email: string, password: string) => Promise<{ error?: string }>;
  signUpSupabase: (email: string, password: string, workspaceName: string) => Promise<{ error?: string }>;
  logout: () => Promise<void>;
  notify: (message: string, tone?: ToastItem["tone"], undo?: () => void) => void;
  dismissToast: (id: string) => void;
  openNewAppointment: (defaults?: Partial<NewAppointmentPayload>) => void;
  closeNewAppointment: () => void;
  openChargeModal: (appointmentId: string) => void;
  closeChargeModal: () => void;
  openWhatsappModal: (target: { appointmentId?: string; customerId?: string }) => void;
  closeWhatsappModal: () => void;
  // Mutaciones
  createAppointment: (payload: NewAppointmentPayload) => Appointment;
  updateAppointment: (id: string, patch: Partial<Appointment>) => void;
  changeAppointmentStatus: (id: string, status: AppointmentStatus) => void;
  cancelAppointment: (id: string) => void;
  chargeAppointment: (id: string, method: PaymentMethod, invoiced?: boolean) => void;
  addCustomerWithVehicle: (input: {
    name: string;
    phone: string;
    email?: string;
    notes?: string;
    plate: string;
    brandModel: string;
    color: string;
    vehicleType: string;
    observations?: string;
  }) => { customer: Customer; vehicle: Vehicle };
  updateCustomer: (id: string, patch: Partial<Customer>) => void;
  updateLoyaltyStatus: (customerId: string, status: LoyaltyFollowupStatus) => void;
  addVehicleToCustomer: (input: Omit<Vehicle, "id" | "workspaceId">) => Vehicle;
  addCashMovement: (input: Omit<CashMovement, "id" | "workspaceId" | "sessionId" | "createdAt">) => void;
  toggleCashSession: (openingBalance?: number) => void;
  upsertService: (service: Omit<ServiceItem, "id" | "workspaceId"> & { id?: string }) => void;
  toggleServiceActive: (id: string) => void;
  upsertTeamMember: (member: Omit<TeamMember, "id" | "workspaceId"> & { id?: string }) => void;
  toggleTeamActive: (id: string) => void;
  upsertBox: (box: Omit<Box, "id" | "workspaceId"> & { id?: string }) => void;
  updateTemplate: (id: string, body: string) => void;
  updateWorkspace: (patch: Partial<Workspace>) => void;
  resetDemoData: () => void;
}

const BoxikContext = createContext<BoxikContextValue | null>(null);

function makeId(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function BoxikProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [todayISO, setTodayISO] = useState("2026-12-01");
  const [user, setUser] = useState<BoxikUser | null>(null);
  const [state, setState] = useState<BoxikState>(() => createSeedState("2026-12-01"));
  const [theme, setThemeState] = useState<"claro" | "oscuro">("claro");
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [newAppointmentModalOpen, setNewAppointmentModalOpen] = useState(false);
  const [newAppointmentDefaults, setNewAppointmentDefaults] =
    useState<Partial<NewAppointmentPayload> | null>(null);
  const [chargeAppointmentId, setChargeAppointmentId] = useState<string | null>(null);
  const [whatsappTarget, setWhatsappTarget] = useState<{
    appointmentId?: string;
    customerId?: string;
  } | null>(null);

  const supabaseReady = isSupabaseConfigured();

  // Inicialización desde localStorage y tema (asíncrona tras hidratación)
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      const realToday = getTodayISO();
      setTodayISO(realToday);
      try {
        const savedTheme = localStorage.getItem(THEME_KEY);
        if (savedTheme === "oscuro") {
          setThemeState("oscuro");
          document.documentElement.setAttribute("data-tema", "oscuro");
        }

        const rawState = localStorage.getItem(STORAGE_KEY);
        if (rawState) {
          const parsed = JSON.parse(rawState) as BoxikState;
          if (parsed && parsed.workspace && Array.isArray(parsed.appointments)) {
            setState(parsed);
          } else {
            setState(createSeedState(realToday));
          }
        } else {
          setState(createSeedState(realToday));
        }

        const rawSession = localStorage.getItem(SESSION_KEY);
        if (rawSession) {
          setUser(JSON.parse(rawSession) as BoxikUser);
        }
      } catch {
        // Fallback limpio al seed inicial
      } finally {
        setReady(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Aplicar color configurable del workspace
  useEffect(() => {
    const check = validateWorkspaceColor(state.workspace.brandColor);
    const color = check.valid ? state.workspace.brandColor : "#3A5263";
    document.documentElement.style.setProperty("--marca-espacio", color);
    document.documentElement.style.setProperty("--marca-espacio-texto", check.textColor);
  }, [state.workspace.brandColor]);

  // Persistir estado
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignorar errores de cuota
    }
  }, [state, ready]);

  // Verificar sesión Supabase si está configurado
  useEffect(() => {
    if (!supabaseReady) return;
    const sb = createSupabaseBrowserClient();
    if (!sb) return;
    sb.auth.getUser().then(({ data }) => {
      if (data.user) {
        const email = data.user.email || "";
        const name = (data.user.user_metadata?.name as string) || email.split("@")[0] || "Usuario";
        const initials = name
          .split(" ")
          .map((p) => p[0])
          .join("")
          .toUpperCase()
          .slice(0, 2);
        const sbUser: BoxikUser = {
          id: data.user.id,
          name,
          initials: initials || "BX",
          email,
          role: "owner",
          mode: "supabase",
        };
        setUser(sbUser);
        localStorage.setItem(SESSION_KEY, JSON.stringify(sbUser));
      }
    });
  }, [supabaseReady]);

  const setTheme = useCallback((next: "claro" | "oscuro") => {
    setThemeState(next);
    if (next === "oscuro") {
      document.documentElement.setAttribute("data-tema", "oscuro");
    } else {
      document.documentElement.removeAttribute("data-tema");
    }
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "claro" ? "oscuro" : "claro");
  }, [theme, setTheme]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: ToastItem["tone"] = "ok", undo?: () => void) => {
      const id = makeId("tst");
      setToasts((prev) => [...prev.slice(-2), { id, message, tone, undo }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  const loginDemo = useCallback(
    (email?: string) => {
      const demoUser: BoxikUser = {
        ...DEMO_USER,
        email: email?.trim() || DEMO_USER.email,
      };
      setUser(demoUser);
      localStorage.setItem(SESSION_KEY, JSON.stringify(demoUser));
      notify("Sesión iniciada en Lavadero Del Parque.", "info");
    },
    [notify]
  );

  const loginSupabase = useCallback(
    async (email: string, password: string): Promise<{ error?: string }> => {
      const sb = createSupabaseBrowserClient();
      if (!sb) {
        return { error: "Supabase no está configurado en .env.local. Usá el acceso demo." };
      }
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        return { error: "No pudimos validar tus datos. Revisá correo y contraseña." };
      }
      if (data.user) {
        const name = (data.user.user_metadata?.name as string) || email.split("@")[0];
        const sbUser: BoxikUser = {
          id: data.user.id,
          name,
          initials: name.slice(0, 2).toUpperCase(),
          email,
          role: "owner",
          mode: "supabase",
        };
        setUser(sbUser);
        localStorage.setItem(SESSION_KEY, JSON.stringify(sbUser));
      }
      return {};
    },
    []
  );

  const signUpSupabase = useCallback(
    async (
      email: string,
      password: string,
      workspaceName: string
    ): Promise<{ error?: string }> => {
      const sb = createSupabaseBrowserClient();
      if (!sb) {
        return { error: "Supabase no está configurado en .env.local." };
      }
      const { error } = await sb.auth.signUp({
        email,
        password,
        options: {
          data: { workspace_name: workspaceName },
        },
      });
      if (error) {
        return { error: error.message };
      }
      notify("Cuenta creada. Revisá tu correo para confirmar.", "ok");
      return {};
    },
    [notify]
  );

  const logout = useCallback(async () => {
    const sb = createSupabaseBrowserClient();
    if (sb) {
      await sb.auth.signOut();
    }
    setUser(null);
    localStorage.removeItem(SESSION_KEY);
  }, []);

  const openNewAppointment = useCallback((defaults?: Partial<NewAppointmentPayload>) => {
    setNewAppointmentDefaults(defaults || null);
    setNewAppointmentModalOpen(true);
  }, []);

  const closeNewAppointment = useCallback(() => {
    setNewAppointmentModalOpen(false);
    setNewAppointmentDefaults(null);
  }, []);

  const openChargeModal = useCallback((appointmentId: string) => {
    setChargeAppointmentId(appointmentId);
  }, []);

  const closeChargeModal = useCallback(() => {
    setChargeAppointmentId(null);
  }, []);

  const openWhatsappModal = useCallback(
    (target: { appointmentId?: string; customerId?: string }) => {
      setWhatsappTarget(target);
    },
    []
  );

  const closeWhatsappModal = useCallback(() => {
    setWhatsappTarget(null);
  }, []);

  const createAppointment = useCallback(
    (payload: NewAppointmentPayload): Appointment => {
      const servicesSelected = state.services.filter((s) =>
        payload.serviceIds.includes(s.id)
      );
      const totalPrice = servicesSelected.reduce((acc, s) => acc + s.priceArs, 0);
      const durationMinutes = Math.max(
        30,
        servicesSelected.reduce((acc, s) => acc + s.durationMinutes, 0)
      );
      const serviceSummary =
        servicesSelected.map((s) => s.name).join(" + ") || "Lavado completo";

      let customerId = payload.customerId || "";
      let vehicleId = payload.vehicleId || "";
      const newCustomers = [...state.customers];
      const newVehicles = [...state.vehicles];

      if (!customerId && payload.newCustomerName) {
        customerId = makeId("cli");
        newCustomers.unshift({
          id: customerId,
          workspaceId: state.workspace.id,
          name: payload.newCustomerName.trim(),
          phone: (payload.newCustomerPhone || "").trim(),
          loyaltyStatus: "pendiente",
        });
      }

      if (!vehicleId && payload.newVehiclePlate) {
        vehicleId = makeId("veh");
        newVehicles.unshift({
          id: vehicleId,
          workspaceId: state.workspace.id,
          customerId,
          plate: formatPlate(payload.newVehiclePlate),
          brandModel: payload.newVehicleModel?.trim() || "Vehículo",
          color: payload.newVehicleColor?.trim() || "Sin especificar",
          vehicleType: "Auto",
          observations: payload.observations,
        });
      }

      const appointment: Appointment = {
        id: makeId("apt"),
        workspaceId: state.workspace.id,
        boxId: payload.boxId,
        customerId,
        vehicleId,
        scheduledDate: payload.scheduledDate,
        startTime: payload.startTime,
        durationMinutes,
        status: payload.status || "confirmado",
        serviceIds: payload.serviceIds,
        serviceSummary,
        totalPrice,
        washedById: payload.washedById,
        observations: payload.observations,
        paid: false,
      };

      setState((prev) => ({
        ...prev,
        customers: newCustomers,
        vehicles: newVehicles,
        appointments: [...prev.appointments, appointment],
      }));

      notify("Turno guardado.", "ok");
      return appointment;
    },
    [state.services, state.customers, state.vehicles, state.workspace.id, notify]
  );

  const updateAppointment = useCallback(
    (id: string, patch: Partial<Appointment>) => {
      setState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) =>
          a.id === id ? { ...a, ...patch } : a
        ),
      }));
    },
    []
  );

  const changeAppointmentStatus = useCallback(
    (id: string, status: AppointmentStatus) => {
      const target = state.appointments.find((a) => a.id === id);
      if (!target) return;
      const previousStatus = target.status;

      setState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) => {
          if (a.id !== id) return a;
          const nowIso = new Date().toISOString();
          return {
            ...a,
            status,
            startedAt: status === "en_proceso" && !a.startedAt ? nowIso : a.startedAt,
            finishedAt: status === "listo" || status === "entregado" ? nowIso : a.finishedAt,
          };
        }),
      }));

      const vehicle = state.vehicles.find((v) => v.id === target.vehicleId);
      const box = state.boxes.find((b) => b.id === target.boxId);

      const statusMessages: Partial<Record<AppointmentStatus, string>> = {
        recibido: `${vehicle?.plate || "Vehículo"} recibido en ${box?.name || "box"}.`,
        en_proceso: `${vehicle?.plate || "Vehículo"} ingresó a ${box?.name || "box"}.`,
        listo: `${box?.name || "Box"} libre. ${vehicle?.plate || "Vehículo"} listo para retirar.`,
        entregado: `${vehicle?.plate || "Vehículo"} entregado.`,
        cancelado: `Turno de ${vehicle?.plate || "vehículo"} cancelado.`,
      };

      notify(statusMessages[status] || "Estado actualizado.", "info", () => {
        setState((prev) => ({
          ...prev,
          appointments: prev.appointments.map((a) =>
            a.id === id ? { ...a, status: previousStatus } : a
          ),
        }));
      });
    },
    [state.appointments, state.vehicles, state.boxes, notify]
  );

  const cancelAppointment = useCallback(
    (id: string) => {
      changeAppointmentStatus(id, "cancelado");
    },
    [changeAppointmentStatus]
  );

  const chargeAppointment = useCallback(
    (id: string, method: PaymentMethod, invoiced = true) => {
      const target = state.appointments.find((a) => a.id === id);
      if (!target) return;
      const vehicle = state.vehicles.find((v) => v.id === target.vehicleId);

      const movement: CashMovement = {
        id: makeId("mov"),
        workspaceId: state.workspace.id,
        sessionId: state.cashSession.id,
        appointmentId: id,
        movementType: "ingreso",
        concept: `${vehicle?.plate || "Turno"} · ${target.serviceSummary}`,
        paymentMethod: method,
        amount: target.totalPrice,
        invoiced,
        createdAt: new Date().toISOString(),
      };

      setState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) =>
          a.id === id
            ? {
                ...a,
                paid: true,
                paymentMethod: method,
                status: a.status === "listo" ? "entregado" : a.status,
              }
            : a
        ),
        movements: [movement, ...prev.movements],
      }));

      notify(`Cobro registrado (${formatARS(target.totalPrice)}).`, "ok");
    },
    [state.appointments, state.vehicles, state.workspace.id, state.cashSession.id, notify]
  );

  const addCustomerWithVehicle = useCallback(
    (input: {
      name: string;
      phone: string;
      email?: string;
      notes?: string;
      plate: string;
      brandModel: string;
      color: string;
      vehicleType: string;
      observations?: string;
    }) => {
      const customer: Customer = {
        id: makeId("cli"),
        workspaceId: state.workspace.id,
        name: input.name.trim(),
        phone: input.phone.trim(),
        email: input.email?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
        loyaltyStatus: "pendiente",
      };
      const vehicle: Vehicle = {
        id: makeId("veh"),
        workspaceId: state.workspace.id,
        customerId: customer.id,
        plate: formatPlate(input.plate),
        brandModel: input.brandModel.trim(),
        color: input.color.trim() || "Sin especificar",
        vehicleType: input.vehicleType || "Auto",
        observations: input.observations?.trim() || undefined,
      };
      setState((prev) => ({
        ...prev,
        customers: [customer, ...prev.customers],
        vehicles: [vehicle, ...prev.vehicles],
      }));
      notify("Cliente y vehículo guardados.", "ok");
      return { customer, vehicle };
    },
    [state.workspace.id, notify]
  );

  const updateCustomer = useCallback((id: string, patch: Partial<Customer>) => {
    setState((prev) => ({
      ...prev,
      customers: prev.customers.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  }, []);

  const updateLoyaltyStatus = useCallback(
    (customerId: string, status: LoyaltyFollowupStatus) => {
      setState((prev) => ({
        ...prev,
        customers: prev.customers.map((c) =>
          c.id === customerId
            ? {
                ...c,
                loyaltyStatus: status,
                lastContactAt: new Date().toISOString(),
              }
            : c
        ),
      }));
      notify("Seguimiento actualizado.", "ok");
    },
    [notify]
  );

  const addVehicleToCustomer = useCallback(
    (input: Omit<Vehicle, "id" | "workspaceId">): Vehicle => {
      const vehicle: Vehicle = {
        ...input,
        id: makeId("veh"),
        workspaceId: state.workspace.id,
        plate: formatPlate(input.plate),
      };
      setState((prev) => ({
        ...prev,
        vehicles: [vehicle, ...prev.vehicles],
      }));
      notify("Vehículo agregado.", "ok");
      return vehicle;
    },
    [state.workspace.id, notify]
  );

  const addCashMovement = useCallback(
    (input: Omit<CashMovement, "id" | "workspaceId" | "sessionId" | "createdAt">) => {
      const movement: CashMovement = {
        ...input,
        id: makeId("mov"),
        workspaceId: state.workspace.id,
        sessionId: state.cashSession.id,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        movements: [movement, ...prev.movements],
      }));
      notify(
        `${input.movementType === "ingreso" ? "Ingreso" : "Egreso"} registrado (${formatARS(input.amount)}).`,
        "ok"
      );
    },
    [state.workspace.id, state.cashSession.id, notify]
  );

  const toggleCashSession = useCallback(
    (openingBalance = 25000) => {
      if (state.cashSession.status === "abierta") {
        const ingresos = state.movements
          .filter((m) => m.sessionId === state.cashSession.id && m.movementType === "ingreso")
          .reduce((a, m) => a + m.amount, 0);
        const egresos = state.movements
          .filter((m) => m.sessionId === state.cashSession.id && m.movementType === "egreso")
          .reduce((a, m) => a + m.amount, 0);
        setState((prev) => ({
          ...prev,
          cashSession: {
            ...prev.cashSession,
            status: "cerrada",
            closedAt: new Date().toISOString(),
            closedBy: user?.name || "Mariana G.",
          },
        }));
        notify(`Caja cerrada. Saldo del día: ${formatARS(ingresos - egresos)}.`, "ok");
      } else {
        const today = getTodayISO();
        setState((prev) => ({
          ...prev,
          cashSession: {
            id: makeId("ses"),
            workspaceId: prev.workspace.id,
            sessionDate: today,
            status: "abierta",
            openingBalance,
            openedAt: new Date().toISOString(),
            openedBy: user?.name || "Mariana G.",
          },
        }));
        notify("Caja abierta.", "ok");
      }
    },
    [state.cashSession, state.movements, user?.name, notify]
  );

  const upsertService = useCallback(
    (service: Omit<ServiceItem, "id" | "workspaceId"> & { id?: string }) => {
      setState((prev) => {
        if (service.id) {
          return {
            ...prev,
            services: prev.services.map((s) =>
              s.id === service.id ? { ...s, ...service } : s
            ),
          };
        }
        const created: ServiceItem = {
          ...service,
          id: makeId("srv"),
          workspaceId: prev.workspace.id,
        };
        return { ...prev, services: [...prev.services, created] };
      });
      notify("Servicio guardado.", "ok");
    },
    [notify]
  );

  const toggleServiceActive = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      services: prev.services.map((s) =>
        s.id === id ? { ...s, active: !s.active } : s
      ),
    }));
  }, []);

  const upsertTeamMember = useCallback(
    (member: Omit<TeamMember, "id" | "workspaceId"> & { id?: string }) => {
      setState((prev) => {
        if (member.id) {
          return {
            ...prev,
            team: prev.team.map((t) =>
              t.id === member.id ? { ...t, ...member } : t
            ),
          };
        }
        const created: TeamMember = {
          ...member,
          id: makeId("tm"),
          workspaceId: prev.workspace.id,
        };
        return { ...prev, team: [...prev.team, created] };
      });
      notify("Integrante guardado.", "ok");
    },
    [notify]
  );

  const toggleTeamActive = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      team: prev.team.map((t) => (t.id === id ? { ...t, active: !t.active } : t)),
    }));
  }, []);

  const upsertBox = useCallback(
    (box: Omit<Box, "id" | "workspaceId"> & { id?: string }) => {
      setState((prev) => {
        if (box.id) {
          return {
            ...prev,
            boxes: prev.boxes.map((b) => (b.id === box.id ? { ...b, ...box } : b)),
          };
        }
        const created: Box = {
          ...box,
          id: makeId("box"),
          workspaceId: prev.workspace.id,
        };
        return { ...prev, boxes: [...prev.boxes, created] };
      });
      notify("Box actualizado.", "ok");
    },
    [notify]
  );

  const updateTemplate = useCallback(
    (id: string, body: string) => {
      setState((prev) => ({
        ...prev,
        templates: prev.templates.map((t) => (t.id === id ? { ...t, body } : t)),
      }));
      notify("Plantilla de WhatsApp guardada.", "ok");
    },
    [notify]
  );

  const updateWorkspace = useCallback(
    (patch: Partial<Workspace>) => {
      setState((prev) => ({
        ...prev,
        workspace: { ...prev.workspace, ...patch },
      }));
      notify("Ajustes guardados.", "ok");
    },
    [notify]
  );

  const resetDemoData = useCallback(() => {
    const fresh = createSeedState();
    setState(fresh);
    notify("Datos de demostración restaurados.", "info");
  }, [notify]);

  const value = useMemo<BoxikContextValue>(
    () => ({
      ready,
      todayISO,
      user,
      state,
      theme,
      supabaseReady,
      toasts,
      newAppointmentModalOpen,
      newAppointmentDefaults,
      chargeAppointmentId,
      whatsappTarget,
      setTheme,
      toggleTheme,
      loginDemo,
      loginSupabase,
      signUpSupabase,
      logout,
      notify,
      dismissToast,
      openNewAppointment,
      closeNewAppointment,
      openChargeModal,
      closeChargeModal,
      openWhatsappModal,
      closeWhatsappModal,
      createAppointment,
      updateAppointment,
      changeAppointmentStatus,
      cancelAppointment,
      chargeAppointment,
      addCustomerWithVehicle,
      updateCustomer,
      updateLoyaltyStatus,
      addVehicleToCustomer,
      addCashMovement,
      toggleCashSession,
      upsertService,
      toggleServiceActive,
      upsertTeamMember,
      toggleTeamActive,
      upsertBox,
      updateTemplate,
      updateWorkspace,
      resetDemoData,
    }),
    [
      ready,
      todayISO,
      user,
      state,
      theme,
      supabaseReady,
      toasts,
      newAppointmentModalOpen,
      newAppointmentDefaults,
      chargeAppointmentId,
      whatsappTarget,
      setTheme,
      toggleTheme,
      loginDemo,
      loginSupabase,
      signUpSupabase,
      logout,
      notify,
      dismissToast,
      openNewAppointment,
      closeNewAppointment,
      openChargeModal,
      closeChargeModal,
      openWhatsappModal,
      closeWhatsappModal,
      createAppointment,
      updateAppointment,
      changeAppointmentStatus,
      cancelAppointment,
      chargeAppointment,
      addCustomerWithVehicle,
      updateCustomer,
      updateLoyaltyStatus,
      addVehicleToCustomer,
      addCashMovement,
      toggleCashSession,
      upsertService,
      toggleServiceActive,
      upsertTeamMember,
      toggleTeamActive,
      upsertBox,
      updateTemplate,
      updateWorkspace,
      resetDemoData,
    ]
  );

  return <BoxikContext.Provider value={value}>{children}</BoxikContext.Provider>;
}

export function useBoxik(): BoxikContextValue {
  const ctx = useContext(BoxikContext);
  if (!ctx) {
    throw new Error("useBoxik debe usarse dentro de BoxikProvider.");
  }
  return ctx;
}
