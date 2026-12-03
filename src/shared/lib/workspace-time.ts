import { TZDate } from "@date-fns/tz";
import {
  addDays,
  addMonths,
  format,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { es } from "date-fns/locale";

/**
 * Toda fecha visible y todo "día" se calculan en la zona horaria del workspace,
 * nunca en la del navegador (NFR-I18N-01, FR-DSH-03).
 */
export type PeriodMode = "day" | "week" | "month";

export const DEFAULT_TIME_ZONE = "America/Argentina/Buenos_Aires";

export function formatInZone(
  value: string | Date,
  pattern: string,
  timeZone: string,
): string {
  return format(new TZDate(new Date(value).getTime(), timeZone), pattern, {
    locale: es,
  });
}

export function todayInZone(timeZone: string, now: Date = new Date()): string {
  return formatInZone(now, "yyyy-MM-dd", timeZone);
}

function dateInZone(dateStr: string, timeZone: string, time = "00:00"): TZDate {
  const [year = 1970, month = 1, day = 1] = dateStr.split("-").map(Number);
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return new TZDate(year, month - 1, day, hours, minutes, 0, 0, timeZone);
}

/** Convierte la fecha y hora elegidas en un formulario a un instante UTC. */
export function zonedToIso(
  dateStr: string,
  timeStr: string,
  timeZone: string,
): string {
  return new Date(
    dateInZone(dateStr, timeZone, timeStr).getTime(),
  ).toISOString();
}

/** Rango semiabierto [start, end) del día, semana (desde lunes) o mes. */
export function periodRange(
  refDateStr: string,
  mode: PeriodMode,
  timeZone: string,
): { startIso: string; endIso: string } {
  const ref = dateInZone(refDateStr, timeZone, "12:00");
  const start =
    mode === "day"
      ? startOfDay(ref)
      : mode === "week"
        ? startOfWeek(ref, { weekStartsOn: 1 })
        : startOfMonth(ref);
  const end =
    mode === "day"
      ? addDays(start, 1)
      : mode === "week"
        ? addDays(start, 7)
        : addMonths(start, 1);
  return {
    startIso: new Date(start.getTime()).toISOString(),
    endIso: new Date(end.getTime()).toISOString(),
  };
}

/** Mueve una fecha "yyyy-MM-dd" un período hacia atrás o adelante. */
export function shiftPeriod(
  refDateStr: string,
  mode: PeriodMode,
  direction: 1 | -1,
): string {
  const [year = 1970, month = 1, day = 1] = refDateStr.split("-").map(Number);
  const ref = new Date(year, month - 1, day, 12);
  const next =
    mode === "day"
      ? addDays(ref, direction)
      : mode === "week"
        ? addDays(ref, 7 * direction)
        : addMonths(ref, direction);
  return format(next, "yyyy-MM-dd");
}
