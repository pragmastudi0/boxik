import { describe, expect, it } from "vitest";
import {
  createBoxikQueryClient,
  resetWorkspaceCache,
  workspaceQueryKey,
  WorkspaceSessionGuard,
} from "@/shared/lib/query-client";

describe("workspace cache isolation and stale response guard", () => {
  it("prefija query keys con ['ws', workspaceId, ...]", () => {
    expect(workspaceQueryKey("ws-a", "customers", { page: 1 })).toEqual([
      "ws",
      "ws-a",
      "customers",
      { page: 1 },
    ]);
  });

  it("limpia por completo la caché al cambiar de workspace o cerrar sesión", async () => {
    const qc = createBoxikQueryClient();
    qc.setQueryData(workspaceQueryKey("ws-a", "customers"), [{ id: "c1" }]);
    qc.setQueryData(workspaceQueryKey("ws-b", "customers"), [{ id: "c2" }]);

    await resetWorkspaceCache(qc, "ws-a");

    expect(
      qc.getQueryData(workspaceQueryKey("ws-a", "customers")),
    ).toBeUndefined();
    expect(
      qc.getQueryData(workspaceQueryKey("ws-b", "customers")),
    ).toBeUndefined();
  });

  it("invalida respuestas tardías de un workspace anterior mediante epoch", () => {
    const guard = new WorkspaceSessionGuard();
    const epochA = guard.setWorkspace("ws-a");
    expect(guard.isCurrent(epochA, "ws-a")).toBe(true);

    const epochB = guard.setWorkspace("ws-b");
    expect(epochB).toBeGreaterThan(epochA);
    expect(guard.isCurrent(epochA, "ws-a")).toBe(false);
    expect(guard.isCurrent(epochB, "ws-b")).toBe(true);
  });
});
