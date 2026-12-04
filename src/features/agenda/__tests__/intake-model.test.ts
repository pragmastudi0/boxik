import { describe, expect, it } from "vitest";
import {
  classifyTerm,
  draftsFromTerm,
  EMPTY_VEHICLE,
  findExactPlate,
  parseIntakeResults,
  submitLabel,
  validateNewCustomer,
  validateNewVehicle,
} from "../intake-model";

const vehicle = (over: Record<string, unknown> = {}) => ({
  id: "v1",
  plate_normalized: "AB123CD",
  plate_format: "mercosur_car",
  vehicle_type: "car",
  brand: "Fiat",
  model: "Cronos",
  color: null,
  plate_exact: false,
  ...over,
});

describe("búsqueda", () => {
  it("reconoce patente, teléfono o nombre", () => {
    expect(classifyTerm("ab 123 cd")).toBe("plate");
    expect(classifyTerm("ABC-123")).toBe("plate");
    expect(classifyTerm("11 5544-3322")).toBe("phone");
    expect(classifyTerm("+54 9 11 5544 3322")).toBe("phone");
    expect(classifyTerm("Ana Pérez")).toBe("name");
    expect(classifyTerm("Ana")).toBe("name");
  });

  it("precarga el alta con lo buscado", () => {
    expect(draftsFromTerm("AB 123 CD").vehicle.plate).toBe("AB 123 CD");
    expect(draftsFromTerm("11 5544 3322").customer.phone).toBe("11 5544 3322");
    expect(draftsFromTerm(" Ana Pérez ").customer.fullName).toBe("Ana Pérez");
    expect(draftsFromTerm("Ana Pérez").vehicle.plate).toBe("");
  });

  it("lee la respuesta sin confiar en su forma", () => {
    const parsed = parseIntakeResults([
      {
        customer_id: "c1",
        full_name: "Ana",
        phone_e164: null,
        match: "name",
        vehicles: [vehicle(), { id: "roto" }, vehicle({ plate_format: "x" })],
      },
      { customer_id: "c2", full_name: "Sin match" },
      "basura",
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.vehicles).toHaveLength(1);
    expect(parseIntakeResults(null)).toEqual([]);
  });

  it("solo autocompleta con una única patente exacta", () => {
    const one = parseIntakeResults([
      {
        customer_id: "c1",
        full_name: "Ana",
        phone_e164: null,
        match: "plate_exact",
        vehicles: [vehicle({ plate_exact: true }), vehicle({ id: "v2" })],
      },
    ]);
    expect(findExactPlate(one)?.vehicle.id).toBe("v1");

    const prefix = parseIntakeResults([
      {
        customer_id: "c1",
        full_name: "Ana",
        phone_e164: null,
        match: "plate",
        vehicles: [vehicle()],
      },
    ]);
    expect(findExactPlate(prefix)).toBeNull();
  });
});

describe("altas", () => {
  it("cliente: nombre obligatorio y teléfono opcional normalizado", () => {
    expect(validateNewCustomer({ fullName: "A", phone: "" }).ok).toBe(false);
    const noPhone = validateNewCustomer({ fullName: " Ana Pérez ", phone: "" });
    expect(noPhone).toEqual({
      ok: true,
      value: { full_name: "Ana Pérez", phone_raw: null, phone_e164: null },
    });
    const withPhone = validateNewCustomer({
      fullName: "Ana Pérez",
      phone: "11 5544 3322",
    });
    expect(withPhone.ok && withPhone.value.phone_e164).toBe("+541155443322");
    const bad = validateNewCustomer({ fullName: "Ana Pérez", phone: "123" });
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.errors.phone).toBeTruthy();
  });

  it("vehículo: reconoce la patente argentina, acepta extranjera y sin patente", () => {
    const base = { ...EMPTY_VEHICLE, brand: "Fiat", model: "Uno" };
    const ar = validateNewVehicle({ ...base, plate: "abc 123" });
    expect(ar.ok && ar.value.plate_format).toBe("old_1995");
    expect(ar.ok && ar.value.plate_normalized).toBe("ABC123");

    const foreign = validateNewVehicle({
      ...base,
      plateMode: "other_foreign",
      plate: "BRA2E19",
    });
    expect(foreign.ok && foreign.value.plate_format).toBe("other_foreign");

    const unplated = validateNewVehicle({
      ...base,
      plateMode: "unplated",
      plate: "lo que sea",
    });
    expect(unplated.ok && unplated.value).toMatchObject({
      plate_format: "unplated",
      plate_raw: null,
      plate_normalized: null,
    });

    const invalid = validateNewVehicle({ ...base, plate: "12" });
    expect(invalid.ok).toBe(false);
    const noBrand = validateNewVehicle({
      ...base,
      brand: " ",
      plate: "AB123CD",
    });
    expect(!noBrand.ok && noBrand.errors.brand).toBe("Ingresá la marca.");
  });
});

describe("botón principal", () => {
  it("se adapta a lo que se registra", () => {
    const l = (isWalkIn: boolean, newCustomer: boolean, newVehicle: boolean) =>
      submitLabel({ isWalkIn, newCustomer, newVehicle });
    expect(l(false, false, false)).toBe("Confirmar turno");
    expect(l(false, false, true)).toBe("Registrar vehículo y turno");
    expect(l(false, true, true)).toBe("Registrar cliente, vehículo y turno");
    expect(l(true, false, false)).toBe("Confirmar recepción");
    expect(l(true, true, true)).toBe("Registrar cliente, vehículo y recepción");
  });
});
