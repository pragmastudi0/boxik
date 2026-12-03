import { buildWhatsappLink } from "@/shared/lib/phone";

export interface WhatsAppTemplateVariables {
  customer_name?: string;
  vehicle_plate?: string;
  vehicle_model?: string;
  service_name?: string;
  appointment_date?: string;
  appointment_time?: string;
  workspace_name?: string;
}

export const TEMPLATE_VARIABLES = [
  "customer_name",
  "vehicle_model",
  "vehicle_plate",
  "service_name",
  "appointment_date",
  "appointment_time",
  "workspace_name",
] as const;

const PLACEHOLDER_RE = /\{([a-z0-9_]+)\}/g;

export function interpolateMessageTemplate(
  templateBody: string,
  variables: WhatsAppTemplateVariables,
): string {
  return templateBody.replace(PLACEHOLDER_RE, (fullMatch, key: string) => {
    const val = variables[key as keyof WhatsAppTemplateVariables];
    return typeof val === "string" && val.trim().length > 0
      ? val.trim()
      : fullMatch;
  });
}

/** Variables sin reemplazar: no deben llegar al cliente (ej. "{appointment_date}"). */
export function findUnresolvedPlaceholders(message: string): string[] {
  return [...new Set(message.match(PLACEHOLDER_RE) ?? [])];
}

export function buildSafeWhatsAppTemplateUrl(
  phoneE164: string,
  templateBody: string,
  variables: WhatsAppTemplateVariables,
): { valid: boolean; message: string; url: string | null; error?: string } {
  const message = interpolateMessageTemplate(templateBody, variables);
  const res = buildWhatsappLink(phoneE164, message);
  return {
    valid: res.valid,
    message,
    url: res.url,
    error: res.error,
  };
}
