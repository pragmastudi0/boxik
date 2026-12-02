import { describe, expect, it } from "vitest";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";

describe("database error mapping", () => {
  it("traduce códigos de PostgreSQL a mensajes del rubro sin exponer detalles internos", () => {
    expect(mapDatabaseErrorMessage({ code: "23P01" })).toContain(
      "box ya tiene un turno",
    );
    expect(mapDatabaseErrorMessage({ code: "42501" })).toContain(
      "No tenés permiso",
    );
    expect(mapDatabaseErrorMessage({ code: "23505" })).toContain(
      "Ya existe un registro",
    );
    expect(
      mapDatabaseErrorMessage({ code: "P0001", hint: "Saldo insuficiente" }),
    ).toBe("Saldo insuficiente");
  });
});
