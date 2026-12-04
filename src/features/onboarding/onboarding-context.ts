import { createContext, useContext } from "react";
import type {
  RoleProfile,
  SaveProgressInput,
  TourContext,
  TourProgressRow,
} from "./types";

export interface OnboardingState {
  workspaceId: string;
  basePath: string;
  roleProfile: RoleProfile;
  tourContext: TourContext;
  rows: TourProgressRow[];
  loaded: boolean;
  save: (input: SaveProgressInput) => void;
}

export const OnboardingStateContext = createContext<OnboardingState | null>(
  null,
);

export function useOnboarding(): OnboardingState {
  const ctx = useContext(OnboardingStateContext);
  if (!ctx) {
    throw new Error("useOnboarding debe usarse dentro de WorkspaceOnboarding.");
  }
  return ctx;
}
