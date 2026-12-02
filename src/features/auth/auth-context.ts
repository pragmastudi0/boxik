import { createContext } from "react";
import type { Session, User } from "@supabase/supabase-js";
import type { Database } from "@/shared/types/database";

export type UserProfileRow =
  Database["public"]["Tables"]["user_profiles"]["Row"];

export interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: UserProfileRow | null;
  loading: boolean;
  configured: boolean;
  lastEvent: string | null;
  refreshProfile: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: (scope?: "local" | "global") => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
