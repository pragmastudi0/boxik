import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/features/auth/useAuth";
import {
  WorkspaceContext,
  type UserWorkspaceSummary,
} from "@/features/workspaces/workspace-context";
import {
  WorkspaceSessionGuard,
  resetWorkspaceCache,
  workspaceQueryKey,
} from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";

const EMPTY_PERMISSIONS = new Set<string>();

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const [activeSlug, setActiveSlugState] = useState<string | null>(null);
  const guardRef = useRef(new WorkspaceSessionGuard());
  const prevWorkspaceIdRef = useRef<string | null>(null);
  const prevUserIdRef = useRef<string | null>(null);

  const workspacesQuery = useQuery({
    queryKey: ["auth", user?.id ?? "anon", "workspaces"],
    enabled: Boolean(supabase && user?.id),
    queryFn: async (): Promise<UserWorkspaceSummary[]> => {
      if (!supabase) return [];
      const { data, error } = await supabase.rpc("get_my_workspaces");
      if (error) throw error;
      return data;
    },
  });

  const workspaces = useMemo(
    () => workspacesQuery.data ?? [],
    [workspacesQuery.data],
  );

  const activeWorkspace = useMemo(() => {
    if (!activeSlug) return null;
    return workspaces.find((w) => w.slug === activeSlug) ?? null;
  }, [workspaces, activeSlug]);

  const setActiveSlug = useCallback((slug: string | null) => {
    setActiveSlugState(slug);
  }, []);

  // Limpiar caché de negocio al cambiar de usuario o al cerrar sesión (no borrar activeSlug al autenticar sesión inicial)
  useEffect(() => {
    const nextUserId = user?.id ?? null;
    const prevUserId = prevUserIdRef.current;
    if (prevUserId !== nextUserId) {
      prevUserIdRef.current = nextUserId;
      if (prevUserId !== null) {
        prevWorkspaceIdRef.current = null;
        guardRef.current.setWorkspace(null);
        void resetWorkspaceCache(queryClient).then(() => {
          setActiveSlugState(null);
        });
      }
    }
  }, [user?.id, queryClient]);

  useEffect(() => {
    const nextWsId = activeWorkspace?.workspace_id ?? null;
    const prevWsId = prevWorkspaceIdRef.current;
    if (prevWsId !== nextWsId) {
      guardRef.current.setWorkspace(nextWsId);
      if (prevWsId) {
        void queryClient.cancelQueries({ queryKey: ["ws", prevWsId] });
        queryClient.removeQueries({ queryKey: ["ws", prevWsId] });
      }
      prevWorkspaceIdRef.current = nextWsId;
    }
  }, [activeWorkspace?.workspace_id, queryClient]);

  const permissionsQuery = useQuery({
    queryKey: workspaceQueryKey(
      activeWorkspace?.workspace_id ?? "none",
      "permissions",
      user?.id ?? "anon",
    ),
    enabled: Boolean(
      supabase &&
      user?.id &&
      activeWorkspace &&
      activeWorkspace.status === "active",
    ),
    queryFn: async ({ signal }): Promise<string[]> => {
      if (!supabase || !activeWorkspace) return [];
      const capturedWsId = activeWorkspace.workspace_id;
      // Permite que el commit useEffect actualice WorkspaceSessionGuard al workspace entrante antes de capturar epoch
      await Promise.resolve();
      const capturedEpoch = guardRef.current.getEpoch();
      const { data, error } = await supabase.rpc("get_my_permissions", {
        p_workspace_id: capturedWsId,
      });
      if (error) throw error;
      if (
        signal.aborted ||
        !guardRef.current.isCurrent(capturedEpoch, capturedWsId)
      ) {
        return [];
      }
      return data.map((row) => row.permission_code);
    },
  });

  const permissions = useMemo(() => {
    if (!activeWorkspace || activeWorkspace.status !== "active") {
      return EMPTY_PERMISSIONS;
    }
    return new Set(permissionsQuery.data ?? []);
  }, [activeWorkspace, permissionsQuery.data]);

  const hasPermission = useCallback(
    (code: string) => permissions.has(code),
    [permissions],
  );

  const refreshWorkspaces = useCallback(async () => {
    await workspacesQuery.refetch();
  }, [workspacesQuery]);

  const refreshPermissions = useCallback(async () => {
    await permissionsQuery.refetch();
  }, [permissionsQuery]);

  const value = useMemo(
    () => ({
      workspaces,
      workspacesLoading: workspacesQuery.isLoading,
      activeWorkspace,
      activeSlug,
      setActiveSlug,
      permissions,
      permissionsLoading: permissionsQuery.isLoading,
      hasPermission,
      refreshWorkspaces,
      refreshPermissions,
    }),
    [
      workspaces,
      workspacesQuery.isLoading,
      activeWorkspace,
      activeSlug,
      setActiveSlug,
      permissions,
      permissionsQuery.isLoading,
      hasPermission,
      refreshWorkspaces,
      refreshPermissions,
    ],
  );

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}
