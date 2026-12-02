import {
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js";

export interface NormalizedPhoneResult {
  valid: boolean;
  e164: string | null;
  display: string;
  error?: string;
}

export function normalizePhoneToE164(
  raw: string,
  defaultCountry: CountryCode = "AR",
): NormalizedPhoneResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      valid: false,
      e164: null,
      display: "",
      error: "Ingresá un número de teléfono.",
    };
  }

  const parsed = parsePhoneNumberFromString(trimmed, defaultCountry);
  if (!parsed || !parsed.isValid()) {
    return {
      valid: false,
      e164: null,
      display: trimmed,
      error:
        "El número de teléfono no es válido. Incluí el código de área (ej. 11 5544 3322).",
    };
  }

  return {
    valid: true,
    e164: parsed.number,
    display: parsed.formatInternational(),
  };
}

export function buildWhatsappLink(
  phoneE164: string,
  message: string,
): { valid: boolean; url: string | null; error?: string } {
  const parsed = parsePhoneNumberFromString(phoneE164);
  if (!parsed || !parsed.isValid()) {
    return {
      valid: false,
      url: null,
      error: "El teléfono del cliente no es válido para abrir WhatsApp.",
    };
  }

  const digits = parsed.number.replace(/\D/g, "");
  const cleanMessage = message.trim();
  const url = cleanMessage
    ? `https://wa.me/${digits}?text=${encodeURIComponent(cleanMessage)}`
    : `https://wa.me/${digits}`;

  return { valid: true, url };
}
