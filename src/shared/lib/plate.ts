export type PlateFormat =
  "mercosur_car" | "mercosur_moto" | "old_1995" | "other_foreign" | "unplated";

export interface NormalizedPlateResult {
  normalized: string | null;
  formatted: string;
  format: PlateFormat;
  valid: boolean;
  error?: string;
}

const MERCOSUR_CAR_RE = /^[A-Z]{2}\d{3}[A-Z]{2}$/;
const MERCOSUR_MOTO_RE = /^[A-Z]\d{3}[A-Z]{3}$/;
const OLD_1995_RE = /^[A-Z]{3}\d{3}$/;
const FOREIGN_RE = /^[A-Z0-9]{4,12}$/;

export function normalizePlateString(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function detectArgentinePlateFormat(
  normalized: string,
): PlateFormat | null {
  if (MERCOSUR_CAR_RE.test(normalized)) return "mercosur_car";
  if (MERCOSUR_MOTO_RE.test(normalized)) return "mercosur_moto";
  if (OLD_1995_RE.test(normalized)) return "old_1995";
  return null;
}

export function formatPlateForDisplay(
  normalized: string | null,
  format: PlateFormat,
): string {
  if (!normalized || format === "unplated") return "SIN PATENTE";
  if (format === "mercosur_car" && normalized.length === 7) {
    return `${normalized.slice(0, 2)} ${normalized.slice(2, 5)} ${normalized.slice(5)}`;
  }
  if (format === "mercosur_moto" && normalized.length === 7) {
    return `${normalized.slice(0, 1)} ${normalized.slice(1, 4)} ${normalized.slice(4)}`;
  }
  if (format === "old_1995" && normalized.length === 6) {
    return `${normalized.slice(0, 3)} ${normalized.slice(3)}`;
  }
  return normalized;
}

export function validateAndNormalizePlate(
  raw: string,
  requestedFormat?: PlateFormat,
): NormalizedPlateResult {
  if (requestedFormat === "unplated") {
    return {
      normalized: null,
      formatted: "SIN PATENTE",
      format: "unplated",
      valid: true,
    };
  }

  const normalized = normalizePlateString(raw);
  if (!normalized) {
    return {
      normalized: null,
      formatted: "",
      format: requestedFormat ?? "mercosur_car",
      valid: false,
      error: "Ingresá la patente del vehículo o seleccioná 'Sin patente'.",
    };
  }

  const detected = detectArgentinePlateFormat(normalized);
  if (detected && (!requestedFormat || requestedFormat === detected)) {
    return {
      normalized,
      formatted: formatPlateForDisplay(normalized, detected),
      format: detected,
      valid: true,
    };
  }

  if (requestedFormat === "other_foreign") {
    if (!FOREIGN_RE.test(normalized)) {
      return {
        normalized: null,
        formatted: normalized,
        format: "other_foreign",
        valid: false,
        error:
          "La patente extranjera o especial debe tener entre 4 y 12 caracteres alfanuméricos.",
      };
    }
    return {
      normalized,
      formatted: normalized,
      format: "other_foreign",
      valid: true,
    };
  }

  return {
    normalized: null,
    formatted: normalized,
    format: requestedFormat ?? "mercosur_car",
    valid: false,
    error:
      "Formato inválido para Argentina (ej: AB 123 CD, A 123 BCD o ABC 123). Si es extranjera, elegí 'Extranjera / especial'.",
  };
}
