import { describe, expect, it } from "vitest";
import {
  buildSafeWhatsAppTemplateUrl,
  findUnresolvedPlaceholders,
  interpolateMessageTemplate,
} from "@/shared/lib/whatsapp";

describe("whatsapp template helpers", () => {
  it("interpolates placeholders with plain text safely", () => {
    const msg = interpolateMessageTemplate(
      "Hola {customer_name}, tu {vehicle_model} ({vehicle_plate}) está listo en {workspace_name}.",
      {
        customer_name: "Juan",
        vehicle_model: "Toyota Corolla",
        vehicle_plate: "AE 456 BC",
        workspace_name: "Lavadero Del Parque",
      },
    );
    expect(msg).toBe(
      "Hola Juan, tu Toyota Corolla (AE 456 BC) está listo en Lavadero Del Parque.",
    );
  });

  it("preserves unknown placeholders without throwing", () => {
    const msg = interpolateMessageTemplate("Hola {customer_name} {extra}", {
      customer_name: "Ana",
    });
    expect(msg).toBe("Hola Ana {extra}");
  });

  it("detecta variables sin completar para no enviarlas al cliente", () => {
    const msg = interpolateMessageTemplate(
      "Hola {customer_name}, {service_name} el {appointment_date}",
      { customer_name: "Ana", service_name: "Lavado completo" },
    );
    expect(msg).toBe("Hola Ana, Lavado completo el {appointment_date}");
    expect(findUnresolvedPlaceholders(msg)).toEqual(["{appointment_date}"]);
    expect(findUnresolvedPlaceholders("Hola Ana")).toEqual([]);
  });

  it("builds valid wa.me URL for valid E.164 phone", () => {
    const res = buildSafeWhatsAppTemplateUrl(
      "+5491144556677",
      "Hola {customer_name}, te esperamos.",
      { customer_name: "María" },
    );
    expect(res.valid).toBe(true);
    expect(res.url).toMatch(/^https:\/\/wa\.me\/5491144556677\?text=/);
    expect(res.url).not.toContain("javascript:");
  });

  it("rejects invalid phone numbers", () => {
    const res = buildSafeWhatsAppTemplateUrl("123", "Hola {customer_name}", {
      customer_name: "Carlos",
    });
    expect(res.valid).toBe(false);
    expect(res.url).toBeNull();
  });
});
