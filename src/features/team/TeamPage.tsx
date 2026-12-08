import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/features/auth/useAuth";
import { CreateCustomRoleDialog } from "@/features/team/CreateCustomRoleDialog";
import { CustomRolesSection } from "@/features/team/CustomRolesSection";
import { InviteDialog } from "@/features/team/InviteDialog";
import {
  PersonDialog,
  type LinkableAccount,
} from "@/features/team/PersonDialog";
import { ProductivitySection } from "@/features/team/ProductivitySection";
import {
  ACCESS_LABELS,
  buildTeamRows,
  type TeamAccess,
  type TeamEmployee,
  type TeamRow,
} from "@/features/team/team-model";
import {
  usePermission,
  useWorkspace,
} from "@/features/workspaces/useWorkspace";
import { ConfirmDialog } from "@/shared/components/ConfirmDialog";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { fetchAllPages } from "@/shared/lib/fetch-all";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { DEFAULT_TIME_ZONE } from "@/shared/lib/workspace-time";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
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

const ACCESS_VARIANT: Record<
  TeamAccess,
  "success" | "danger" | "warning" | "neutral" | "info"
> = {
  active: "success",
  linked: "success",
  suspended: "danger",
  revoked: "danger",
  invited: "warning",
  expired: "neutral",
  none: "neutral",
};

type ConfirmAction =
  | { type: "revoke_member"; id: string; label: string }
  | { type: "reactivate_member"; id: string; label: string }
  | { type: "revoke_invitation"; id: string; label: string }
  | { type: "transfer_ownership"; id: string; label: string }
  | { type: "leave_workspace" };

type PersonDialogState =
  | { mode: "new" }
  | { mode: "edit"; employee: TeamEmployee }
  | { mode: "from_member"; member_id: string; full_name: string };

export function TeamPage() {
  const { user } = useAuth();
  const {
    activeWorkspace,
    permissions,
    refreshWorkspaces,
    refreshPermissions,
  } = useWorkspace();
  const canReadEmployees = usePermission("employees.read");
  const canManageEmployees = usePermission("employees.manage");
  const canReadMembers = usePermission("members.read");
  const canInvite = usePermission("members.invite");
  const canManageMembers = usePermission("members.manage");
  const canManageRoles = usePermission("roles.manage");
  const canTransferOwnership = usePermission("workspace.ownership.transfer");
  const canReadProductivity = usePermission("productivity.read");
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const wsId = activeWorkspace?.workspace_id ?? "";
  const isOwner = Boolean(activeWorkspace?.is_owner);
  const canRead = canReadEmployees || canReadMembers;

  const [personDialog, setPersonDialog] = useState<PersonDialogState | null>(
    null,
  );
  const [inviteFor, setInviteFor] = useState<{
    employee: TeamEmployee | null;
  } | null>(null);
  const [roleDialog, setRoleDialog] = useState<{
    member_id: string;
    name: string;
    role_id: string;
  } | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(
    null,
  );
  const [lastInviteLink, setLastInviteLink] = useState<string | null>(null);
  const [customRoleOpen, setCustomRoleOpen] = useState(false);

  const teamQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "team", {
      canReadEmployees,
      canReadMembers,
    }),
    enabled: Boolean(supabase && wsId && canRead),
    queryFn: async () => {
      if (!supabase) return null;
      const [employees, members, invitations, rolesRes] = await Promise.all([
        canReadEmployees
          ? fetchAllPages((from, to) =>
              supabase
                .from("employees")
                .select(
                  "id, member_id, full_name, phone_e164, role_id, is_active",
                )
                .eq("workspace_id", wsId)
                .order("full_name", { ascending: true })
                .order("id", { ascending: true })
                .range(from, to),
            )
          : Promise.resolve([]),
        canReadMembers
          ? supabase
              .rpc("list_workspace_members", { p_workspace_id: wsId })
              .then(({ data, error }) => {
                if (error) throw error;
                return data;
              })
          : Promise.resolve([]),
        canReadMembers
          ? fetchAllPages((from, to) =>
              supabase
                .from("workspace_invitations")
                .select("id, email, role_id, status, expires_at, employee_id")
                .eq("workspace_id", wsId)
                .in("status", ["pending", "expired"])
                .order("created_at", { ascending: false })
                .order("id", { ascending: true })
                .range(from, to),
            )
          : Promise.resolve([]),
        supabase
          .from("roles")
          .select("id, workspace_id, key, name, description, is_system")
          .or(`workspace_id.is.null,workspace_id.eq.${wsId}`)
          .order("is_system", { ascending: false })
          .order("name", { ascending: true }),
      ]);
      if (rolesRes.error) throw rolesRes.error;
      return {
        employees,
        members,
        invitations,
        roles: rolesRes.data,
      };
    },
  });

  const allPermsQuery = useQuery({
    queryKey: ["catalog", "permissions"],
    enabled: Boolean(supabase && canManageRoles),
    queryFn: async () => {
      if (!supabase) return [];
      const { data, error } = await supabase
        .from("permissions")
        .select("code, module_code, description, scope")
        .order("code", { ascending: true });
      if (error) throw error;
      return data;
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["ws", wsId] });
    await refreshPermissions();
  };

  const handleRoleUpdate = async () => {
    if (!supabase || !roleDialog) return;
    const { error } = await supabase.rpc("change_member_role", {
      p_member_id: roleDialog.member_id,
      p_new_role_id: roleDialog.role_id,
    });
    if (error) {
      toast.error(mapDatabaseErrorMessage(error));
      return;
    }
    toast.success("Rol y puesto actualizados.");
    setRoleDialog(null);
    await refresh();
  };

  const executeConfirm = async () => {
    if (!supabase || !confirmAction) return;
    let error: unknown = null;

    switch (confirmAction.type) {
      case "revoke_member":
        ({ error } = await supabase.rpc("revoke_member", {
          p_member_id: confirmAction.id,
        }));
        break;
      case "reactivate_member":
        ({ error } = await supabase.rpc("reactivate_member", {
          p_member_id: confirmAction.id,
        }));
        break;
      case "revoke_invitation":
        ({ error } = await supabase.rpc("revoke_invitation", {
          p_invitation_id: confirmAction.id,
        }));
        break;
      case "transfer_ownership":
        ({ error } = await supabase.rpc("transfer_ownership", {
          p_workspace_id: wsId,
          p_target_member_id: confirmAction.id,
        }));
        break;
      case "leave_workspace":
        ({ error } = await supabase.rpc("leave_workspace", {
          p_workspace_id: wsId,
        }));
        if (!error) {
          await refreshWorkspaces();
        }
        break;
    }

    if (error) {
      toast.error(mapDatabaseErrorMessage(error));
    } else {
      toast.success("Operación aplicada.");
      await refresh();
    }
    setConfirmAction(null);
  };

  if (!canRead) {
    return (
      <Card>
        <EmptyState
          title="Acceso restringido"
          description="Tu rol no tiene permiso para ver al equipo de este espacio."
        />
      </Card>
    );
  }

  if (teamQuery.isLoading) {
    return <LoadingSkeleton rows={6} />;
  }

  if (teamQuery.isError || !teamQuery.data) {
    return (
      <ErrorState
        description="No pudimos cargar al equipo."
        onRetry={() => {
          void teamQuery.refetch();
        }}
      />
    );
  }

  const { employees, members, invitations, roles } = teamQuery.data;
  const rows = buildTeamRows(employees, members, invitations, roles);
  // El rol Propietario solo lo asigna otro Propietario; la base lo vuelve a validar
  const assignableRoles = roles.filter(
    (r) => !(r.is_system && r.key === "owner") || isOwner,
  );
  const linkedMemberIds = new Set(
    employees.flatMap((e) => (e.member_id ? [e.member_id] : [])),
  );
  const linkableAccounts: LinkableAccount[] = members
    .filter(
      (m) =>
        m.status === "active" &&
        (!linkedMemberIds.has(m.member_id) ||
          (personDialog?.mode === "edit" &&
            personDialog.employee.member_id === m.member_id)),
    )
    .map((m) => ({
      member_id: m.member_id,
      label: m.full_name.trim() || m.email,
      role_name: m.role_name,
    }));
  const actorAllowedPermissions = (allPermsQuery.data ?? []).filter((p) =>
    permissions.has(p.code),
  );
  const editingEmployee =
    personDialog?.mode === "edit" ? personDialog.employee : null;
  // Si la persona ya tiene Propietario como puesto, se conserva aunque quien edita no pueda asignarlo
  const personRoles = roles.filter(
    (r) => assignableRoles.includes(r) || r.id === editingEmployee?.role_id,
  );

  const rowActions = (row: TeamRow) => {
    const actions: React.ReactNode[] = [];
    const { employee, member, invitation } = row;
    const label = row.name;
    const isSelf = Boolean(member && member.user_id === user?.id);
    const canTouchMember =
      member !== null &&
      canManageMembers &&
      !isSelf &&
      (member.role_key !== "owner" || isOwner);

    if (employee && canManageEmployees) {
      actions.push(
        <Button
          key="edit"
          type="button"
          size="sm"
          variant="secondary"
          disabled={!isOnline}
          onClick={() => {
            setPersonDialog({ mode: "edit", employee });
          }}
        >
          Editar
        </Button>,
      );
    }
    if (!employee && member?.status === "active" && canManageEmployees) {
      actions.push(
        <Button
          key="staff"
          type="button"
          size="sm"
          variant="secondary"
          disabled={!isOnline}
          onClick={() => {
            setPersonDialog({
              mode: "from_member",
              member_id: member.member_id,
              full_name: member.full_name?.trim() ?? "",
            });
          }}
        >
          Sumar al personal
        </Button>,
      );
    }
    if (
      employee &&
      employee.is_active &&
      !employee.member_id &&
      row.access !== "invited" &&
      canInvite
    ) {
      actions.push(
        <Button
          key="invite"
          type="button"
          size="sm"
          variant="secondary"
          disabled={!isOnline}
          onClick={() => {
            setInviteFor({ employee });
          }}
        >
          Dar acceso
        </Button>,
      );
    }
    if (invitation?.status === "pending" && canManageMembers) {
      actions.push(
        <Button
          key="revoke-inv"
          type="button"
          size="sm"
          variant="secondary"
          disabled={!isOnline}
          onClick={() => {
            setConfirmAction({
              type: "revoke_invitation",
              id: invitation.id,
              label: invitation.email,
            });
          }}
        >
          Revocar invitación
        </Button>,
      );
    }
    if (member && canTouchMember) {
      if (member.status === "active") {
        actions.push(
          <Button
            key="role"
            type="button"
            size="sm"
            variant="secondary"
            disabled={!isOnline}
            onClick={() => {
              setRoleDialog({
                member_id: member.member_id,
                name: label,
                role_id: member.role_id,
              });
            }}
          >
            Cambiar rol
          </Button>,
        );
      }
      if (
        canTransferOwnership &&
        member.status === "active" &&
        member.role_key !== "owner"
      ) {
        actions.push(
          <Button
            key="transfer"
            type="button"
            size="sm"
            variant="secondary"
            disabled={!isOnline}
            onClick={() => {
              setConfirmAction({
                type: "transfer_ownership",
                id: member.member_id,
                label,
              });
            }}
          >
            Transferir propiedad
          </Button>,
        );
      }
      actions.push(
        member.status === "active" ? (
          <Button
            key="revoke"
            type="button"
            size="sm"
            variant="destructive"
            disabled={!isOnline}
            onClick={() => {
              setConfirmAction({
                type: "revoke_member",
                id: member.member_id,
                label,
              });
            }}
          >
            Revocar acceso
          </Button>
        ) : (
          <Button
            key="reactivate"
            type="button"
            size="sm"
            variant="secondary"
            disabled={!isOnline}
            onClick={() => {
              setConfirmAction({
                type: "reactivate_member",
                id: member.member_id,
                label,
              });
            }}
          >
            Reactivar acceso
          </Button>
        ),
      );
    }
    return actions;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">Equipo</h1>
          <p className="text-[14px] text-[var(--texto-3)]">
            Quienes trabajan en el lavadero, su puesto y su acceso al sistema.
            El puesto de cada persona es su rol.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageEmployees && (
            <Button
              type="button"
              variant="secondary"
              data-tour="employees-new"
              disabled={!isOnline}
              onClick={() => {
                setPersonDialog({ mode: "new" });
              }}
            >
              Nueva persona
            </Button>
          )}
          {canInvite && (
            <Button
              type="button"
              data-tour="members-invite"
              disabled={!isOnline}
              onClick={() => {
                setInviteFor({ employee: null });
              }}
            >
              Invitar
            </Button>
          )}
        </div>
      </div>

      {lastInviteLink && (
        <Alert variant="success">
          <span className="text-[13px]">
            Enlace generado:{" "}
            <code className="font-mono-data break-all">{lastInviteLink}</code>
          </span>
        </Alert>
      )}

      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[16px] font-semibold">
            Personas ({rows.length})
          </h2>
          {canReadMembers && (
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              disabled={!isOnline}
              onClick={() => {
                setConfirmAction({ type: "leave_workspace" });
              }}
            >
              Abandonar espacio
            </Button>
          )}
        </div>

        {rows.length === 0 ? (
          <EmptyState
            title="Todavía no hay nadie cargado"
            description="Sumá a quienes trabajan en el lavadero para asignarles trabajos y, si lo necesitan, darles acceso."
            actionLabel={canManageEmployees ? "Nueva persona" : undefined}
            onAction={
              canManageEmployees
                ? () => {
                    setPersonDialog({ mode: "new" });
                  }
                : undefined
            }
          />
        ) : (
          <ul className="divide-y divide-[var(--borde)]">
            {rows.map((row) => {
              const actions = rowActions(row);
              const isSelf = row.member?.user_id === user?.id;
              const contact = [
                row.member?.email ?? row.invitation?.email,
                row.employee?.phone_e164,
              ].filter(Boolean);
              return (
                <li
                  key={row.key}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-[14px] break-words">
                        {row.name}
                      </span>
                      <Badge variant="accent">{row.roleName}</Badge>
                      <Badge variant={ACCESS_VARIANT[row.access]}>
                        {ACCESS_LABELS[row.access]}
                      </Badge>
                      {row.employee && !row.employee.is_active && (
                        <Badge variant="neutral">Inactiva</Badge>
                      )}
                      {!row.employee && row.member && (
                        <Badge variant="neutral">Fuera del personal</Badge>
                      )}
                      {isSelf && <Badge variant="info">Tu sesión</Badge>}
                    </div>
                    {contact.length > 0 && (
                      <div className="text-[12px] font-mono-data text-[var(--texto-3)] break-all">
                        {contact.join(" · ")}
                      </div>
                    )}
                    {row.invitation && row.access !== "none" && (
                      <div className="text-[12px] text-[var(--texto-3)]">
                        {row.invitation.status === "pending"
                          ? "Invitación vence"
                          : "Invitación venció"}
                        :{" "}
                        {new Date(row.invitation.expires_at).toLocaleString(
                          "es-AR",
                          {
                            timeZone:
                              activeWorkspace?.timezone ?? DEFAULT_TIME_ZONE,
                          },
                        )}
                      </div>
                    )}
                  </div>
                  {actions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      {actions}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {canManageRoles && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-semibold">Roles y permisos</h2>
              <p className="text-[13px] text-[var(--texto-3)]">
                Cada rol es también un puesto. Los roles de sistema no se
                modifican.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={!isOnline}
              onClick={() => {
                setCustomRoleOpen(true);
              }}
            >
              Nuevo rol personalizado
            </Button>
          </div>
          <CustomRolesSection
            wsId={wsId}
            roles={roles.filter((r) => !r.is_system)}
            allowedPermissions={actorAllowedPermissions}
            onSaved={refresh}
          />
        </div>
      )}

      {canReadProductivity && (
        <ProductivitySection
          wsId={wsId}
          timeZone={activeWorkspace?.timezone ?? DEFAULT_TIME_ZONE}
        />
      )}

      {personDialog && (
        <PersonDialog
          key={
            personDialog.mode === "edit"
              ? personDialog.employee.id
              : personDialog.mode === "from_member"
                ? personDialog.member_id
                : "new"
          }
          open
          onOpenChange={(open) => {
            if (!open) setPersonDialog(null);
          }}
          wsId={wsId}
          editing={editingEmployee}
          presetMember={
            personDialog.mode === "from_member"
              ? {
                  member_id: personDialog.member_id,
                  full_name: personDialog.full_name,
                }
              : null
          }
          roles={personRoles}
          linkableAccounts={linkableAccounts}
          onSaved={refresh}
        />
      )}

      {inviteFor && (
        <InviteDialog
          key={inviteFor.employee?.id ?? "new"}
          open
          onOpenChange={(open) => {
            if (!open) setInviteFor(null);
          }}
          wsId={wsId}
          employee={inviteFor.employee}
          roles={assignableRoles}
          canCreateStaff={canManageEmployees}
          onSent={async (link) => {
            setLastInviteLink(link);
            await refresh();
          }}
        />
      )}

      <Dialog
        open={Boolean(roleDialog)}
        onOpenChange={(open) => {
          if (!open) setRoleDialog(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cambiar rol</DialogTitle>
            <DialogDescription>
              {roleDialog?.name}: el rol define sus permisos y su puesto.
            </DialogDescription>
          </DialogHeader>
          <select
            aria-label="Nuevo rol"
            value={roleDialog?.role_id ?? ""}
            onChange={(e) => {
              const roleId = e.target.value;
              setRoleDialog((d) => (d ? { ...d, role_id: roleId } : d));
            }}
            className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
          >
            {assignableRoles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setRoleDialog(null);
              }}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!isOnline || !roleDialog?.role_id}
              onClick={() => {
                void handleRoleUpdate();
              }}
            >
              Guardar rol
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {canManageRoles && (
        <CreateCustomRoleDialog
          open={customRoleOpen}
          onOpenChange={setCustomRoleOpen}
          wsId={wsId}
          allowedPermissions={actorAllowedPermissions}
          onSaved={refresh}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onOpenChange={(open) => {
          if (!open) setConfirmAction(null);
        }}
        title={
          confirmAction?.type === "leave_workspace"
            ? "Abandonar espacio de trabajo"
            : confirmAction?.type === "transfer_ownership"
              ? "Transferir propiedad del espacio"
              : "Confirmar acción sobre el acceso"
        }
        description={
          confirmAction?.type === "leave_workspace"
            ? "Dejarás de tener acceso a este lavadero. Si sos el último Propietario activo, la base bloqueará la operación."
            : confirmAction?.type === "transfer_ownership"
              ? `Transferirás la propiedad principal a ${confirmAction.label} y tu rol pasará a Administrador.`
              : `¿Confirmás continuar sobre ${confirmAction && "label" in confirmAction ? confirmAction.label : ""}?`
        }
        confirmLabel="Confirmar"
        destructive={
          confirmAction?.type === "revoke_member" ||
          confirmAction?.type === "leave_workspace"
        }
        onConfirm={() => {
          void executeConfirm();
        }}
      />
    </div>
  );
}
