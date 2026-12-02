import type {
  Appointment,
  AppointmentStatus,
  Customer,
  LoyaltySegment,
  PaymentMethod,
  Vehicle,
  Workspace,
} from "@/types/boxik";

export function formatARS(amount: number): string {
  const abs = Math.round(Math.abs(amount));
  const formatted = abs.toLocaleString("es-AR");
  return amount < 0 ? `- $ ${formatted}` : `$ ${formatted}`;
}

export function formatPlate(plate: string): string {
  return plate.toUpperCase().replace(/\s+/g, " ").trim();
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysISO(baseISO: string, days: number): string {
  const [y, m, d] = baseISO.split("-").map(Number);
  const dt = new Date(y, m - 1, d + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function formatDateLongES(dateISO: string): string {
  const [y, m, d] = dateISO.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

export function formatDateShortES(dateISO: string): string {
  const [y, m, d] = dateISO.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "2-digit",
  });
}

export function diffDaysISO(fromISO: string, toISO: string): number {
  const [y1, m1, d1] = fromISO.split("-").map(Number);
  const [y2, m2, d2] = toISO.split("-").map(Number);
  const t1 = new Date(y1, m1 - 1, d1).getTime();
  const t2 = new Date(y2, m2 - 1, d2).getTime();
  return Math.max(0, Math.round((t2 - t1) / (1000 * 60 * 60 * 24)));
}

export function getQuarterHourSlots(startHour = 8, endHour = 19): string[] {
  const slots: string[] = [];
  for (let h = startHour; h <= endHour; h++) {
    for (const m of [0, 15, 30, 45]) {
      if (h === endHour && m > 0) continue;
      slots.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
    }
  }
  return slots;
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMin: number): string {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export const STATUS_META: Record<
  AppointmentStatus,
  {
    label: string;
    bg: string;
    color: string;
    border: string;
  }
> = {
  pendiente: {
    label: "Pendiente",
    bg: "var(--pendiente-fondo)",
    color: "var(--pendiente)",
    border: "#D97706",
  },
  confirmado: {
    label: "Confirmado",
    bg: "var(--confirmado-fondo)",
    color: "var(--confirmado)",
    border: "#3A5263",
  },
  recibido: {
    label: "Recibido",
    bg: "var(--confirmado-fondo)",
    color: "var(--confirmado)",
    border: "#3A5263",
  },
  en_proceso: {
    label: "En proceso",
    bg: "var(--en-proceso-fondo)",
    color: "var(--en-proceso)",
    border: "#1D4ED8",
  },
  listo: {
    label: "Listo",
    bg: "var(--listo-fondo)",
    color: "var(--listo)",
    border: "#15803D",
  },
  entregado: {
    label: "Entregado",
    bg: "var(--borrador-fondo)",
    color: "var(--borrador)",
    border: "#5E6871",
  },
  cancelado: {
    label: "Cancelado",
    bg: "var(--cancelado-fondo)",
    color: "var(--cancelado)",
    border: "#B91C1C",
  },
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  debito: "Débito",
  credito: "Crédito",
  qr: "QR / Billetera",
};

export function normalizeWaPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("54")) return digits;
  if (digits.startsWith("0")) return `549${digits.slice(1)}`;
  if (digits.length === 10) return `549${digits}`;
  return digits;
}

export function interpolateWhatsappMessage(
  template: string,
  vars: {
    nombre: string;
    vehiculo: string;
    patente: string;
    horario: string;
    servicio: string;
    lavadero: string;
  }
): string {
  return template
    .replaceAll("{nombre}", vars.nombre)
    .replaceAll("{vehiculo}", vars.vehiculo)
    .replaceAll("{patente}", vars.patente)
    .replaceAll("{horario}", vars.horario)
    .replaceAll("{servicio}", vars.servicio)
    .replaceAll("{lavadero}", vars.lavadero);
}

export function buildWaMeUrl(phone: string, message: string): string {
  const clean = normalizeWaPhone(phone);
  return `https://wa.me/${clean}?text=${encodeURIComponent(message)}`;
}

export function getCustomerMetrics(
  customer: Customer,
  appointments: Appointment[],
  vehicles: Vehicle[],
  workspace: Workspace,
  todayISO: string
) {
  const custApps = appointments
    .filter((a) => a.customerId === customer.id && a.status !== "cancelado")
    .sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate));

  const custVehicles = vehicles.filter((v) => v.customerId === customer.id);
  const lastApp = custApps[0];
  const lastVisitDate = lastApp ? lastApp.scheduledDate : todayISO;
  const daysSinceLastVisit = lastApp
    ? diffDaysISO(lastVisitDate, todayISO)
    : 999;

  const totalSpent = custApps
    .filter((a) => a.paid || a.status === "entregado" || a.status === "listo")
    .reduce((acc, a) => acc + a.totalPrice, 0);

  // Servicio más frecuente
  const counts: Record<string, number> = {};
  for (const a of custApps) {
    counts[a.serviceSummary] = (counts[a.serviceSummary] || 0) + 1;
  }
  const topService =
    Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || "Lavado completo";

  let segment: LoyaltySegment = "reciente";
  if (daysSinceLastVisit >= workspace.loyaltyLostDays) {
    segment = "sin_actividad";
  } else if (daysSinceLastVisit >= workspace.loyaltyInactiveDays) {
    segment = "inactivo";
  } else if (daysSinceLastVisit >= workspace.loyaltyRecoverDays) {
    segment = "por_recuperar";
  }

  return {
    visitsCount: custApps.length,
    lastVisitDate,
    daysSinceLastVisit,
    totalSpent,
    topService,
    segment,
    vehicles: custVehicles,
    primaryVehicle: custVehicles[0],
  };
}

// Validación de color de workspace según brand-guidelines.md §3.1
function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

export function contrastRatio(hex1: string, hex2: string): number {
  const rgb1 = hexToRgb(hex1);
  const rgb2 = hexToRgb(hex2);
  if (!rgb1 || !rgb2) return 1;
  const l1 = relativeLuminance(rgb1);
  const l2 = relativeLuminance(rgb2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function isNearBrandOrange(hex: string): boolean {
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  const [r, g, b] = rgb;
  // Detecta tonos naranja señal (rojo alto, verde medio, azul bajo)
  return r > 200 && g >= 55 && g <= 145 && b < 80;
}

export function validateWorkspaceColor(hex: string): {
  valid: boolean;
  reason?: string;
  textColor: "#FFFFFF" | "#101418";
} {
  const rgb = hexToRgb(hex);
  if (!rgb) {
    return { valid: false, reason: "Ingresá un código HEX válido (#RRGGBB).", textColor: "#FFFFFF" };
  }
  if (isNearBrandOrange(hex)) {
    return {
      valid: false,
      reason: "Ese tono es muy cercano al Naranja Señal de Boxik. Elegí otro color (ej. Acero #3A5263).",
      textColor: "#FFFFFF",
    };
  }
  const vsTiza = contrastRatio(hex, "#F5F6F6");
  if (vsTiza < 3.0) {
    return {
      valid: false,
      reason: `Contraste insuficiente contra Tiza (${vsTiza.toFixed(1)}:1). Necesita al menos 3,0:1.`,
      textColor: "#101418",
    };
  }
  const vsWhite = contrastRatio(hex, "#FFFFFF");
  const vsAsfalto = contrastRatio(hex, "#101418");
  const textColor = vsWhite >= 4.5 || vsWhite >= vsAsfalto ? "#FFFFFF" : "#101418";
  return { valid: true, textColor };
}
