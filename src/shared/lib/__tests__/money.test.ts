import { describe, expect, it } from "vitest";
import {
  formatMoneyFromMinor,
  minorToPesos,
  parseUserMoneyInput,
  pesosToMinor,
} from "@/shared/lib/money";

describe("money helpers", () => {
  it("convierte pesos a centavos enteros sin errores de punto flotante", () => {
    expect(pesosToMinor(19.99)).toBe(1999);
    expect(pesosToMinor(0.1 + 0.2)).toBe(30);
    expect(minorToPesos(48250000)).toBe(482500);
  });

  it("formatea importes es-AR con prefijo $", () => {
    expect(formatMoneyFromMinor(48250000)).toBe("$ 482.500");
    expect(formatMoneyFromMinor(-1850000)).toBe("- $ 18.500");
    expect(formatMoneyFromMinor(125050)).toBe("$ 1.250,50");
    expect(formatMoneyFromMinor(48250000, { showDecimals: true })).toBe(
      "$ 482.500,00",
    );
  });

  it("parsea entradas de usuario en formato AR o punto decimal", () => {
    expect(parseUserMoneyInput("18.500,50")).toBe(1850050);
    expect(parseUserMoneyInput("$ 22000")).toBe(2200000);
    expect(parseUserMoneyInput("12.500")).toBe(1250000);
    expect(parseUserMoneyInput("1.250.000")).toBe(125000000);
    expect(parseUserMoneyInput("12500.50")).toBe(1250050);
    expect(parseUserMoneyInput("abc")).toBeNull();
  });
});
