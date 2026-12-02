import { createContext } from "react";
import type { Database } from "@/shared/types/database";

export type UserWorkspaceSummary =
  Database["public"]["Functions"]["get_my_workspaces"]["Returns"][number];

export interface WorkspaceContextValue {
  workspaces: UserWorkspaceSummary[];
  workspacesLoading: boolean;
  activeWorkspace: UserWorkspaceSummary | null;
  activeSlug: string | null;
  setActiveSlug: (slug: string | null) => void;
  permissions: Set<string>;
  permissionsLoading: boolean;
  hasPermission: (code: string) => boolean;
  refreshWorkspaces: () => Promise<void>;
  refreshPermissions: () => Promise<void>;
}

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(
  null,
);
