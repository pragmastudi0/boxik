import { createContext, useContext } from "react";

export interface TourController {
  /** Inicia un recorrido; con `resume` retoma desde el último paso guardado. */
  start: (tourId: string, options?: { resume?: boolean }) => void;
  /** Recorrido en curso, si hay uno. */
  activeTourId: string | null;
}

export const TourControllerContext = createContext<TourController | null>(null);

export function useTourController(): TourController {
  const ctx = useContext(TourControllerContext);
  if (!ctx) {
    throw new Error("useTourController debe usarse dentro de TourProvider.");
  }
  return ctx;
}
