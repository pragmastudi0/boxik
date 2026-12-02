import { describe, expect, it } from "vitest";
import {
  WorkspaceSessionGuard,
  createBoxikQueryClient,
  resetWorkspaceCache,
  workspaceQueryKey,
} from "@/shared/lib/query-client";

describe("multi-workspace cache isolation guard", () => {
  it("prefija query keys por workspaceId para evitar colisiones", () => {
    expect(workspaceQueryKey("ws-a", "members")).toEqual([
      "ws",
      "ws-a",
      "members",
    ]);
    expect(workspaceQueryKey("ws-b", "members")).toEqual([
      "ws",
      "ws-b",
      "members",
    ]);
  });

  it("limpia completamente la caché al cambiar de espacio o cerrar sesión", async () => {
    const qc = createBoxikQueryClient();
    qc.setQueryData(workspaceQueryKey("ws-a", "members"), [{ id: "m-1" }]);
    qc.setQueryData(workspaceQueryKey("ws-a", "settings"), { slot: 15 });

    expect(qc.getQueryData(workspaceQueryKey("ws-a", "members"))).toBeDefined();

    await resetWorkspaceCache(qc, "ws-a");

    expect(
      qc.getQueryData(workspaceQueryKey("ws-a", "members")),
    ).toBeUndefined();
    expect(
      qc.getQueryData(workspaceQueryKey("ws-a", "settings")),
    ).toBeUndefined();
  });

  it("descarta respuestas tardías provenientes de otro workspace", () => {
    const guard = new WorkspaceSessionGuard();
    const epochA = guard.setWorkspace("ws-a");

    // Usuario cambia de workspace mientras request de ws-a sigue en vuelo
    const epochB = guard.setWorkspace("ws-b");

    expect(guard.isCurrent(epochA, "ws-a")).toBe(false);
    expect(guard.isCurrent(epochB, "ws-b")).toBe(true);

    // Usuario cierra sesión
    const epochLogout = guard.setWorkspace(null);
    expect(guard.isCurrent(epochB, "ws-b")).toBe(false);
    expect(guard.isCurrent(epochLogout, null)).toBe(true);
  });
});
