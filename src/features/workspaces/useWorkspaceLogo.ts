import { useQuery } from "@tanstack/react-query";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";

const BUCKET = "boxik-workspace-assets";
const SIGNED_URL_SECONDS = 60 * 60;

/** URL firmada del logo (bucket privado). Devuelve null si no hay logo. */
export function useWorkspaceLogo(wsId: string): string | null {
  const supabase = getSupabaseClient();
  const query = useQuery({
    queryKey: workspaceQueryKey(wsId, "logo"),
    enabled: Boolean(supabase && wsId),
    staleTime: (SIGNED_URL_SECONDS / 2) * 1000,
    refetchInterval: (SIGNED_URL_SECONDS / 2) * 1000,
    queryFn: async () => {
      if (!supabase) return null;
      const { data, error } = await supabase
        .from("workspaces")
        .select("logo_path")
        .eq("id", wsId)
        .single();
      if (error) throw error;
      if (!data.logo_path) return null;
      const signed = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(data.logo_path, SIGNED_URL_SECONDS);
      if (signed.error) throw signed.error;
      return signed.data.signedUrl;
    },
  });
  return query.data ?? null;
}
