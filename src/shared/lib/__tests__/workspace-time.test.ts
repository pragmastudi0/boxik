import { describe, expect, it } from "vitest";
import {
  formatInZone,
  periodRange,
  shiftPeriod,
  todayInZone,
  zonedToIso,
} from "@/shared/lib/workspace-time";

const BA = "America/Argentina/Buenos_Aires";

describe("workspace-time", () => {
  it("convierte la hora del formulario desde la zona del workspace", () => {
    expect(zonedToIso("2026-12-03", "10:00", BA)).toBe(
      "2026-12-03T13:00:00.000Z",
    );
    expect(zonedToIso("2026-12-03", "10:00", "Europe/Madrid")).toBe(
      "2026-12-03T09:00:00.000Z",
    );
  });

  it("calcula el día actual en la zona del workspace", () => {
    // 01:30 UTC del 4 sigue siendo el 3 en Buenos Aires
    expect(todayInZone(BA, new Date("2026-12-04T01:30:00Z"))).toBe(
      "2026-12-03",
    );
  });

  it("formatea en la zona del workspace", () => {
    expect(formatInZone("2026-12-03T13:00:00Z", "dd/MM HH:mm", BA)).toBe(
      "03/12 10:00",
    );
  });

  it("arma rangos de día, semana desde lunes y mes", () => {
    expect(periodRange("2026-12-03", "day", BA)).toEqual({
      startIso: "2026-12-03T03:00:00.000Z",
      endIso: "2026-12-04T03:00:00.000Z",
    });
    expect(periodRange("2026-12-06", "week", BA)).toEqual({
      startIso: "2026-11-30T03:00:00.000Z",
      endIso: "2026-12-07T03:00:00.000Z",
    });
    expect(periodRange("2026-12-31", "month", BA)).toEqual({
      startIso: "2026-12-01T03:00:00.000Z",
      endIso: "2027-01-01T03:00:00.000Z",
    });
  });

  it("navega entre períodos", () => {
    expect(shiftPeriod("2026-12-31", "day", 1)).toBe("2027-01-01");
    expect(shiftPeriod("2026-12-03", "week", -1)).toBe("2026-11-26");
    expect(shiftPeriod("2027-01-31", "month", 1)).toBe("2027-02-28");
  });
});
