import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useAuth } from "@/features/auth/useAuth";
import { CustomRolesSection } from "@/features/members/CustomRolesSection";
import {
  customRoleSchema,
  inviteMemberSchema,
  type CustomRoleValues,
  type InviteMemberValues,
} from "@/features/members/schemas";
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
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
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
import { FormField } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

const INVITATION_LABELS: Record<string, string> = {
  pending: "Pendiente",
  expired: "Vencida",
  revoked: "Revocada",
};

export function MembersPage() {
  const { user, session } = useAuth();
  const {
    activeWorkspace,
    permissions,
    refreshWorkspaces,
    refreshPermissions,
  } = useWorkspace();
  const canRead = usePermission("members.read");
  const canInvite = usePermission("members.invite");
  const canManage = usePermission("members.manage");
  const canManageRoles = usePermission("roles.manage");
  const canTransferOwnership = usePermission("workspace.ownership.transfer");
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();

  const [inviteOpen, setInviteOpen] = useState(false);
  const [roleDialogMember, setRoleDialogMember] = useState<{
    member_id: string;
    full_name: string;
    role_id: string;
  } | null>(null);
  const [selectedNewRoleId, setSelectedNewRoleId] = useState("");
  const [confirmAction, setConfirmAction] = useState<
    | { type: "revoke_member"; id: string; label: string }
    | { type: "reactivate_member"; id: string; label: string }
    | { type: "revoke_invitation"; id: string; label: string }
    | { type: "transfer_ownership"; id: string; label: string }
    | { type: "leave_workspace" }
    | null
  >(null);
  const [lastInviteLink, setLastInviteLink] = useState<string | null>(null);
  const [customRoleOpen, setCustomRoleOpen] = useState(false);

  const wsId = activeWorkspace?.workspace_id ?? "";

  const membersQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "members"),
    enabled: Boolean(supabase && wsId && canRead),
    queryFn: async () => {
      if (!supabase) return [];
      const { data, error } = await supabase.rpc("list_workspace_members", {
        p_workspace_id: wsId,
      });
      if (error) throw error;
      return data;
    },
  });

  const invitationsQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "invitations"),
    enabled: Boolean(supabase && wsId && canRead),
    queryFn: async () => {
      if (!supabase) return [];
      const { data, error } = await supabase
        .from("workspace_invitations")
        .select(
          "id, workspace_id, email, role_id, status, expires_at, created_at",
        )
        .eq("workspace_id", wsId)
        .in("status", ["pending", "expired", "revoked"])
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const rolesQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "roles"),
    enabled: Boolean(supabase && wsId && canRead),
    queryFn: async () => {
      if (!supabase) return [];
      const { data, error } = await supabase
        .from("roles")
        .select("id, workspace_id, key, name, description, is_system")
        .or(`workspace_id.is.null,workspace_id.eq.${wsId}`)
        .order("is_system", { ascending: false })
        .order("name", { ascending: true });
      if (error) throw error;
      return data;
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

  const assignableRoles = (rolesQuery.data ?? []).filter((r) => {
    if (r.is_system && r.key === "owner") {
      return Boolean(activeWorkspace?.is_owner);
    }
    return true;
  });

  const inviteForm = useForm<InviteMemberValues>({
    resolver: zodResolver(inviteMemberSchema),
    defaultValues: { email: "", roleId: "" },
  });

  const customRoleForm = useForm<CustomRoleValues>({
    resolver: zodResolver(customRoleSchema),
    defaultValues: {
      key: "",
      name: "",
      description: "",
      permissionCodes: ["workspace.read"],
    },
  });

  const invalidateMembers = async () => {
    await queryClient.invalidateQueries({ queryKey: ["ws", wsId] });
    await refreshPermissions();
  };

  const handleInviteSubmit = inviteForm.handleSubmit(async (values) => {
    if (!supabase || !session) return;
    setLastInviteLink(null);
    const res = await supabase.functions.invoke<{
      ok?: boolean;
      error?: string;
      invite_path?: string;
      existing_user?: boolean;
    }>("boxik-invite-user", {
      body: {
        action: "workspace_invite",
        workspace_id: wsId,
        email: values.email.trim().toLowerCase(),
        role_id: values.roleId,
        app_origin: window.location.origin,
      },
    });

    if (Boolean(res.error) || !res.data?.ok) {
      toast.error(
        res.data?.error
          ? mapDatabaseErrorMessage({ message: res.data.error })
          : "No pudimos enviar la invitación.",
      );
      return;
    }

    if (res.data.invite_path) {
      setLastInviteLink(`${window.location.origin}${res.data.invite_path}`);
    }
    toast.success(
      res.data.existing_user
        ? "Invitación creada para usuario existente (revisá Mailpit)."
        : "Invitación enviada correctamente (revisá Mailpit).",
    );
    inviteForm.reset();
    setInviteOpen(false);
    await invalidateMembers();
  });

  const handleRoleUpdate = async () => {
    if (!supabase || !roleDialogMember || !selectedNewRoleId) return;
    const { error } = await supabase.rpc("change_member_role", {
      p_member_id: roleDialogMember.member_id,
      p_new_role_id: selectedNewRoleId,
    });
    if (error) {
      toast.error(mapDatabaseErrorMessage(error));
      return;
    }
    toast.success("Rol actualizado.");
    setRoleDialogMember(null);
    await invalidateMembers();
  };

  const handleCreateCustomRole = customRoleForm.handleSubmit(async (values) => {
    if (!supabase) return;
    const { error } = await supabase.rpc("create_custom_role", {
      p_workspace_id: wsId,
      p_key: values.key,
      p_name: values.name,
      p_description: values.description,
      p_permission_codes: values.permissionCodes,
    });
    if (error) {
      toast.error(mapDatabaseErrorMessage(error));
      return;
    }
    toast.success(`Rol personalizado "${values.name}" creado.`);
    customRoleForm.reset({
      key: "",
      name: "",
      description: "",
      permissionCodes: ["workspace.read"],
    });
    setCustomRoleOpen(false);
    await invalidateMembers();
  });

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
      await invalidateMembers();
    }
    setConfirmAction(null);
  };

  if (!canRead) {
    return (
      <Card>
        <EmptyState
          title="Acceso restringido"
          description="Tu rol actual no tiene el permiso members.read para administrar integrantes en este espacio."
        />
      </Card>
    );
  }

  if (membersQuery.isLoading || rolesQuery.isLoading) {
    return <LoadingSkeleton rows={6} />;
  }

  if (membersQuery.isError) {
    return (
      <ErrorState
        description="No pudimos cargar los integrantes del espacio."
        onRetry={() => {
          void membersQuery.refetch();
        }}
      />
    );
  }

  const members = membersQuery.data ?? [];
  const invitations = invitationsQuery.data ?? [];
  const roles = rolesQuery.data ?? [];
  const actorAllowedPermissions = (allPermsQuery.data ?? []).filter((p) =>
    permissions.has(p.code),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">
            Equipo y roles
          </h1>
          <p className="text-[14px] text-[var(--texto-3)]">
            Gestión de membresías, invitaciones por correo y roles de este
            espacio.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageRoles && (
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
          )}
          {canInvite && (
            <Button
              type="button"
              data-tour="members-invite"
              disabled={!isOnline}
              onClick={() => {
                setInviteOpen(true);
              }}
            >
              Invitar integrante
            </Button>
          )}
        </div>
      </div>

      {lastInviteLink && (
        <Alert variant="success">
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <span className="text-[13px]">
              Enlace generado:{" "}
              <code className="font-mono-data break-all">{lastInviteLink}</code>
            </span>
          </div>
        </Alert>
      )}

      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[16px] font-semibold">
            Integrantes ({members.length})
          </h2>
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
        </div>

        <div className="divide-y divide-[var(--borde)]">
          {members.map((m) => {
            const isSelf = m.user_id === user?.id;
            const canTouchMember =
              canManage &&
              !isSelf &&
              (m.role_key !== "owner" || Boolean(activeWorkspace?.is_owner));

            return (
              <div
                key={m.member_id}
                className="py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-[14px]">
                      {m.full_name || m.email}
                    </span>
                    <Badge variant="neutral">{m.role_name}</Badge>
                    <Badge
                      variant={m.status === "active" ? "success" : "danger"}
                    >
                      {m.status === "active" ? "Activo" : "Revocado"}
                    </Badge>
                    {isSelf && <Badge variant="info">Tu sesión</Badge>}
                  </div>
                  <div className="text-[12px] font-mono-data text-[var(--texto-3)]">
                    {m.email}
                  </div>
                </div>

                {canTouchMember && (
                  <div className="flex flex-wrap items-center gap-2">
                    {m.status === "active" && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={!isOnline}
                        onClick={() => {
                          setSelectedNewRoleId(m.role_id);
                          setRoleDialogMember({
                            member_id: m.member_id,
                            full_name: m.full_name || m.email,
                            role_id: m.role_id,
                          });
                        }}
                      >
                        Cambiar rol
                      </Button>
                    )}

                    {canTransferOwnership &&
                      m.status === "active" &&
                      m.role_key !== "owner" && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={!isOnline}
                          onClick={() => {
                            setConfirmAction({
                              type: "transfer_ownership",
                              id: m.member_id,
                              label: m.full_name || m.email,
                            });
                          }}
                        >
                          Transferir propiedad
                        </Button>
                      )}

                    {m.status === "active" ? (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={!isOnline}
                        onClick={() => {
                          setConfirmAction({
                            type: "revoke_member",
                            id: m.member_id,
                            label: m.full_name || m.email,
                          });
                        }}
                      >
                        Revocar acceso
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={!isOnline}
                        onClick={() => {
                          setConfirmAction({
                            type: "reactivate_member",
                            id: m.member_id,
                            label: m.full_name || m.email,
                          });
                        }}
                      >
                        Reactivar
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <Card className="p-5 space-y-4">
        <h2 className="text-[16px] font-semibold">
          Invitaciones ({invitations.length})
        </h2>
        {invitations.length === 0 ? (
          <p className="text-[13px] text-[var(--texto-3)]">
            No hay invitaciones pendientes o históricas recientes en este
            espacio.
          </p>
        ) : (
          <div className="divide-y divide-[var(--borde)]">
            {invitations.map((inv) => {
              const role = roles.find((r) => r.id === inv.role_id);
              return (
                <div
                  key={inv.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono-data text-[13px]">
                        {inv.email}
                      </span>
                      <Badge variant="neutral">
                        {role?.name ?? "Rol asignado"}
                      </Badge>
                      <Badge
                        variant={
                          inv.status === "pending" ? "warning" : "neutral"
                        }
                      >
                        {INVITATION_LABELS[inv.status] ?? inv.status}
                      </Badge>
                    </div>
                    <div className="text-[12px] text-[var(--texto-3)]">
                      Vence: {new Date(inv.expires_at).toLocaleString("es-AR")}
                    </div>
                  </div>
                  {canManage && inv.status === "pending" && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={!isOnline}
                      onClick={() => {
                        setConfirmAction({
                          type: "revoke_invitation",
                          id: inv.id,
                          label: inv.email,
                        });
                      }}
                    >
                      Revocar invitación
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {canManageRoles && (
        <CustomRolesSection
          wsId={wsId}
          roles={roles.filter((r) => !r.is_system)}
          allowedPermissions={actorAllowedPermissions}
          onSaved={invalidateMembers}
        />
      )}

      {/* Dialog Invitar */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invitar integrante</DialogTitle>
            <DialogDescription>
              El rol queda fijado en la invitación. Si la persona ya tiene
              cuenta en Boxik, sumará este espacio sin perder los anteriores.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              void handleInviteSubmit(e);
            }}
            className="space-y-4"
            noValidate
          >
            <FormField
              label="Correo electrónico"
              htmlFor="inv-email"
              error={inviteForm.formState.errors.email?.message}
              required
            >
              <Input
                id="inv-email"
                type="email"
                placeholder="persona@lavadero.com"
                {...inviteForm.register("email")}
              />
            </FormField>

            <FormField
              label="Rol asignado"
              htmlFor="inv-role"
              error={inviteForm.formState.errors.roleId?.message}
              required
            >
              <select
                id="inv-role"
                className="w-full h-10 rounded-[8px] border border-[var(--borde)] bg-[var(--superficie)] px-3 text-[14px]"
                {...inviteForm.register("roleId")}
              >
                <option value="">Seleccioná un rol…</option>
                {assignableRoles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.is_system ? "sistema" : "personalizado"})
                  </option>
                ))}
              </select>
            </FormField>

            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setInviteOpen(false);
                }}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={!isOnline || inviteForm.formState.isSubmitting}
              >
                {inviteForm.formState.isSubmitting
                  ? "Enviando…"
                  : "Enviar invitación"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Cambiar Rol */}
      <Dialog
        open={Boolean(roleDialogMember)}
        onOpenChange={(open) => {
          if (!open) setRoleDialogMember(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cambiar rol</DialogTitle>
            <DialogDescription>
              Integrante: {roleDialogMember?.full_name}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <select
              aria-label="Nuevo rol"
              value={selectedNewRoleId}
              onChange={(e) => {
                setSelectedNewRoleId(e.target.value);
              }}
              className="w-full h-10 rounded-[8px] border border-[var(--borde)] bg-[var(--superficie)] px-3 text-[14px]"
            >
              {assignableRoles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setRoleDialogMember(null);
              }}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!isOnline || !selectedNewRoleId}
              onClick={() => {
                void handleRoleUpdate();
              }}
            >
              Guardar rol
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Rol Personalizado */}
      <Dialog open={customRoleOpen} onOpenChange={setCustomRoleOpen}>
        <DialogContent className="max-w-[560px]">
          <DialogHeader>
            <DialogTitle>Crear rol personalizado</DialogTitle>
            <DialogDescription>
              Solo podés incluir permisos que tu rol actual posee en este
              espacio.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              void handleCreateCustomRole(e);
            }}
            className="space-y-3"
            noValidate
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <FormField
                label="Identificador (key)"
                htmlFor="cr-key"
                error={customRoleForm.formState.errors.key?.message}
                required
              >
                <Input
                  id="cr-key"
                  placeholder="encargado_turno"
                  {...customRoleForm.register("key")}
                />
              </FormField>
              <FormField
                label="Nombre visible"
                htmlFor="cr-name"
                error={customRoleForm.formState.errors.name?.message}
                required
              >
                <Input
                  id="cr-name"
                  placeholder="Encargado de turno"
                  {...customRoleForm.register("name")}
                />
              </FormField>
            </div>
            <FormField
              label="Descripción"
              htmlFor="cr-desc"
              error={customRoleForm.formState.errors.description?.message}
            >
              <Input id="cr-desc" {...customRoleForm.register("description")} />
            </FormField>
            <div className="space-y-1.5">
              <div className="text-[13px] font-medium">Permisos incluidos</div>
              <div className="max-h-48 overflow-y-auto border border-[var(--borde)] rounded-[8px] p-2 space-y-1">
                {actorAllowedPermissions.map((p) => (
                  <label
                    key={p.code}
                    className="flex items-start gap-2 text-[12px] cursor-pointer py-0.5"
                  >
                    <input
                      type="checkbox"
                      value={p.code}
                      {...customRoleForm.register("permissionCodes")}
                    />
                    <span>
                      <code className="font-mono-data">{p.code}</code> —{" "}
                      {p.description}
                    </span>
                  </label>
                ))}
              </div>
              {customRoleForm.formState.errors.permissionCodes?.message && (
                <p className="text-[12px] text-[var(--peligro)]">
                  {customRoleForm.formState.errors.permissionCodes.message}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setCustomRoleOpen(false);
                }}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={!isOnline || customRoleForm.formState.isSubmitting}
              >
                Crear rol
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
              : "Confirmar acción de membresía"
        }
        description={
          confirmAction?.type === "leave_workspace"
            ? "Dejarás de tener acceso operativo a este lavadero. Si sos el último Propietario activo, la base bloqueará la operación."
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
