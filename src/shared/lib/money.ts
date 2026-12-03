/**
 * Representación monetaria en unidades menores (centavos) para evitar errores
 * de punto flotante (ADR-0004).
 */
export function pesosToMinor(pesos: number): number {
  if (!Number.isFinite(pesos)) {
    throw new Error("El importe debe ser un número válido.");
  }
  return Math.round(pesos * 100);
}

export function minorToPesos(minor: number): number {
  return minor / 100;
}

export function formatMoneyFromMinor(
  minor: number,
  options: { showDecimals?: boolean } = {},
): string {
  const { showDecimals = false } = options;
  const pesos = minor / 100;
  const absPesos = Math.abs(pesos);
  const formatted = absPesos.toLocaleString("es-AR", {
    minimumFractionDigits: showDecimals ? 2 : absPesos % 1 !== 0 ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return minor < 0 ? `- $ ${formatted}` : `$ ${formatted}`;
}

export function parseUserMoneyInput(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, "").replace(/^\$/, "");
  if (!cleaned) return null;

  // Soporta formato AR ("12.500,50", "12.500") o decimal punto ("12500.50")
  const hasComma = cleaned.includes(",");
  const hasThousandsDots = /^-?\d{1,3}(\.\d{3})+$/.test(cleaned);
  const normalized =
    hasComma || hasThousandsDots
      ? cleaned.replace(/\./g, "").replace(",", ".")
      : cleaned;

  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
    return null;
  }
  const value = Number(normalized);
  return Number.isFinite(value) ? pesosToMinor(value) : null;
}
