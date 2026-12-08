import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import {
  inviteMemberSchema,
  type InviteMemberValues,
} from "@/features/team/schemas";
import type { TeamEmployee, TeamRole } from "@/features/team/team-model";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { Button } from "@/shared/ui/button";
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

interface InviteResponse {
  ok?: boolean;
  error?: string;
  invite_path?: string;
  existing_user?: boolean;
}

/**
 * Da acceso a una persona. Con `employee` invita a una ficha ya cargada y propone su puesto como
 * rol; sin ella crea, si se pide y se puede, la ficha de personal junto con la invitación.
 */
export function InviteDialog({
  open,
  onOpenChange,
  wsId,
  employee,
  roles,
  canCreateStaff,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  wsId: string;
  employee: TeamEmployee | null;
  roles: readonly TeamRole[];
  canCreateStaff: boolean;
  onSent: (inviteLink: string | null) => Promise<void>;
}) {
  const isOnline = useOnlineStatus();
  const supabase = getSupabaseClient();
  const proposedRole =
    employee && roles.some((r) => r.id === employee.role_id)
      ? employee.role_id
      : "";

  const form = useForm<InviteMemberValues>({
    resolver: zodResolver(inviteMemberSchema),
    defaultValues: {
      fullName: "",
      email: "",
      roleId: proposedRole,
      addToStaff: !employee && canCreateStaff,
    },
  });
  const addToStaff = useWatch({ control: form.control, name: "addToStaff" });

  const onSubmit = form.handleSubmit(async (values) => {
    if (!supabase) return;

    let employeeId = employee?.id ?? null;
    if (!employee && values.addToStaff) {
      const { data, error } = await supabase
        .from("employees")
        .insert({
          workspace_id: wsId,
          full_name: values.fullName,
          role_id: values.roleId,
        })
        .select("id")
        .single();
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      employeeId = data.id;
    }

    const res = await supabase.functions.invoke<InviteResponse>(
      "boxik-invite-user",
      {
        body: {
          action: "workspace_invite",
          workspace_id: wsId,
          email: values.email.trim().toLowerCase(),
          role_id: values.roleId,
          employee_id: employeeId,
          app_origin: window.location.origin,
        },
      },
    );

    if (Boolean(res.error) || !res.data?.ok) {
      const reason = res.data?.error
        ? mapDatabaseErrorMessage({ message: res.data.error })
        : "No pudimos enviar la invitación.";
      toast.error(
        !employee && employeeId
          ? `La persona quedó cargada, pero sin acceso. ${reason}`
          : reason,
      );
      if (!employee && employeeId) {
        await onSent(null);
        onOpenChange(false);
      }
      return;
    }

    toast.success(
      res.data.existing_user
        ? "Invitación creada: la persona ya tenía cuenta en Boxik."
        : "Invitación enviada.",
    );
    await onSent(
      res.data.invite_path
        ? `${window.location.origin}${res.data.invite_path}`
        : null,
    );
    onOpenChange(false);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {employee
              ? `Dar acceso a ${employee.full_name}`
              : "Invitar persona"}
          </DialogTitle>
          <DialogDescription>
            El rol queda fijado en la invitación y pasa a ser su puesto. Si la
            persona ya tiene cuenta en Boxik, suma este espacio sin perder los
            anteriores.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            void onSubmit(e);
          }}
          className="space-y-4"
          noValidate
        >
          {!employee && canCreateStaff && (
            <label className="flex items-start gap-2 text-[14px] cursor-pointer">
              <input
                type="checkbox"
                className="mt-1"
                {...form.register("addToStaff")}
              />
              <span>
                Sumarla también al personal
                <span className="block text-[12px] text-[var(--texto-3)]">
                  Para asignarle trabajos y medir su productividad.
                </span>
              </span>
            </label>
          )}

          {!employee && addToStaff && (
            <FormField
              label="Nombre y apellido"
              htmlFor="inv-name"
              error={form.formState.errors.fullName?.message}
              required
            >
              <Input
                id="inv-name"
                placeholder="Tomás Gómez"
                {...form.register("fullName")}
              />
            </FormField>
          )}

          <FormField
            label="Correo electrónico"
            htmlFor="inv-email"
            error={form.formState.errors.email?.message}
            required
          >
            <Input
              id="inv-email"
              type="email"
              placeholder="persona@lavadero.com"
              {...form.register("email")}
            />
          </FormField>

          <FormField
            label="Rol y puesto"
            htmlFor="inv-role"
            error={form.formState.errors.roleId?.message}
            required
          >
            <select
              id="inv-role"
              className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
              {...form.register("roleId")}
            >
              <option value="">Seleccioná un rol…</option>
              {roles.map((r) => (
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
                onOpenChange(false);
              }}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={!isOnline}
              loading={form.formState.isSubmitting}
            >
              Enviar invitación
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
