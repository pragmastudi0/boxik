import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useWorkspaceLogo } from "@/features/workspaces/useWorkspaceLogo";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";

const BUCKET = "boxik-workspace-assets";
// Mismos límites que el bucket (migración 20261202000002)
const MAX_BYTES = 2 * 1024 * 1024;
const EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export function WorkspaceLogoSection({ wsId }: { wsId: string }) {
  const supabase = getSupabaseClient();
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();
  const logoUrl = useWorkspaceLogo(wsId);
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  /** Guarda la ruta nueva y recién después borra el archivo anterior. */
  const saveLogoPath = async (nextPath: string | null): Promise<boolean> => {
    if (!supabase) return false;
    const { data: previous, error: readError } = await supabase
      .from("workspaces")
      .select("logo_path")
      .eq("id", wsId)
      .single();
    const { error } = readError
      ? { error: readError }
      : await supabase
          .from("workspaces")
          .update({ logo_path: nextPath })
          .eq("id", wsId);
    if (error) {
      toast.error(mapDatabaseErrorMessage(error));
      return false;
    }
    if (previous?.logo_path) {
      await supabase.storage.from(BUCKET).remove([previous.logo_path]);
    }
    await queryClient.invalidateQueries({
      queryKey: workspaceQueryKey(wsId, "logo"),
    });
    return true;
  };

  const handleFile = async (file: File) => {
    if (!supabase) return;
    const extension = EXTENSIONS[file.type];
    if (!extension) {
      toast.error("El logo tiene que ser PNG, JPG o WebP.");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("El logo no puede pesar más de 2 MB.");
      return;
    }
    setBusy(true);
    try {
      const path = `${wsId}/logo-${crypto.randomUUID()}.${extension}`;
      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(path, file, { contentType: file.type });
      if (error) {
        toast.error("No pudimos subir el logo. Probá de nuevo.");
        return;
      }
      if (await saveLogoPath(path)) toast.success("Logo actualizado.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleRemove = async () => {
    setBusy(true);
    try {
      if (await saveLogoPath(null)) toast.success("Logo quitado.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5 flex flex-wrap items-center gap-4">
      {logoUrl && (
        <img
          src={logoUrl}
          alt="Logo del lavadero"
          className="h-14 w-14 rounded-[8px] border border-[var(--borde)] object-contain"
        />
      )}
      <div className="flex-1 min-w-[200px]">
        <h2 className="text-[16px] font-semibold">Logo del lavadero</h2>
        <p className="text-[13px] text-[var(--texto-3)]">
          PNG, JPG o WebP de hasta 2 MB. Se muestra en el menú.
        </p>
      </div>
      <input
        ref={inputRef}
        type="file"
        aria-label="Archivo del logo"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />
      <Button
        type="button"
        variant="secondary"
        loading={busy}
        disabled={!isOnline}
        onClick={() => {
          inputRef.current?.click();
        }}
      >
        {logoUrl ? "Cambiar logo" : "Subir logo"}
      </Button>
      {logoUrl && (
        <Button
          type="button"
          variant="tertiary"
          disabled={!isOnline || busy}
          onClick={() => {
            void handleRemove();
          }}
        >
          Quitar
        </Button>
      )}
    </Card>
  );
}
