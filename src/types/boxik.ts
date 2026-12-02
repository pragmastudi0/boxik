export type AppointmentStatus =
  | "pendiente"
  | "confirmado"
  | "recibido"
  | "en_proceso"
  | "listo"
  | "entregado"
  | "cancelado";

export type PaymentMethod =
  | "efectivo"
  | "transferencia"
  | "debito"
  | "credito"
  | "qr";

export type TeamRole = "owner" | "admin" | "manager" | "washer";

export type LoyaltySegment =
  | "reciente"
  | "por_recuperar"
  | "inactivo"
  | "sin_actividad";

export type LoyaltyFollowupStatus =
  | "pendiente"
  | "contactado"
  | "respondio"
  | "recuperado";

export interface Workspace {
  id: string;
  name: string;
  branch: string;
  initials: string;
  brandColor: string;
  phone: string;
  address: string;
  openingHour: string;
  closingHour: string;
  loyaltyRecoverDays: number;
  loyaltyInactiveDays: number;
  loyaltyLostDays: number;
}

export interface Box {
  id: string;
  workspaceId: string;
  name: string;
  category: string;
  sortOrder: number;
  active: boolean;
}

export interface TeamMember {
  id: string;
  workspaceId: string;
  name: string;
  initials: string;
  role: TeamRole;
  phone: string;
  active: boolean;
}

export interface ServiceItem {
  id: string;
  workspaceId: string;
  name: string;
  category: string;
  durationMinutes: number;
  priceArs: number;
  active: boolean;
}

export interface Customer {
  id: string;
  workspaceId: string;
  name: string;
  phone: string;
  email?: string;
  notes?: string;
  loyaltyStatus: LoyaltyFollowupStatus;
  lastContactAt?: string;
  nextFollowupAt?: string;
}

export interface Vehicle {
  id: string;
  workspaceId: string;
  customerId: string;
  plate: string;
  brandModel: string;
  color: string;
  vehicleType: string;
  observations?: string;
}

export interface Appointment {
  id: string;
  workspaceId: string;
  boxId: string;
  customerId: string;
  vehicleId: string;
  scheduledDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  durationMinutes: number;
  status: AppointmentStatus;
  serviceIds: string[];
  serviceSummary: string;
  totalPrice: number;
  receivedById?: string;
  washedById?: string;
  deliveredById?: string;
  observations?: string;
  paid: boolean;
  paymentMethod?: PaymentMethod;
  startedAt?: string;
  finishedAt?: string;
}

export interface WhatsappTemplate {
  id: string;
  workspaceId: string;
  actionKey:
    | "confirmar_turno"
    | "recordar_turno"
    | "ingreso_vehiculo"
    | "vehiculo_listo"
    | "agradecer_visita"
    | "recuperar_cliente";
  label: string;
  body: string;
  sortOrder: number;
}

export interface CashSession {
  id: string;
  workspaceId: string;
  sessionDate: string;
  status: "abierta" | "cerrada";
  openingBalance: number;
  openedAt: string;
  closedAt?: string;
  openedBy: string;
  closedBy?: string;
}

export interface CashMovement {
  id: string;
  workspaceId: string;
  sessionId: string;
  appointmentId?: string;
  movementType: "ingreso" | "egreso";
  concept: string;
  paymentMethod: PaymentMethod;
  amount: number;
  invoiced: boolean;
  createdAt: string;
}

export interface BoxikUser {
  id: string;
  name: string;
  initials: string;
  email: string;
  role: TeamRole;
  mode: "demo" | "supabase";
}

export interface BoxikState {
  workspace: Workspace;
  boxes: Box[];
  team: TeamMember[];
  services: ServiceItem[];
  customers: Customer[];
  vehicles: Vehicle[];
  appointments: Appointment[];
  templates: WhatsappTemplate[];
  cashSession: CashSession;
  movements: CashMovement[];
}
