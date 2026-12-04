import { customerFullNameSchema } from "@/features/customers/customer-rules";
import {
  VEHICLE_TYPE_VALUES,
  type VehicleType,
} from "@/features/vehicles/vehicle-options";
import { normalizePhoneToE164 } from "@/shared/lib/phone";
import {
  detectArgentinePlateFormat,
  normalizePlateString,
  validateAndNormalizePlate,
  type PlateFormat,
} from "@/shared/lib/plate";

/** Resultado de boxik.search_intake: clientes del workspace con sus vehículos activos. */
export interface IntakeVehicle {
  id: string;
  plate_normalized: string | null;
  plate_format: PlateFormat;
  vehicle_type: string;
  brand: string;
  model: string;
  color: string | null;
  plate_exact: boolean;
}

export type IntakeMatchKind = "plate_exact" | "plate" | "phone" | "name";

export interface IntakeCustomer {
  customer_id: string;
  full_name: string;
  phone_e164: string | null;
  match: IntakeMatchKind;
  vehicles: IntakeVehicle[];
}

const PLATE_FORMATS: readonly string[] = [
  "mercosur_car",
  "mercosur_moto",
  "old_1995",
  "other_foreign",
  "unplated",
];
const MATCH_KINDS: readonly string[] = [
  "plate_exact",
  "plate",
  "phone",
  "name",
];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

/** Lee la respuesta JSON de la RPC sin confiar en su forma. */
export function parseIntakeResults(json: unknown): IntakeCustomer[] {
  if (!Array.isArray(json)) return [];
  const out: IntakeCustomer[] = [];
  for (const row of json) {
    if (!isRecord(row)) continue;
    const id = str(row.customer_id);
    const name = str(row.full_name);
    const match = str(row.match);
    if (!id || !name || !match || !MATCH_KINDS.includes(match)) continue;
    const vehicles: IntakeVehicle[] = [];
    if (Array.isArray(row.vehicles)) {
      for (const v of row.vehicles) {
        if (!isRecord(v)) continue;
        const vid = str(v.id);
        const fmt = str(v.plate_format);
        const brand = str(v.brand);
        const model = str(v.model);
        if (!vid || !fmt || !PLATE_FORMATS.includes(fmt) || !brand || !model)
          continue;
        vehicles.push({
          id: vid,
          plate_normalized: str(v.plate_normalized),
          plate_format: fmt as PlateFormat,
          vehicle_type: str(v.vehicle_type) ?? "car",
          brand,
          model,
          color: str(v.color),
          plate_exact: v.plate_exact === true,
        });
      }
    }
    out.push({
      customer_id: id,
      full_name: name,
      phone_e164: str(row.phone_e164),
      match: match as IntakeMatchKind,
      vehicles,
    });
  }
  return out;
}

/** Escenario A: una sola patente exacta, con un único titular, se completa sola. */
export function findExactPlate(
  results: IntakeCustomer[],
): { customer: IntakeCustomer; vehicle: IntakeVehicle } | null {
  const hits = results.flatMap((c) =>
    c.vehicles
      .filter((v) => v.plate_exact)
      .map((v) => ({ customer: c, vehicle: v })),
  );
  return hits.length === 1 ? (hits[0] ?? null) : null;
}

export type TermKind = "plate" | "phone" | "name";

/** Qué parece haber escrito la persona, para precargar el alta. */
export function classifyTerm(raw: string): TermKind {
  const term = raw.trim();
  const digits = term.replace(/\D/g, "");
  const letters = term.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, "");
  if (digits.length >= 6 && letters.length === 0) return "phone";
  const plate = normalizePlateString(term);
  if (
    plate.length >= 6 &&
    plate.length <= 7 &&
    detectArgentinePlateFormat(plate) !== null
  ) {
    return "plate";
  }
  return "name";
}

export type PlateMode = "auto" | "other_foreign" | "unplated";

export interface NewCustomerDraft {
  fullName: string;
  phone: string;
}

export interface NewVehicleDraft {
  plateMode: PlateMode;
  plate: string;
  vehicleType: VehicleType;
  brand: string;
  model: string;
  color: string;
}

export const EMPTY_CUSTOMER: NewCustomerDraft = { fullName: "", phone: "" };
export const EMPTY_VEHICLE: NewVehicleDraft = {
  plateMode: "auto",
  plate: "",
  vehicleType: "car",
  brand: "",
  model: "",
  color: "",
};

/** Precarga el alta con lo que se buscó: patente, teléfono o nombre. */
export function draftsFromTerm(term: string): {
  customer: NewCustomerDraft;
  vehicle: NewVehicleDraft;
} {
  const kind = classifyTerm(term);
  const t = term.trim();
  return {
    customer: {
      fullName: kind === "name" ? t : "",
      phone: kind === "phone" ? t : "",
    },
    vehicle: { ...EMPTY_VEHICLE, plate: kind === "plate" ? t : "" },
  };
}

export interface NewCustomerPayload {
  full_name: string;
  phone_raw: string | null;
  phone_e164: string | null;
}

export interface NewVehiclePayload {
  plate_raw: string | null;
  plate_format: PlateFormat;
  plate_normalized: string | null;
  vehicle_type: VehicleType;
  brand: string;
  model: string;
  color: string | null;
}

type Validation<T, F extends string> =
  { ok: true; value: T } | { ok: false; errors: Partial<Record<F, string>> };

/** Mismas reglas que el alta desde Clientes: nombre obligatorio, teléfono opcional y válido. */
export function validateNewCustomer(
  d: NewCustomerDraft,
): Validation<NewCustomerPayload, "fullName" | "phone"> {
  const errors: Partial<Record<"fullName" | "phone", string>> = {};
  const name = customerFullNameSchema.safeParse(d.fullName);
  if (!name.success) {
    errors.fullName = name.error.issues[0]?.message ?? "Nombre inválido.";
  }
  let phoneE164: string | null = null;
  const phoneRaw = d.phone.trim();
  if (phoneRaw) {
    const p = normalizePhoneToE164(phoneRaw, "AR");
    if (!p.valid || !p.e164) {
      errors.phone = p.error ?? "Teléfono inválido.";
    } else {
      phoneE164 = p.e164;
    }
  }
  if (!name.success || errors.phone) return { ok: false, errors };
  return {
    ok: true,
    value: {
      full_name: name.data,
      phone_raw: phoneRaw || null,
      phone_e164: phoneE164,
    },
  };
}

/** Mismas reglas que el alta desde Vehículos: patente según su formato, marca y modelo. */
export function validateNewVehicle(
  d: NewVehicleDraft,
): Validation<NewVehiclePayload, "plate" | "brand" | "model"> {
  const errors: Partial<Record<"plate" | "brand" | "model", string>> = {};
  const plate = validateAndNormalizePlate(
    d.plate,
    d.plateMode === "auto" ? undefined : d.plateMode,
  );
  if (!plate.valid) errors.plate = plate.error ?? "Patente inválida.";
  const brand = d.brand.trim();
  const model = d.model.trim();
  if (!brand) errors.brand = "Ingresá la marca.";
  if (!model) errors.model = "Ingresá el modelo.";
  if (brand.length > 80) errors.brand = "La marca es demasiado larga.";
  if (model.length > 80) errors.model = "El modelo es demasiado largo.";
  if (!VEHICLE_TYPE_VALUES.includes(d.vehicleType)) {
    errors.model ??= "Elegí el tipo de vehículo.";
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      plate_raw: plate.format === "unplated" ? null : d.plate.trim(),
      plate_format: plate.format,
      plate_normalized: plate.normalized,
      vehicle_type: d.vehicleType,
      brand,
      model,
      color: d.color.trim() || null,
    },
  };
}

/** Texto del botón principal según lo que se va a registrar. */
export function submitLabel({
  isWalkIn,
  newCustomer,
  newVehicle,
}: {
  isWalkIn: boolean;
  newCustomer: boolean;
  newVehicle: boolean;
}): string {
  const end = isWalkIn ? "recepción" : "turno";
  if (newCustomer) return `Registrar cliente, vehículo y ${end}`;
  if (newVehicle) return `Registrar vehículo y ${end}`;
  return isWalkIn ? "Confirmar recepción" : "Confirmar turno";
}

export const MATCH_LABEL: Record<IntakeMatchKind, string> = {
  plate_exact: "Patente exacta",
  plate: "Patente",
  phone: "Teléfono",
  name: "Nombre",
};
