import { QueryClient } from "@tanstack/react-query";

/**
 * Toda query de negocio debe empezar con ['ws', workspaceId, ...]
 * para garantizar aislamiento en memoria por workspace.
 */
export function workspaceQueryKey(
  workspaceId: string,
  ...parts: readonly unknown[]
): readonly unknown[] {
  return ["ws", workspaceId, ...parts];
}

export function createBoxikQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        retry: 1,
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: 0,
      },
    },
  });
}

/**
 * Cancela requests en vuelo y limpia por completo la caché en memoria
 * al cambiar de workspace o cerrar sesión (evita fugas y respuestas tardías).
 */
export async function resetWorkspaceCache(
  queryClient: QueryClient,
  previousWorkspaceId?: string | null,
): Promise<void> {
  if (previousWorkspaceId) {
    await queryClient.cancelQueries({ queryKey: ["ws", previousWorkspaceId] });
  } else {
    await queryClient.cancelQueries();
  }
  queryClient.clear();
}

/**
 * Controlador de época de workspace: descarta respuestas tardías que
 * correspondan a un workspace anterior si el usuario cambió de espacio mientras
 * una consulta o mutación estaba en tránsito.
 */
export class WorkspaceSessionGuard {
  private epoch = 0;
  private activeWorkspaceId: string | null = null;

  setWorkspace(workspaceId: string | null): number {
    if (this.activeWorkspaceId !== workspaceId) {
      this.activeWorkspaceId = workspaceId;
      this.epoch += 1;
    }
    return this.epoch;
  }

  getEpoch(): number {
    return this.epoch;
  }

  getWorkspaceId(): string | null {
    return this.activeWorkspaceId;
  }

  isCurrent(
    capturedEpoch: number,
    capturedWorkspaceId: string | null,
  ): boolean {
    return (
      this.epoch === capturedEpoch &&
      this.activeWorkspaceId === capturedWorkspaceId
    );
  }
}
