import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env, isSupabaseConfigured } from "@/shared/lib/env";
import type { Database } from "@/shared/types/database";

let clientInstance: SupabaseClient<Database> | null = null;

/**
 * Cliente único de Supabase para la SPA.
 * Utiliza exclusivamente la clave pública anon/publishable.
 * Nunca se expone service_role en frontend.
 */
export function getSupabaseClient(): SupabaseClient<Database> | null {
  if (!isSupabaseConfigured()) {
    return null;
  }

  if (!clientInstance) {
    clientInstance = createClient<Database>(
      env.VITE_SUPABASE_URL,
      env.VITE_SUPABASE_ANON_KEY,
      {
        auth: {
          flowType: "pkce",
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: true,
        },
      },
    );
  }

  return clientInstance;
}
