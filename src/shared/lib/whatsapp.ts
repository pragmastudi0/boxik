import { buildWhatsappLink } from "@/shared/lib/phone";

export interface WhatsAppTemplateVariables {
  customer_name?: string;
  vehicle_plate?: string;
  vehicle_model?: string;
  appointment_date?: string;
  appointment_time?: string;
  workspace_name?: string;
}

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
