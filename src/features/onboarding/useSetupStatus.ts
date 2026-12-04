import { useQuery } from "@tanstack/react-query";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { useOnboarding } from "./onboarding-context";
import { parseSetupStatus } from "./setup-tasks";

export function useSetupStatus(enabled: boolean) {
  const { workspaceId } = useOnboarding();
  return useQuery({
    queryKey: workspaceQueryKey(workspaceId, "setup-status"),
    enabled,
    // Se recalcula al volver: lo que se cargó en otra pantalla se refleja enseguida
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) return parseSetupStatus(null);
      const { data, error } = await supabase.rpc("get_workspace_setup_status", {
        p_workspace_id: workspaceId,
      });
      if (error) throw error;
      return parseSetupStatus(data);
    },
  });
}
