import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";

interface CustomRole {
  id: string;
  name: string;
  description: string | null;
}

interface PermissionOption {
  code: string;
  description: string;
}

function RolePermissionsForm({
  role,
  currentCodes,
  allowed,
  onClose,
  onSaved,
}: {
  role: CustomRole;
  currentCodes: string[];
  allowed: PermissionOption[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const supabase = getSupabaseClient();
  const isOnline = useOnlineStatus();
  const [selected, setSelected] = useState(() => new Set(currentCodes));
  const [busy, setBusy] = useState(false);

  // La base no deja otorgar permisos que quien edita no tiene
  const allowedCodes = new Set(allowed.map((p) => p.code));
  const beyondActor = currentCodes.filter((c) => !allowedCodes.has(c));

  const handleSave = async () => {
    if (!supabase) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("update_custom_role_permissions", {
        p_role_id: role.id,
        p_permission_codes: [...selected],
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Permisos del rol actualizados.");
      await onSaved();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="px-6 py-4 space-y-3">
        {beyondActor.length > 0 && (
          <Alert variant="warning">
            Este rol tiene permisos que vos no tenés. Pedile a quien los tenga
            que lo edite.
          </Alert>
        )}
        <div className="max-h-[50vh] overflow-y-auto border border-[var(--borde)] rounded-[8px] p-2 space-y-1">
          {allowed.map((p) => (
            <label
              key={p.code}
              className="flex items-start gap-2 text-[12px] cursor-pointer py-0.5"
            >
              <input
                type="checkbox"
                checked={selected.has(p.code)}
                onChange={(e) => {
                  const next = new Set(selected);
                  if (e.target.checked) next.add(p.code);
                  else next.delete(p.code);
                  setSelected(next);
                }}
              />
              <span>
                <code className="font-mono-data">{p.code}</code> —{" "}
                {p.description}
              </span>
            </label>
          ))}
        </div>
      </div>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancelar
        </Button>
        <Button
          type="button"
          loading={busy}
          disabled={!isOnline || selected.size === 0 || beyondActor.length > 0}
          onClick={() => {
            void handleSave();
          }}
        >
          Guardar permisos
        </Button>
      </DialogFooter>
    </>
  );
}

/** Edición de los permisos de roles personalizados (FR-PLT-10). */
export function CustomRolesSection({
  wsId,
  roles,
  allowedPermissions,
  onSaved,
}: {
  wsId: string;
  roles: CustomRole[];
  allowedPermissions: PermissionOption[];
  onSaved: () => Promise<void>;
}) {
  const supabase = getSupabaseClient();
  const isOnline = useOnlineStatus();
  const [editing, setEditing] = useState<CustomRole | null>(null);

  const permsQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "role-permissions", editing?.id),
    enabled: Boolean(supabase && editing),
    queryFn: async () => {
      if (!supabase || !editing) return [];
      const { data, error } = await supabase
        .from("role_permissions")
        .select("permission_code")
        .eq("role_id", editing.id);
      if (error) throw error;
      return data.map((r) => r.permission_code);
    },
  });

  if (roles.length === 0) return null;

  return (
    <Card className="p-5 space-y-3">
      <h2 className="text-[16px] font-semibold">Roles personalizados</h2>
      <div className="divide-y divide-[var(--borde)]">
        {roles.map((r) => (
          <div
            key={r.id}
            className="py-2.5 flex items-center justify-between gap-3"
          >
            <div>
              <div className="text-[14px] font-medium">{r.name}</div>
              {r.description && (
                <div className="text-[12px] text-[var(--texto-3)]">
                  {r.description}
                </div>
              )}
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={!isOnline}
              onClick={() => {
                setEditing(r);
              }}
            >
              Editar permisos
            </Button>
          </div>
        ))}
      </div>

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className="max-w-[560px]">
          <DialogHeader>
            <DialogTitle>Permisos de {editing?.name}</DialogTitle>
            <DialogDescription>
              El cambio alcanza a todas las personas que tienen este rol.
            </DialogDescription>
          </DialogHeader>
          {permsQuery.isError ? (
            <ErrorState
              description="No pudimos cargar los permisos del rol."
              onRetry={() => {
                void permsQuery.refetch();
              }}
            />
          ) : editing && permsQuery.data && !permsQuery.isFetching ? (
            <RolePermissionsForm
              key={editing.id}
              role={editing}
              currentCodes={permsQuery.data}
              allowed={allowedPermissions}
              onClose={() => {
                setEditing(null);
              }}
              onSaved={onSaved}
            />
          ) : (
            <LoadingSkeleton rows={4} />
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
