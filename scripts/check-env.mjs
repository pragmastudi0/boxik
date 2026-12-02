import fs from "node:fs";
import path from "node:path";

const FORBIDDEN_KEY_NAMES = ["SERVICE_ROLE", "SECRET", "PRIVATE_KEY"];
const ENV_FILES = [".env", ".env.local", ".env.production", ".env.development"];

function decodeJwtPayload(token) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = Buffer.from(normalized, "base64").toString("utf8");
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function inspectKeyValue(key, value, source) {
  if (!key.startsWith("VITE_")) return [];
  const errors = [];

  for (const forbidden of FORBIDDEN_KEY_NAMES) {
    if (key.toUpperCase().includes(forbidden)) {
      errors.push(`${source}: variable pública prohibida "${key}"`);
    }
  }

  if (typeof value === "string") {
    if (value.startsWith("sb_secret_")) {
      errors.push(`${source}: "${key}" contiene una clave sb_secret_`);
    }
    const jwt = decodeJwtPayload(value);
    if (jwt && jwt.role === "service_role") {
      errors.push(`${source}: "${key}" contiene un JWT con role=service_role`);
    }
  }

  return errors;
}

const rootDir = process.cwd();
const errors = [];

for (const [key, value] of Object.entries(process.env)) {
  errors.push(...inspectKeyValue(key, value ?? "", "process.env"));
}

for (const filename of ENV_FILES) {
  const fullPath = path.join(rootDir, filename);
  if (!fs.existsSync(fullPath)) continue;
  const content = fs.readFileSync(fullPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const value = line.slice(eqIndex + 1).trim().replace(/^['"]|['"]$/g, "");
    errors.push(...inspectKeyValue(key, value, filename));
  }
}

if (errors.length > 0) {
  console.error("ERROR DE SEGURIDAD EN VARIABLES DE ENTORNO:");
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log("check-env: sin secretos expuestos en variables VITE_*");
