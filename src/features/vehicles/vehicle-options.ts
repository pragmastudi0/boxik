import type { PlateFormat } from "@/shared/lib/plate";

export const PLATE_FORMAT_OPTIONS: Array<{
  value: PlateFormat;
  label: string;
}> = [
  { value: "mercosur_car", label: "Mercosur auto (AB 123 CD)" },
  { value: "mercosur_moto", label: "Mercosur moto (A 123 BCD)" },
  { value: "old_1995", label: "Patente 1995 (ABC 123)" },
  { value: "other_foreign", label: "Extranjera / especial" },
  { value: "unplated", label: "Sin patente" },
];

export const VEHICLE_TYPES = [
  { value: "car", label: "Auto" },
  { value: "suv", label: "SUV" },
  { value: "pickup", label: "Pickup" },
  { value: "van", label: "Utilitario / Van" },
  { value: "motorcycle", label: "Moto" },
  { value: "truck", label: "Camión" },
  { value: "other", label: "Otro" },
] as const;

export type VehicleType = (typeof VEHICLE_TYPES)[number]["value"];

export const VEHICLE_TYPE_VALUES = VEHICLE_TYPES.map((t) => t.value) as [
  VehicleType,
  ...VehicleType[],
];
