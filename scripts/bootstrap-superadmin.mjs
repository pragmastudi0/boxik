/**
 * Inicializa o reactiva un usuario SUPERADMIN en local sin hardcodear contraseñas.
 * Uso:
 *   SUPABASE_URL=http://127.0.0.1:54421 \
 *   SUPABASE_SERVICE_ROLE_KEY=... \
 *   SUPERADMIN_EMAIL=admin@pragma.local \
 *   SUPERADMIN_PASSWORD=... \
 *   npm run bootstrap:superadmin
 */
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.SUPERADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.SUPERADMIN_PASSWORD;
const fullName = process.env.SUPERADMIN_NAME?.trim() || "PRAGMA Superadmin";

if (!supabaseUrl || !serviceRoleKey) {
  console.error(
    "Faltan SUPABASE_URL y/o SUPABASE_SERVICE_ROLE_KEY en variables de entorno.",
  );
  process.exit(1);
}

if (!email || !password || password.length < 10) {
  console.error(
    "Definí SUPERADMIN_EMAIL y SUPERADMIN_PASSWORD (mínimo 10 caracteres).",
  );
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  db: { schema: "boxik" },
  auth: { autoRefreshToken: false, persistSession: false },
});

const { data: listData, error: listErr } = await admin.auth.admin.listUsers({
  page: 1,
  perPage: 1000,
});

if (listErr) {
  console.error("Error listando usuarios:", listErr.message);
  process.exit(1);
}

let user = listData.users.find((u) => u.email?.toLowerCase() === email);

if (!user) {
  const { data: created, error: createErr } = await admin.auth.admin.createUser(
    {
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    },
  );
  if (createErr || !created.user) {
    console.error("Error creando usuario Auth:", createErr?.message);
    process.exit(1);
  }
  user = created.user;
  console.log(`Usuario Auth creado: ${user.email} (${user.id})`);
} else {
  const { error: updateErr } = await admin.auth.admin.updateUserById(user.id, {
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (updateErr) {
    console.error("Error actualizando usuario Auth:", updateErr.message);
    process.exit(1);
  }
  console.log(`Usuario Auth actualizado: ${user.email} (${user.id})`);
}

const { error: adminErr } = await admin.from("platform_admins").upsert(
  {
    user_id: user.id,
    granted_by: user.id,
    revoked_at: null,
    note: "Bootstrap CLI local",
  },
  { onConflict: "user_id" },
);

if (adminErr) {
  console.error("Error registrando platform_admins:", adminErr.message);
  process.exit(1);
}

console.log(`SUPERADMIN habilitado correctamente para ${email}.`);
console.log(
  "Al iniciar sesión en /platform.html deberá enrolar o verificar MFA TOTP (aal2).",
);
