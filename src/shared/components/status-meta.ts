export type OperationalStatus =
  | "reserved"
  | "received"
  | "in_progress"
  | "ready"
  | "delivered"
  | "cancelled"
  | "no_show";

export const STATUS_STYLE: Record<
  OperationalStatus,
  { label: string; bg: string; color: string }
> = {
  reserved: {
    label: "Reservado",
    bg: "var(--confirmado-fondo)",
    color: "var(--confirmado)",
  },
  received: {
    label: "Recibido",
    bg: "var(--pendiente-fondo)",
    color: "var(--pendiente)",
  },
  in_progress: {
    label: "En proceso",
    bg: "var(--en-proceso-fondo)",
    color: "var(--en-proceso)",
  },
  ready: {
    label: "Listo",
    bg: "var(--listo-fondo)",
    color: "var(--listo)",
  },
  delivered: {
    label: "Entregado",
    bg: "var(--borrador-fondo)",
    color: "var(--borrador)",
  },
  cancelled: {
    label: "Cancelado",
    bg: "var(--cancelado-fondo)",
    color: "var(--cancelado)",
  },
  no_show: {
    label: "Ausente",
    bg: "var(--cancelado-fondo)",
    color: "var(--cancelado)",
  },
};

export const STATUS_LABELS = Object.fromEntries(
  Object.entries(STATUS_STYLE).map(([status, meta]) => [status, meta.label]),
) as Record<OperationalStatus, string>;
