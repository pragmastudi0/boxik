import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ROLE_OPER_ID,
  ROLE_RECEP_ID,
  WS_A_ID,
  WS_B_ID,
  clearMailpit,
  createAnonClient,
  createTestFixtureAdminClient,
  generateTotpCode,
  getLocalSupabaseEnv,
  signInAs,
  waitForMailpitMessage,
} from "./helpers/supabase";

describe("autenticación, invitaciones, Mailpit, MFA SUPERADMIN y bundles", () => {
  const adminClient = createTestFixtureAdminClient();
  let createdFactorId: string | null = null;
  let createdWorkspaceId: string | null = null;
  let createdOrgId: string | null = null;

  beforeAll(async () => {
    await clearMailpit();
  });

  afterAll(async () => {
    if (createdFactorId) {
      await adminClient.auth.admin.mfa.deleteFactor({
        id: createdFactorId,
        userId: "40000000-0000-4000-8000-000000000000",
      });
    }
    if (createdWorkspaceId) {
      await adminClient
        .from("workspaces")
        .delete()
        .eq("id", createdWorkspaceId);
    }
    if (createdOrgId) {
      await adminClient.from("organizations").delete().eq("id", createdOrgId);
    }
  });

  it("bloquea el registro público (signUp deshabilitado — D-03)", async () => {
    const anon = createAnonClient();
    const { data, error } = await anon.auth.signUp({
      email: "publico.bloqueado@test.local",
      password: "PasswordPublico#2026",
    });
    expect(error).not.toBeNull();
    expect(data.user).toBeNull();
  });

  it("envía correo de recuperación de contraseña a Mailpit", async () => {
    const anon = createAnonClient();
    const { error } = await anon.auth.resetPasswordForEmail(
      "owner.a@test.local",
      { redirectTo: "http://127.0.0.1:5173/restablecer-clave" },
    );
    expect(error).toBeNull();
    const msg = await waitForMailpitMessage("owner.a@test.local");
    expect(msg.Subject.length).toBeGreaterThan(0);
  });

  it("Edge Function boxik-invite-user valida permisos del caller y soporta usuarios existentes y nuevos", async () => {
    const { client: ownerA } = await signInAs("owner.a@test.local");
    const { client: operA } = await signInAs("oper.a@test.local");
    const { client: ownerB } = await signInAs("owner.b@test.local");

    // 1. Sin autorización (Operator o tenant B) es rechazado
    const unauthorizedRes = await operA.functions.invoke("boxik-invite-user", {
      body: {
        action: "workspace_invite",
        workspace_id: WS_A_ID,
        email: "denied.by.oper@test.local",
        role_id: ROLE_OPER_ID,
      },
    });
    expect(unauthorizedRes.error).not.toBeNull();

    const crossTenantRes = await ownerB.functions.invoke("boxik-invite-user", {
      body: {
        action: "workspace_invite",
        workspace_id: WS_A_ID,
        email: "denied.cross@test.local",
        role_id: ROLE_OPER_ID,
      },
    });
    expect(crossTenantRes.error).not.toBeNull();

    // 2. Owner A invita usuario NUEVO → email en Mailpit + token válido + rechazo si acepta otro email
    const newEmail = `nuevo.${String(Date.now())}@test.local`;
    const newInviteRes = await ownerA.functions.invoke<{
      ok: boolean;
      invitation_id: string;
      existing_user: boolean;
      invite_path: string;
    }>("boxik-invite-user", {
      body: {
        action: "workspace_invite",
        workspace_id: WS_A_ID,
        email: newEmail,
        role_id: ROLE_OPER_ID,
        app_origin: "http://127.0.0.1:5173",
      },
    });
    expect(newInviteRes.error).toBeNull();
    expect(newInviteRes.data?.ok).toBe(true);
    expect(newInviteRes.data?.existing_user).toBe(false);

    const newMail = await waitForMailpitMessage(newEmail);
    expect(newMail.ID).toBeTruthy();

    const newToken =
      newInviteRes.data?.invite_path.split("/invitacion/")[1]?.split("?")[0] ??
      "";
    expect(newToken.length).toBeGreaterThan(20);

    // Token aceptado por email equivocado es rechazado
    const { error: wrongUserAcceptErr } = await ownerB.rpc(
      "accept_invitation",
      {
        p_token: newToken,
      },
    );
    expect(wrongUserAcceptErr?.code).toBe("42501");

    // Token inválido es rechazado
    const { error: badTokenErr } = await ownerB.rpc("accept_invitation", {
      p_token: "token_invalido_1234567890",
    });
    expect(badTokenErr).not.toBeNull();

    // Limpiar invitación de prueba revocándola y eliminar usuario Auth pendiente
    await ownerA.rpc("revoke_invitation", {
      p_invitation_id: newInviteRes.data?.invitation_id ?? "",
    });
    const { error: revokedAcceptErr } = await ownerB.rpc("accept_invitation", {
      p_token: newToken,
    });
    expect(revokedAcceptErr).not.toBeNull();

    const { data: usersList } = await adminClient.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    const tempAuthUser = usersList.users.find(
      (u) => u.email?.toLowerCase() === newEmail.toLowerCase(),
    );
    if (tempAuthUser) {
      await adminClient.auth.admin.deleteUser(tempAuthUser.id);
    }

    // 3. Invitar a usuario YA EXISTENTE (owner.b@test.local) a Workspace A sin duplicar cuenta ni perder B
    const existingInviteRes = await ownerA.functions.invoke<{
      ok: boolean;
      invitation_id: string;
      existing_user: boolean;
      invite_path: string;
    }>("boxik-invite-user", {
      body: {
        action: "workspace_invite",
        workspace_id: WS_A_ID,
        email: "owner.b@test.local",
        role_id: ROLE_RECEP_ID,
        app_origin: "http://127.0.0.1:5173",
      },
    });
    expect(existingInviteRes.error).toBeNull();
    expect(existingInviteRes.data?.ok).toBe(true);
    expect(existingInviteRes.data?.existing_user).toBe(true);

    const existingToken =
      existingInviteRes.data?.invite_path.split("/invitacion/")[1] ?? "";

    const { data: acceptRows, error: acceptErr } = await ownerB.rpc(
      "accept_invitation",
      { p_token: existingToken },
    );
    expect(acceptErr).toBeNull();
    expect(acceptRows?.[0]?.workspace_id).toBe(WS_A_ID);

    // Mantiene membresía en B + sumó A
    const { data: ownerBWorkspaces } = await ownerB.rpc("get_my_workspaces");
    const wsIds = new Set((ownerBWorkspaces ?? []).map((w) => w.workspace_id));
    expect(wsIds.has(WS_A_ID)).toBe(true);
    expect(wsIds.has(WS_B_ID)).toBe(true);

    // Reutilización del mismo token falla
    const { error: reuseErr } = await ownerB.rpc("accept_invitation", {
      p_token: existingToken,
    });
    expect(reuseErr?.message).toContain("invitation_already_used");

    // Limpiar membresía agregada a owner.b en A para preservar fixture original
    const acceptedMemberId = acceptRows?.[0]?.member_id;
    if (acceptedMemberId) {
      await adminClient
        .from("workspace_members")
        .delete()
        .eq("id", acceptedMemberId);
      await adminClient
        .from("workspace_invitations")
        .delete()
        .eq("id", existingInviteRes.data?.invitation_id ?? "");
    }
  });

  it("Dar acceso desde Equipo: la invitación lleva la ficha y al aceptarse la vincula con su puesto", async () => {
    const { client: ownerA } = await signInAs("owner.a@test.local");
    const { client: nomember } = await signInAs("nomember@test.local");

    const { data: employee, error: insertErr } = await ownerA
      .from("employees")
      .insert({
        workspace_id: WS_A_ID,
        full_name: `Ficha ${String(Date.now())}`,
        role_id: ROLE_RECEP_ID,
      })
      .select("id, role_id")
      .single();
    expect(insertErr).toBeNull();
    const employeeId = employee?.id ?? "";
    expect(employee?.role_id).toBe(ROLE_RECEP_ID);

    let memberId: string | null = null;
    let invitationId: string | null = null;
    try {
      const inviteRes = await ownerA.functions.invoke<{
        ok: boolean;
        invitation_id: string;
        invite_path: string;
      }>("boxik-invite-user", {
        body: {
          action: "workspace_invite",
          workspace_id: WS_A_ID,
          email: "nomember@test.local",
          role_id: ROLE_OPER_ID,
          employee_id: employeeId,
          app_origin: "http://127.0.0.1:5173",
        },
      });
      expect(inviteRes.error).toBeNull();
      expect(inviteRes.data?.ok).toBe(true);
      invitationId = inviteRes.data?.invitation_id ?? null;

      const { data: invRow } = await ownerA
        .from("workspace_invitations")
        .select("employee_id, status")
        .eq("id", invitationId ?? "")
        .single();
      expect(invRow).toEqual({ employee_id: employeeId, status: "pending" });

      const token =
        inviteRes.data?.invite_path.split("/invitacion/")[1]?.split("?")[0] ??
        "";
      const { data: acceptRows, error: acceptErr } = await nomember.rpc(
        "accept_invitation",
        { p_token: token },
      );
      expect(acceptErr).toBeNull();
      memberId = acceptRows?.[0]?.member_id ?? null;

      const { data: linked } = await ownerA
        .from("employees")
        .select("member_id, role_id")
        .eq("id", employeeId)
        .single();
      expect(linked?.member_id).toBe(memberId);
      // El rol de la invitación pasa a ser el puesto de la ficha
      expect(linked?.role_id).toBe(ROLE_OPER_ID);
    } finally {
      await adminClient.from("employees").delete().eq("id", employeeId);
      if (memberId) {
        await adminClient.from("workspace_members").delete().eq("id", memberId);
      }
      if (invitationId) {
        await adminClient
          .from("workspace_invitations")
          .delete()
          .eq("id", invitationId);
      }
    }
  });

  it("SUPERADMIN exige MFA TOTP aal2 en backend, crea espacios idempotentes y no hereda acceso operativo", async () => {
    const { client: superadmin } = await signInAs(
      "superadmin@pragma.test.local",
    );

    // AAL1 rechazado
    const { data: status1 } = await superadmin.rpc("get_my_platform_status");
    expect(status1?.[0]?.is_platform_admin).toBe(true);
    expect(status1?.[0]?.requires_mfa).toBe(true);

    const { error: mfaErr } = await superadmin.rpc("platform_metrics");
    expect(mfaErr?.code).toBe("42501");
    expect(mfaErr?.message).toContain("mfa_required");

    // Enrolamiento y verificación real TOTP -> AAL2
    const { data: enrolled, error: enrollErr } =
      await superadmin.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Test MFA Phase 2",
      });
    expect(enrollErr).toBeNull();
    expect(enrolled).toBeDefined();
    if (!enrolled) return;
    createdFactorId = enrolled.id;

    const code = generateTotpCode(enrolled.totp.secret);
    const { error: verifyErr } = await superadmin.auth.mfa.challengeAndVerify({
      factorId: enrolled.id,
      code,
    });
    expect(verifyErr).toBeNull();

    const { data: status2 } = await superadmin.rpc("get_my_platform_status");
    expect(status2?.[0]?.requires_mfa).toBe(false);

    // Idempotencia de creación desde Edge Function (2 reintentos con la misma clave -> 1 único espacio)
    const idempKey = `phase2-idemp-${String(Date.now())}`;
    const slug = `demo-idemp-${Date.now().toString().slice(-6)}`;

    const first = await superadmin.functions.invoke<{
      ok: boolean;
      organization_id: string;
      workspace_id: string;
    }>("boxik-invite-user", {
      body: {
        action: "platform_create_workspace",
        organization_display_name: "Org Idempotente Test",
        workspace_name: "Lavadero Idempotente",
        workspace_slug: slug,
        idempotency_key: idempKey,
      },
    });
    expect(first.error).toBeNull();
    expect(first.data?.ok).toBe(true);

    const second = await superadmin.functions.invoke<{
      ok: boolean;
      organization_id: string;
      workspace_id: string;
    }>("boxik-invite-user", {
      body: {
        action: "platform_create_workspace",
        organization_display_name: "Org Idempotente Test",
        workspace_name: "Lavadero Idempotente",
        workspace_slug: slug,
        idempotency_key: idempKey,
      },
    });
    expect(second.error).toBeNull();
    expect(second.data?.organization_id).toBe(first.data?.organization_id);
    expect(second.data?.workspace_id).toBe(first.data?.workspace_id);

    createdWorkspaceId = first.data?.workspace_id ?? null;
    createdOrgId = first.data?.organization_id ?? null;

    // Suspender y reactivar con AAL2
    if (createdWorkspaceId) {
      const { data: suspRow, error: suspErr } = await superadmin.rpc(
        "suspend_workspace",
        { p_workspace_id: createdWorkspaceId, p_reason: "Prueba integración" },
      );
      expect(suspErr).toBeNull();
      expect(suspRow?.status).toBe("suspended");

      const { data: reactRow, error: reactErr } = await superadmin.rpc(
        "reactivate_workspace",
        { p_workspace_id: createdWorkspaceId },
      );
      expect(reactErr).toBeNull();
      expect(reactRow?.status).toBe("active");
    }

    // SUPERADMIN sigue sin acceso operativo en workspaces de clientes (D-09)
    const { data: superPermsInA } = await superadmin.rpc("get_my_permissions", {
      p_workspace_id: WS_A_ID,
    });
    expect(superPermsInA ?? []).toHaveLength(0);
  });

  it("los bundles de producción no contienen service_role ni secretos administrativos", () => {
    const distAssetsDir = path.resolve(process.cwd(), "dist/assets");
    if (!fs.existsSync(distAssetsDir)) {
      return;
    }
    const { serviceRoleKey, secretKey, jwtSecret } = getLocalSupabaseEnv();
    const files = fs
      .readdirSync(distAssetsDir)
      .filter((f) => f.endsWith(".js") || f.endsWith(".css"));

    for (const file of files) {
      const content = fs.readFileSync(path.join(distAssetsDir, file), "utf8");
      if (serviceRoleKey) {
        expect(content).not.toContain(serviceRoleKey);
      }
      if (secretKey) {
        expect(content).not.toContain(secretKey);
      }
      if (jwtSecret) {
        expect(content).not.toContain(jwtSecret);
      }
    }
  });
});
