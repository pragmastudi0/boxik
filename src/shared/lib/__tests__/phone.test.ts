import { describe, expect, it } from "vitest";
import { buildWhatsappLink, normalizePhoneToE164 } from "@/shared/lib/phone";

describe("phone E.164 and wa.me builder", () => {
  it("normaliza números argentinos locales a E.164", () => {
    const res = normalizePhoneToE164("11 4412-8831", "AR");
    expect(res.valid).toBe(true);
    expect(res.e164).toBe("+541144128831");
  });

  it("rechaza números inválidos", () => {
    const res = normalizePhoneToE164("123", "AR");
    expect(res.valid).toBe(false);
    expect(res.e164).toBeNull();
  });

  it("genera enlace wa.me con mensaje codificado", () => {
    const link = buildWhatsappLink(
      "+5491144128831",
      "Hola Diego, tu Corolla está listo.",
    );
    expect(link.valid).toBe(true);
    expect(link.url).toBe(
      "https://wa.me/5491144128831?text=Hola%20Diego%2C%20tu%20Corolla%20est%C3%A1%20listo.",
    );
  });
});
