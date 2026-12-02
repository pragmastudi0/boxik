import { z } from "zod";

const envSchema = z.object({
  VITE_SUPABASE_URL: z
    .url("VITE_SUPABASE_URL debe ser una URL válida.")
    .default("http://127.0.0.1:54421"),
  VITE_SUPABASE_ANON_KEY: z.string().default(""),
  VITE_APP_NAME: z.string().min(1).default("Boxik"),
  VITE_APP_ENV: z
    .enum(["local", "staging", "production", "test"])
    .default("local"),
  VITE_DEFAULT_COUNTRY_CODE: z.string().length(2).default("AR"),
  VITE_DEFAULT_TIMEZONE: z
    .string()
    .min(1)
    .default("America/Argentina/Buenos_Aires"),
});

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(raw: Record<string, unknown>): AppEnv {
  const parsed = envSchema.safeParse({
    VITE_SUPABASE_URL: raw.VITE_SUPABASE_URL || undefined,
    VITE_SUPABASE_ANON_KEY: raw.VITE_SUPABASE_ANON_KEY ?? "",
    VITE_APP_NAME: raw.VITE_APP_NAME || undefined,
    VITE_APP_ENV:
      raw.VITE_APP_ENV || (raw.MODE === "test" ? "test" : undefined),
    VITE_DEFAULT_COUNTRY_CODE: raw.VITE_DEFAULT_COUNTRY_CODE || undefined,
    VITE_DEFAULT_TIMEZONE: raw.VITE_DEFAULT_TIMEZONE || undefined,
  });

  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Configuración de entorno inválida: ${detail}`);
  }

  return parsed.data;
}

export const env: AppEnv = parseEnv(import.meta.env);

export function isSupabaseConfigured(): boolean {
  return (
    env.VITE_SUPABASE_URL.length > 0 && env.VITE_SUPABASE_ANON_KEY.length > 0
  );
}
