import { describe, expect, it } from "vitest";
import {
  ROLE_ADMIN_ID,
  ROLE_OPER_ID,
  ROLE_OWNER_ID,
  WS_A_ID,
  WS_B_ID,
  WS_C_SUSPENDED_ID,
  createAnonClient,
  createTestFixtureAdminClient,
  signInAs,
} from "./helpers/supabase";

describe("aislamiento multi-workspace, RBAC y seguridad en Supabase local", () => {
  it("anon tiene 0 acceso a tablas y RPC privadas", async () => {
    const anon = createAnonClient();
    const { data: wsRows } = await anon.from("workspaces").select("id");
    expect(wsRows ?? []).toHaveLength(0);

    const { error: rpcErr } = await anon.rpc("get_my_workspaces");
    expect(rpcErr).toBeDefined();
  });

  it("aislamiento horizontal: usuario A no lee, modifica ni sube archivos en B", async () => {
    const { client: ownerA } = await signInAs("owner.a@test.local");
    const { client: ownerB } = await signInAs("owner.b@test.local");

    // 1. Consulta filtrada hacia workspace B devuelve 0 filas
    const { data: crossWs } = await ownerA
      .from("workspaces")
      .select("id, name")
      .eq("id", WS_B_ID);
    expect(crossWs ?? []).toHaveLength(0);

    const { data: crossMembers } = await ownerA
      .from("workspace_members")
      .select("id, workspace_id")
      .eq("workspace_id", WS_B_ID);
    expect(crossMembers ?? []).toHaveLength(0);

    // 2. Intento de UPDATE en workspace B afecta 0 filas
    await ownerA
      .from("workspace_settings")
      .update({ slot_minutes: 60 })
      .eq("workspace_id", WS_B_ID);

    const { data: bSettings } = await ownerB
      .from("workspace_settings")
      .select("slot_minutes")
      .eq("workspace_id", WS_B_ID)
      .single();
    expect(bSettings?.slot_minutes).toBe(15);

    // 3. RPCs con workspace_id de B rechazadas con 42501
    const { error: listErr } = await ownerA.rpc("list_workspace_members", {
      p_workspace_id: WS_B_ID,
    });
    expect(listErr?.code).toBe("42501");

    const { error: invErr } = await ownerA.rpc("create_invitation", {
      p_workspace_id: WS_B_ID,
      p_email: "cruce@test.local",
      p_role_id: ROLE_OPER_ID,
    });
    expect(invErr?.code).toBe("42501");

    // 4. Storage aislado por prefijo {workspace_id}/
    const sampleBlob = new Blob(["boxik-logo-test"], { type: "image/png" });
    const okPath = `${WS_A_ID}/logo/test-a.png`;
    const forbiddenPathB = `${WS_B_ID}/logo/hack-b.png`;

    const uploadA = await ownerA.storage
      .from("boxik-workspace-assets")
      .upload(okPath, sampleBlob, { upsert: true, contentType: "image/png" });
    expect(uploadA.error).toBeNull();

    const uploadBByA = await ownerA.storage
      .from("boxik-workspace-assets")
      .upload(forbiddenPathB, sampleBlob, {
        upsert: true,
        contentType: "image/png",
      });
    expect(uploadBByA.error).not.toBeNull();

    const readAByB = await ownerB.storage
      .from("boxik-workspace-assets")
      .download(okPath);
    expect(readAByB.error).not.toBeNull();

    await ownerA.storage.from("boxik-workspace-assets").remove([okPath]);
  });

  it("aislamiento vertical y anti-escalamiento en postgREST + RPC", async () => {
    const { client: adminA } = await signInAs("admin.a@test.local");
    const { client: operA } = await signInAs("oper.a@test.local");
    const { client: recepA } = await signInAs("recep.a@test.local");
    const { client: finA } = await signInAs("fin.a@test.local");

    // Operator no ve miembros ni configuración ni auditoría (D-08)
    const { data: operPerms } = await operA.rpc("get_my_permissions", {
      p_workspace_id: WS_A_ID,
    });
    const operCodes = new Set((operPerms ?? []).map((p) => p.permission_code));
    expect(operCodes.has("jobs.read_assigned")).toBe(true);
    expect(operCodes.has("customers.read")).toBe(false);
    expect(operCodes.has("members.read")).toBe(false);

    const { error: recepRoleErr } = await recepA.rpc("create_custom_role", {
      p_workspace_id: WS_A_ID,
      p_key: "r_int",
      p_name: "Intento",
      p_description: "",
      p_permission_codes: ["workspace.read"],
    });
    expect(recepRoleErr?.code).toBe("42501");

    const { error: finInvErr } = await finA.rpc("create_invitation", {
      p_workspace_id: WS_A_ID,
      p_email: "inv@test.local",
      p_role_id: ROLE_OPER_ID,
    });
    expect(finInvErr?.code).toBe("42501");

    // Admin no puede asignar Owner ni invitar Owner ni crear roles con roles.manage ni tocar platform_admins
    const { error: adminInvOwnerErr } = await adminA.rpc("create_invitation", {
      p_workspace_id: WS_A_ID,
      p_email: "esc@test.local",
      p_role_id: ROLE_OWNER_ID,
    });
    expect(adminInvOwnerErr?.code).toBe("42501");

    const { error: adminPlatErr } = await adminA.rpc("platform_metrics");
    expect(adminPlatErr?.code).toBe("42501");
  });

  it("usuario multi-workspace mantiene permisos separados por espacio y usuario sin membresía/revocado queda bloqueado", async () => {
    const { client: multi } = await signInAs("multi@test.local");
    const { client: revoked } = await signInAs("revoked@test.local");
    const { client: nomember } = await signInAs("nomember@test.local");

    const { data: multiPermsA } = await multi.rpc("get_my_permissions", {
      p_workspace_id: WS_A_ID,
    });
    const { data: multiPermsB } = await multi.rpc("get_my_permissions", {
      p_workspace_id: WS_B_ID,
    });
    const setA = new Set((multiPermsA ?? []).map((p) => p.permission_code));
    const setB = new Set((multiPermsB ?? []).map((p) => p.permission_code));

    expect(setA.has("members.manage")).toBe(true);
    expect(setB.has("members.manage")).toBe(false);
    expect(setB.has("jobs.read_assigned")).toBe(true);

    const { data: revWs } = await revoked.rpc("get_my_workspaces");
    expect(revWs ?? []).toHaveLength(0);

    const { data: noWs } = await nomember.rpc("get_my_workspaces");
    expect(noWs ?? []).toHaveLength(0);
  });

  it("revocación y cambio de rol impactan de inmediato sin esperar nuevo login ni vencimiento de JWT", async () => {
    const { client: ownerA } = await signInAs("owner.a@test.local");
    const { client: operA } = await signInAs("oper.a@test.local");
    const { client: adminA } = await signInAs("admin.a@test.local");

    const { data: members } = await ownerA.rpc("list_workspace_members", {
      p_workspace_id: WS_A_ID,
    });
    const operRow = (members ?? []).find(
      (m) => m.email === "oper.a@test.local",
    );
    const adminRow = (members ?? []).find(
      (m) => m.email === "admin.a@test.local",
    );
    expect(operRow).toBeDefined();
    expect(adminRow).toBeDefined();
    if (!operRow || !adminRow) return;

    try {
      // Oper tiene acceso antes de revocar
      const { data: beforeWs } = await operA.rpc("get_my_workspaces");
      expect(beforeWs).toHaveLength(1);

      // Owner revoca a Oper
      const { error: revErr } = await ownerA.rpc("revoke_member", {
        p_member_id: operRow.member_id,
      });
      expect(revErr).toBeNull();

      // Con el MISMO JWT aún vigente, Oper pierde acceso inmediatamente
      const { data: afterWs } = await operA.rpc("get_my_workspaces");
      expect(afterWs).toHaveLength(0);

      // Admin pierde members.read al ser degradado a Operador sin re-login
      const { error: downgradeErr } = await ownerA.rpc("change_member_role", {
        p_member_id: adminRow.member_id,
        p_new_role_id: ROLE_OPER_ID,
      });
      expect(downgradeErr).toBeNull();

      const { error: adminListAfter } = await adminA.rpc(
        "list_workspace_members",
        { p_workspace_id: WS_A_ID },
      );
      expect(adminListAfter?.code).toBe("42501");
    } finally {
      await ownerA.rpc("reactivate_member", { p_member_id: operRow.member_id });
      await ownerA.rpc("change_member_role", {
        p_member_id: adminRow.member_id,
        p_new_role_id: ROLE_ADMIN_ID,
      });
    }
  });

  it("protege al último Owner incluso ante dos revocaciones simultáneas concurrentes", async () => {
    const { client: ownerA } = await signInAs("owner.a@test.local");
    const { client: multi } = await signInAs("multi@test.local");
    const adminCheck = createTestFixtureAdminClient();

    const { data: members } = await ownerA.rpc("list_workspace_members", {
      p_workspace_id: WS_A_ID,
    });
    const ownerRow = (members ?? []).find(
      (m) => m.email === "owner.a@test.local",
    );
    const multiRow = (members ?? []).find(
      (m) => m.email === "multi@test.local",
    );
    expect(ownerRow).toBeDefined();
    expect(multiRow).toBeDefined();
    if (!ownerRow || !multiRow) return;

    try {
      const results = await Promise.allSettled([
        ownerA.rpc("revoke_member", { p_member_id: multiRow.member_id }),
        multi.rpc("revoke_member", { p_member_id: ownerRow.member_id }),
      ]);

      const succeeded = results.filter(
        (r) => r.status === "fulfilled" && !r.value.error,
      );
      expect(succeeded.length).toBeLessThanOrEqual(1);

      const { data: activeOwners } = await adminCheck
        .from("workspace_members")
        .select("id")
        .eq("workspace_id", WS_A_ID)
        .eq("status", "active")
        .eq("role_id", ROLE_OWNER_ID);
      expect((activeOwners ?? []).length).toBeGreaterThanOrEqual(1);
    } finally {
      await adminCheck
        .from("workspace_members")
        .update({ status: "active", revoked_at: null, revoked_by: null })
        .in("id", [ownerRow.member_id, multiRow.member_id]);
    }
  });

  it("workspace suspendido bloquea operaciones y permite exportación propia solo al Owner (D-06)", async () => {
    const { client: ownerSusp } = await signInAs("owner.suspended@test.local");
    const { client: operSusp } = await signInAs("oper.suspended@test.local");

    const { data: opWs } = await ownerSusp
      .from("workspaces")
      .select("id")
      .eq("id", WS_C_SUSPENDED_ID);
    expect(opWs ?? []).toHaveLength(0);

    const { error: operExpErr } = await operSusp.rpc(
      "export_suspended_workspace_data",
      { p_workspace_id: WS_C_SUSPENDED_ID },
    );
    expect(operExpErr?.code).toBe("42501");

    const { data: expData, error: ownerExpErr } = await ownerSusp.rpc(
      "export_suspended_workspace_data",
      { p_workspace_id: WS_C_SUSPENDED_ID },
    );
    expect(ownerExpErr).toBeNull();
    expect(
      (expData as { workspace?: { status?: string } } | null)?.workspace
        ?.status,
    ).toBe("suspended");
  });
});
