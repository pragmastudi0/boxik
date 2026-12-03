import { describe, expect, it } from "vitest";
import { toIlikeTerm } from "@/shared/lib/search";

describe("toIlikeTerm", () => {
  it("arma un patrón contiene", () => {
    expect(toIlikeTerm("  Juan  Pérez ")).toBe('"%Juan Pérez%"');
  });

  it("neutraliza caracteres de control del filtro", () => {
    expect(toIlikeTerm('a,id.eq.1)"%')).toBe('"%a id.eq.1%"');
    expect(toIlikeTerm(" ,% ")).toBeNull();
  });
});
