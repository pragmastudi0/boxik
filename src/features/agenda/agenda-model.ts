import type { OperationalStatus } from "@/shared/components/StatusChip";

export interface AppointmentItem {
  id: string;
  customer_id: string;
  vehicle_id: string;
  box_id: string | null;
  status: OperationalStatus;
  is_walk_in: boolean;
  is_off_hours: boolean;
  off_hours_reason: string | null;
  scheduled_start: string;
  scheduled_end: string;
  total_minor: number;
  version: number;
  notes: string | null;
  customer_name: string;
  customer_phone: string | null;
  vehicle_label: string;
  vehicle_plate: string;
  box_name: string;
  balance_due_minor: number;
  net_paid_minor: number;
}

export interface AgendaService {
  id: string;
  name: string;
  price_minor: number;
  estimated_minutes: number;
}

export const ASSIGNMENT_ROLE_LABELS: Record<string, string> = {
  receiver: "Recibió",
  worker: "Trabajó",
  deliverer: "Entregó",
};

/** Plantilla sugerida según el momento del turno (FR-WA-01). */
export const DEFAULT_TEMPLATE_BY_STATUS: Record<OperationalStatus, string> = {
  reserved: "confirm_appointment",
  received: "vehicle_received",
  in_progress: "vehicle_received",
  ready: "vehicle_ready",
  delivered: "thank_you",
  cancelled: "recover_customer",
  no_show: "recover_customer",
};

export const NEXT_TRANSITIONS: Record<
  OperationalStatus,
  Array<{
    to: OperationalStatus;
    label: string;
    perm: string;
    requiresReason?: boolean;
    variant?: "primary" | "secondary" | "destructive";
  }>
> = {
  reserved: [
    {
      to: "received",
      label: "Recibir vehículo",
      perm: "appointments.receive",
      variant: "primary",
    },
    {
      to: "no_show",
      label: "Marcar ausente",
      perm: "appointments.cancel",
      variant: "secondary",
    },
    {
      to: "cancelled",
      label: "Cancelar turno",
      perm: "appointments.cancel",
      requiresReason: true,
      variant: "destructive",
    },
  ],
  received: [
    {
      to: "in_progress",
      label: "Iniciar lavado",
      perm: "appointments.work",
      variant: "primary",
    },
    {
      to: "cancelled",
      label: "Cancelar turno",
      perm: "appointments.cancel",
      requiresReason: true,
      variant: "destructive",
    },
  ],
  in_progress: [
    {
      to: "ready",
      label: "Marcar listo",
      perm: "appointments.work",
      variant: "primary",
    },
    {
      to: "received",
      label: "Volver a recibido",
      perm: "appointments.update",
      requiresReason: true,
      variant: "secondary",
    },
  ],
  ready: [
    {
      to: "delivered",
      label: "Entregar vehículo",
      perm: "appointments.deliver",
      variant: "primary",
    },
    {
      to: "in_progress",
      label: "Reabrir trabajo",
      perm: "appointments.work",
      requiresReason: true,
      variant: "secondary",
    },
  ],
  delivered: [],
  cancelled: [
    {
      to: "reserved",
      label: "Reactivar reserva",
      perm: "appointments.update",
      requiresReason: true,
      variant: "secondary",
    },
  ],
  no_show: [
    {
      to: "reserved",
      label: "Reactivar reserva",
      perm: "appointments.update",
      requiresReason: true,
      variant: "secondary",
    },
  ],
};
