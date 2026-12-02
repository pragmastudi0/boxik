import { describe, expect, it } from "vitest";
import { validateAndNormalizePlate } from "@/shared/lib/plate";

describe("plate normalization and validation", () => {
  it("normaliza y formatea patente Mercosur auto", () => {
    const res = validateAndNormalizePlate(" ab-123 cd ");
    expect(res.valid).toBe(true);
    expect(res.format).toBe("mercosur_car");
    expect(res.normalized).toBe("AB123CD");
    expect(res.formatted).toBe("AB 123 CD");
  });

  it("acepta Mercosur moto y formato 1995", () => {
    const moto = validateAndNormalizePlate("a123bcd");
    expect(moto.valid).toBe(true);
    expect(moto.format).toBe("mercosur_moto");
    expect(moto.formatted).toBe("A 123 BCD");

    const old = validateAndNormalizePlate("abc 123");
    expect(old.valid).toBe(true);
    expect(old.format).toBe("old_1995");
    expect(old.formatted).toBe("ABC 123");
  });

  it("soporta extranjeras y sin patente explícitamente", () => {
    const foreign = validateAndNormalizePlate("UY-99881", "other_foreign");
    expect(foreign.valid).toBe(true);
    expect(foreign.normalized).toBe("UY99881");

    const unplated = validateAndNormalizePlate("", "unplated");
    expect(unplated.valid).toBe(true);
    expect(unplated.normalized).toBeNull();
    expect(unplated.formatted).toBe("SIN PATENTE");
  });

  it("rechaza formatos argentinos inválidos", () => {
    const invalid = validateAndNormalizePlate("12345");
    expect(invalid.valid).toBe(false);
    expect(invalid.error).toBeTruthy();
  });
});
