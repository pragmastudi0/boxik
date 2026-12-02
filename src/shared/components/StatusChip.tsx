export type OperationalStatus =
  | "reserved"
  | "received"
  | "in_progress"
  | "ready"
  | "delivered"
  | "cancelled"
  | "no_show";

const STATUS_STYLE: Record<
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

export function StatusChip({ status }: { status: OperationalStatus }) {
  const meta = STATUS_STYLE[status];
  return (
    <span
      className="inline-flex items-center gap-1.5 h-6 px-[9px] rounded-[6px] text-[12px] font-medium whitespace-nowrap"
      style={{ backgroundColor: meta.bg, color: meta.color }}
    >
      <span
        className="w-1.5 h-1.5 rounded-[2px] shrink-0"
        style={{ backgroundColor: meta.color }}
        aria-hidden="true"
      />
      {meta.label}
    </span>
  );
}
