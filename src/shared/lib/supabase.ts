import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env, isSupabaseConfigured } from "@/shared/lib/env";
import { takeInvitationTokens } from "@/shared/lib/invitation-session";
import type { Database } from "@/shared/types/database";

let clientInstance: SupabaseClient<Database, "boxik"> | null = null;

/**
 * Cliente único de Supabase para la SPA.
 * Utiliza exclusivamente la clave pública anon/publishable.
 * Nunca se expone service_role en frontend.
 */
export function getSupabaseClient(): SupabaseClient<Database, "boxik"> | null {
  if (!isSupabaseConfigured()) {
    return null;
  }

  if (!clientInstance) {
    // Antes de crear el cliente: si ve el hash, lo rechaza por no ser PKCE
    const invitationTokens = takeInvitationTokens();
    clientInstance = createClient<Database, "boxik">(
      env.VITE_SUPABASE_URL,
      env.VITE_SUPABASE_ANON_KEY,
      {
        db: { schema: "boxik" },
        auth: {
          flowType: "pkce",
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: true,
        },
      },
    );
    if (invitationTokens) {
      void clientInstance.auth.setSession(invitationTokens);
    }
  }

  return clientInstance;
}
