import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type RequestBody =
  | {
      action: "workspace_invite";
      workspace_id: string;
      email: string;
      role_id: string;
      employee_id?: string | null;
      expires_in_days?: number;
      app_origin?: string;
    }
  | {
      action: "platform_invite_owner";
      workspace_id: string;
      email: string;
      expires_in_days?: number;
      app_origin?: string;
    }
  | {
      action: "platform_create_workspace";
      organization_display_name: string;
      workspace_name: string;
      workspace_slug: string;
      owner_email?: string | null;
      idempotency_key?: string | null;
      timezone?: string;
      country_code?: string;
      currency_code?: string;
      app_origin?: string;
    };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function deliverInviteEmail(params: {
  adminClient: ReturnType<typeof createClient>;
  supabaseUrl: string;
  email: string;
  token: string;
  workspaceName: string;
  roleName: string;
  appOrigin: string;
}): Promise<{
  existingUser: boolean;
  emailDispatched: boolean;
  invitePath: string;
}> {
  const {
    adminClient,
    supabaseUrl,
    email,
    token,
    workspaceName,
    roleName,
    appOrigin,
  } = params;

  const cleanOrigin = appOrigin.replace(/\/+$/, "");
  const invitePath = `/invitacion/${token}`;

  const { data: listData, error: listErr } =
    await adminClient.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });

  if (listErr) {
    throw new Error(`auth_list_failed: ${listErr.message}`);
  }

  const existing = listData.users.find(
    (u) => u.email?.toLowerCase() === email.toLowerCase(),
  );

  if (!existing) {
    const redirectTo = `${cleanOrigin}${invitePath}?mode=activate`;
    const { error: inviteErr } = await adminClient.auth.admin.inviteUserByEmail(
      email,
      {
        redirectTo,
        data: {
          invited_workspace: workspaceName,
          invited_role: roleName,
        },
      },
    );

    if (inviteErr) {
      throw new Error(`auth_invite_failed: ${inviteErr.message}`);
    }

    return {
      existingUser: false,
      emailDispatched: true,
      invitePath: `${invitePath}?mode=activate`,
    };
  }

  // Usuario existente: nunca crea cuenta duplicada ni toca membresías existentes.
  // Envía enlace mágico al correo (capturado en Mailpit en local) apuntando a /invitacion/:token.
  const redirectTo = `${cleanOrigin}${invitePath}`;
  const { error: otpErr } = await adminClient.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: false,
      emailRedirectTo: redirectTo,
    },
  });

  // Fallback informativo si el rate-limit de email OTP estuviera activo en pruebas seguidas:
  // la invitación sigue siendo válida y accesible con la sesión del usuario en /invitacion/:token.
  const emailDispatched = !otpErr;
  void supabaseUrl;

  return {
    existingUser: true,
    emailDispatched,
    invitePath,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return jsonResponse({ error: "missing_server_env" }, 500);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "missing_authorization" }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      db: { schema: "boxik" },
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return jsonResponse({ error: "invalid_session" }, 401);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      db: { schema: "boxik" },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const payload = (await req.json()) as RequestBody;
    const appOrigin =
      payload.app_origin ||
      req.headers.get("origin") ||
      "http://127.0.0.1:5173";

    if (payload.action === "workspace_invite") {
      // Autorización real ocurre en PostgreSQL dentro de create_invitation usando el JWT del caller
      const { data: rpcRows, error: rpcErr } = await userClient.rpc(
        "create_invitation",
        {
          p_workspace_id: payload.workspace_id,
          p_email: payload.email,
          p_role_id: payload.role_id,
          p_expires_in_days: payload.expires_in_days ?? 7,
          p_employee_id: payload.employee_id ?? null,
        },
      );

      if (rpcErr || !rpcRows || rpcRows.length === 0) {
        const status = rpcErr?.code === "42501" ? 403 : 400;
        return jsonResponse(
          { error: rpcErr?.message ?? "create_invitation_failed" },
          status,
        );
      }

      const row = rpcRows[0];
      const delivery = await deliverInviteEmail({
        adminClient,
        supabaseUrl,
        email: row.email,
        token: row.token,
        workspaceName: row.workspace_name,
        roleName: row.role_name,
        appOrigin,
      });

      return jsonResponse({
        ok: true,
        invitation_id: row.invitation_id,
        workspace_id: row.workspace_id,
        workspace_name: row.workspace_name,
        role_name: row.role_name,
        email: row.email,
        expires_at: row.expires_at,
        existing_user: delivery.existingUser,
        email_dispatched: delivery.emailDispatched,
        invite_path: delivery.invitePath,
      });
    }

    if (payload.action === "platform_invite_owner") {
      const { data: rpcRows, error: rpcErr } = await userClient.rpc(
        "platform_invite_owner",
        {
          p_workspace_id: payload.workspace_id,
          p_email: payload.email,
          p_expires_in_days: payload.expires_in_days ?? 7,
        },
      );

      if (rpcErr || !rpcRows || rpcRows.length === 0) {
        const status = rpcErr?.code === "42501" ? 403 : 400;
        return jsonResponse(
          { error: rpcErr?.message ?? "platform_invite_failed" },
          status,
        );
      }

      const row = rpcRows[0];
      const delivery = await deliverInviteEmail({
        adminClient,
        supabaseUrl,
        email: row.email,
        token: row.token,
        workspaceName: row.workspace_name,
        roleName: row.role_name,
        appOrigin,
      });

      return jsonResponse({
        ok: true,
        invitation_id: row.invitation_id,
        workspace_id: row.workspace_id,
        workspace_name: row.workspace_name,
        role_name: row.role_name,
        email: row.email,
        expires_at: row.expires_at,
        existing_user: delivery.existingUser,
        email_dispatched: delivery.emailDispatched,
        invite_path: delivery.invitePath,
      });
    }

    if (payload.action === "platform_create_workspace") {
      const { data: rpcRows, error: rpcErr } = await userClient.rpc(
        "create_organization_with_workspace",
        {
          p_org_display_name: payload.organization_display_name,
          p_workspace_name: payload.workspace_name,
          p_workspace_slug: payload.workspace_slug,
          p_owner_email: payload.owner_email ?? null,
          p_idempotency_key: payload.idempotency_key ?? null,
          p_timezone: payload.timezone ?? "America/Argentina/Buenos_Aires",
          p_country_code: payload.country_code ?? "AR",
          p_currency_code: payload.currency_code ?? "ARS",
        },
      );

      if (rpcErr || !rpcRows || rpcRows.length === 0) {
        const status = rpcErr?.code === "42501" ? 403 : 400;
        return jsonResponse(
          { error: rpcErr?.message ?? "platform_create_workspace_failed" },
          status,
        );
      }

      const row = rpcRows[0];
      let delivery: {
        existingUser: boolean;
        emailDispatched: boolean;
        invitePath: string;
      } | null = null;

      if (row.invite_token && row.invite_email) {
        delivery = await deliverInviteEmail({
          adminClient,
          supabaseUrl,
          email: row.invite_email,
          token: row.invite_token,
          workspaceName: row.workspace_name,
          roleName: "Propietario",
          appOrigin,
        });
      }

      return jsonResponse({
        ok: true,
        organization_id: row.organization_id,
        workspace_id: row.workspace_id,
        workspace_slug: row.workspace_slug,
        workspace_name: row.workspace_name,
        invitation_id: row.invitation_id,
        email: row.invite_email,
        expires_at: row.invite_expires_at,
        existing_user: delivery?.existingUser ?? null,
        email_dispatched: delivery?.emailDispatched ?? false,
        invite_path: delivery?.invitePath ?? null,
      });
    }

    return jsonResponse({ error: "unknown_action" }, 400);
  } catch (err) {
    const message = err instanceof Error ? err.message : "internal_error";
    return jsonResponse({ error: message }, 500);
  }
});
