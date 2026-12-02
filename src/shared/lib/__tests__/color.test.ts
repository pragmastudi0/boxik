import { describe, expect, it } from "vitest";
import { validateWorkspaceBrandColor } from "@/shared/lib/color";

describe("workspace brand color guardrails", () => {
  it("acepta Acero Boxik y Verde Parque", () => {
    expect(validateWorkspaceBrandColor("#3A5263").valid).toBe(true);
    expect(validateWorkspaceBrandColor("#2F7D6D").valid).toBe(true);
  });

  it("rechaza tonos cercanos al Naranja Señal de Boxik", () => {
    const orange = validateWorkspaceBrandColor("#FF5A1F");
    expect(orange.valid).toBe(false);
    expect(orange.reason).toContain("Naranja Señal");
  });

  it("rechaza colores sin contraste mínimo contra Tiza", () => {
    const pale = validateWorkspaceBrandColor("#E5E7EB");
    expect(pale.valid).toBe(false);
    expect(pale.reason).toContain("Contraste insuficiente");
  });
});
