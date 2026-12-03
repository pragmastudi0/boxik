import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import type { SaveProgressInput, TourProgressRow } from "./types";

const COLUMNS =
  "tour_id, tour_version, status, last_step_id, last_step_index, collapsed, started_at, completed_at, skipped_at";

/** Clave de caché: progreso propio dentro del workspace, o de la consola de plataforma. */
export function onboardingQueryKey(
  workspaceId: string | null,
  userId: string,
): readonly unknown[] {
  return workspaceId
    ? workspaceQueryKey(workspaceId, "onboarding", userId)
    : ["platform", "onboarding", userId];
}

/**
 * Progreso del usuario en Supabase (no en el navegador): sigue entre dispositivos.
 * `workspaceId` null = consola SUPERADMIN.
 */
export function useOnboardingProgress(
  workspaceId: string | null,
  userId: string | null,
  enabled = true,
) {
  const supabase = getSupabaseClient();
  const queryClient = useQueryClient();
  const key = onboardingQueryKey(workspaceId, userId ?? "anon");

  const query = useQuery({
    queryKey: key,
    enabled: Boolean(supabase && userId && enabled),
    queryFn: async (): Promise<TourProgressRow[]> => {
      if (!supabase) return [];
      const base = supabase.from("onboarding_progress").select(COLUMNS);
      const { data, error } = await (workspaceId
        ? base.eq("workspace_id", workspaceId)
        : base.is("workspace_id", null));
      if (error) throw error;
      return data;
    },
  });

  const mutation = useMutation({
    mutationFn: async (input: SaveProgressInput) => {
      if (!supabase) throw new Error("Supabase no está configurado.");
      const { data, error } = await supabase.rpc("save_onboarding_progress", {
        // La consola de plataforma guarda sin workspace
        p_workspace_id: workspaceId as string,
        p_tour_id: input.tourId,
        p_tour_version: input.version,
        p_status: input.status,
        p_step_id: input.stepId ?? undefined,
        p_step_index: input.stepIndex ?? 0,
        p_collapsed: input.collapsed,
      });
      if (error) throw error;
      return data;
    },
    onMutate: async (input) => {
      // Respuesta inmediata en la interfaz; la base confirma después
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<TourProgressRow[]>(key, (rows = []) => {
        const now = new Date().toISOString();
        const prev = rows.find((r) => r.tour_id === input.tourId);
        const next: TourProgressRow = {
          tour_id: input.tourId,
          tour_version: input.version,
          status: input.status,
          last_step_id: input.stepId ?? null,
          last_step_index: input.stepIndex ?? 0,
          collapsed: input.collapsed ?? prev?.collapsed ?? false,
          started_at:
            input.status === "in_progress" && prev?.status !== "in_progress"
              ? now
              : (prev?.started_at ?? null),
          completed_at:
            input.status === "completed" ? now : (prev?.completed_at ?? null),
          skipped_at:
            input.status === "skipped"
              ? now
              : input.status === "in_progress"
                ? null
                : (prev?.skipped_at ?? null),
        };
        return [...rows.filter((r) => r.tour_id !== input.tourId), next];
      });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
    },
  });

  const { mutate } = mutation;
  const save = useCallback(
    (input: SaveProgressInput) => {
      mutate(input);
    },
    [mutate],
  );

  const rows = useMemo(() => query.data ?? [], [query.data]);

  return {
    rows,
    loaded: query.isSuccess,
    isError: query.isError,
    save,
  };
}
