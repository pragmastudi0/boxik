import { createHmac } from "node:crypto";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/shared/types/database";

export const LOCAL_PASSWORD = "BoxikLocal#2026";
export const WS_A_ID = "30000000-0000-4000-8000-000000000001";
export const WS_B_ID = "30000000-0000-4000-8000-000000000002";
export const WS_C_SUSPENDED_ID = "30000000-0000-4000-8000-000000000003";

export const ROLE_OWNER_ID = "10000000-0000-4000-8000-000000000001";
export const ROLE_ADMIN_ID = "10000000-0000-4000-8000-000000000002";
export const ROLE_RECEP_ID = "10000000-0000-4000-8000-000000000003";
export const ROLE_OPER_ID = "10000000-0000-4000-8000-000000000004";
export const ROLE_FINANCE_ID = "10000000-0000-4000-8000-000000000005";

interface LocalSupabaseEnv {
  apiUrl: string;
  anonKey: string;
  serviceRoleKey: string;
  secretKey: string;
  mailpitUrl: string;
  jwtSecret: string;
}

let cachedEnv: LocalSupabaseEnv | null = null;

export function getLocalSupabaseEnv(): LocalSupabaseEnv {
  if (cachedEnv) return cachedEnv;

  let envLocalUrl = process.env.VITE_SUPABASE_URL;
  let envLocalAnon = process.env.VITE_SUPABASE_ANON_KEY;

  const envPath = path.resolve(process.cwd(), ".env.local");
  if (fs.existsSync(envPath)) {
    const raw = fs.readFileSync(envPath, "utf8");
    for (const line of raw.split("\n")) {
      const idx = line.indexOf("=");
      if (idx === -1) continue;
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim();
      if (k === "VITE_SUPABASE_URL" && !envLocalUrl) envLocalUrl = v;
      if (k === "VITE_SUPABASE_ANON_KEY" && !envLocalAnon) envLocalAnon = v;
    }
  }

  const statusJson = execSync("supabase status --output json", {
    encoding: "utf8",
  });
  const parsed = JSON.parse(statusJson) as {
    API_URL: string;
    PUBLISHABLE_KEY: string;
    ANON_KEY: string;
    SERVICE_ROLE_KEY: string;
    SECRET_KEY?: string;
    MAILPIT_URL?: string;
    JWT_SECRET?: string;
  };

  cachedEnv = {
    apiUrl: envLocalUrl || parsed.API_URL,
    anonKey: envLocalAnon || parsed.PUBLISHABLE_KEY || parsed.ANON_KEY,
    serviceRoleKey:
      process.env.SUPABASE_SERVICE_ROLE_KEY || parsed.SERVICE_ROLE_KEY,
    secretKey: parsed.SECRET_KEY || "",
    mailpitUrl: parsed.MAILPIT_URL || "http://127.0.0.1:54424",
    jwtSecret: parsed.JWT_SECRET || "",
  };
  return cachedEnv;
}

export function createAnonClient(): SupabaseClient<Database, "boxik"> {
  const { apiUrl, anonKey } = getLocalSupabaseEnv();
  return createClient<Database, "boxik">(apiUrl, anonKey, {
    db: { schema: "boxik" },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/**
 * SOLO para configuración/limpieza en entorno local de test o inspecciones fuera de la lógica probada.
 * Ninguna aserción de seguridad se considera válida usando este cliente.
 */
export function createTestFixtureAdminClient(): SupabaseClient<
  Database,
  "boxik"
> {
  const { apiUrl, serviceRoleKey } = getLocalSupabaseEnv();
  return createClient<Database, "boxik">(apiUrl, serviceRoleKey, {
    db: { schema: "boxik" },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function signInAs(
  email: string,
  password = LOCAL_PASSWORD,
): Promise<{
  client: SupabaseClient<Database, "boxik">;
  userId: string;
  accessToken: string;
}> {
  const client = createAnonClient();
  const { data, error } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (error) {
    throw new Error(`Failed signInAs(${email}): ${error.message}`);
  }
  return {
    client,
    userId: data.user.id,
    accessToken: data.session.access_token,
  };
}

function decodeBase32(secret: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const cleaned = secret.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const ch of cleaned) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** Generador RFC 6238 TOTP SHA-1 (6 dígitos) en Node puro para probar MFA real aal2. */
export function generateTotpCode(
  base32Secret: string,
  timestampMs = Date.now(),
): string {
  const key = decodeBase32(base32Secret);
  const counter = Math.floor(timestampMs / 1000 / 30);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));

  const hmac = createHmac("sha1", key).update(counterBuf).digest();
  const lastByte = hmac[hmac.length - 1] ?? 0;
  const offset = lastByte & 0x0f;
  const b0 = hmac[offset] ?? 0;
  const b1 = hmac[offset + 1] ?? 0;
  const b2 = hmac[offset + 2] ?? 0;
  const b3 = hmac[offset + 3] ?? 0;

  const code =
    (((b0 & 0x7f) << 24) |
      ((b1 & 0xff) << 16) |
      ((b2 & 0xff) << 8) |
      (b3 & 0xff)) %
    1_000_000;

  return code.toString().padStart(6, "0");
}

export interface MailpitMessage {
  ID: string;
  Subject: string;
  To: Array<{ Address: string }>;
  Snippet: string;
}

export async function clearMailpit(): Promise<void> {
  const { mailpitUrl } = getLocalSupabaseEnv();
  await fetch(`${mailpitUrl}/api/v1/messages`, { method: "DELETE" });
}

export async function listMailpitMessages(): Promise<MailpitMessage[]> {
  const { mailpitUrl } = getLocalSupabaseEnv();
  const res = await fetch(`${mailpitUrl}/api/v1/messages`);
  if (!res.ok) {
    throw new Error(`Mailpit error ${String(res.status)}`);
  }
  const body = (await res.json()) as { messages?: MailpitMessage[] };
  return body.messages ?? [];
}

export async function waitForMailpitMessage(
  toEmail: string,
  timeoutMs = 8000,
): Promise<MailpitMessage> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const msgs = await listMailpitMessages();
    const match = msgs.find((m) =>
      m.To.some((r) => r.Address.toLowerCase() === toEmail.toLowerCase()),
    );
    if (match) return match;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timeout esperando correo en Mailpit para ${toEmail}`);
}
