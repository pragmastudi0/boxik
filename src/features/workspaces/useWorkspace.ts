import { useContext } from "react";
import {
  WorkspaceContext,
  type WorkspaceContextValue,
} from "@/features/workspaces/workspace-context";

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace debe usarse dentro de WorkspaceProvider.");
  }
  return ctx;
}

export function usePermission(permissionCode: string): boolean {
  const { hasPermission } = useWorkspace();
  return hasPermission(permissionCode);
}
