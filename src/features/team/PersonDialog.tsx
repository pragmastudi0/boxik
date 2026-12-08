import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { personSchema, type PersonValues } from "@/features/team/schemas";
import type { TeamEmployee, TeamRole } from "@/features/team/team-model";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { normalizePhoneToE164 } from "@/shared/lib/phone";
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

const SELECT_CLASS =
  "w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]";

export interface LinkableAccount {
  member_id: string;
  label: string;
  role_name: string;
}

/**
 * Alta y edición de la ficha de una persona. El puesto es un rol: si la ficha está vinculada a una
 * cuenta, la base le impone el rol de esa cuenta y el selector queda bloqueado.
 */
export function PersonDialog({
  open,
  onOpenChange,
  wsId,
  editing,
  presetMember,
  roles,
  linkableAccounts,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  wsId: string;
  editing: TeamEmployee | null;
  /** Cuenta sin ficha que se suma al personal. */
  presetMember: { member_id: string; full_name: string } | null;
  roles: readonly TeamRole[];
  /** Cuentas activas sin ficha; vacío si quien edita no puede ver las cuentas. */
  linkableAccounts: readonly LinkableAccount[];
  onSaved: () => Promise<void>;
}) {
  const isOnline = useOnlineStatus();
  const supabase = getSupabaseClient();
  const defaultRole =
    roles.find((r) => r.is_system && r.key === "operator")?.id ?? "";

  const form = useForm<PersonValues>({
    resolver: zodResolver(personSchema),
    defaultValues: {
      fullName: editing?.full_name ?? presetMember?.full_name ?? "",
      phone: editing?.phone_e164 ?? "",
      roleId: editing?.role_id ?? defaultRole,
      memberId: editing?.member_id ?? presetMember?.member_id ?? "",
      isActive: editing?.is_active ?? true,
    },
  });

  const memberId = useWatch({ control: form.control, name: "memberId" });
  const linked = memberId !== "";
  // Al editar sin ver las cuentas se conserva el vínculo existente sin mostrarlo
  const accountOptions = linkableAccounts.filter(
    (a) => a.member_id !== editing?.member_id,
  );
  const currentAccount = linkableAccounts.find(
    (a) => a.member_id === editing?.member_id,
  );
  const showAccountSelect =
    !presetMember && (accountOptions.length > 0 || currentAccount);

  const onSubmit = form.handleSubmit(async (values) => {
    if (!supabase || !wsId) return;

    let phoneE164: string | null = null;
    if (values.phone.trim() !== "") {
      const p = normalizePhoneToE164(values.phone, "AR");
      if (!p.valid || !p.e164) {
        form.setError("phone", { message: p.error ?? "Teléfono inválido." });
        return;
      }
      phoneE164 = p.e164;
    }

    const fields = {
      full_name: values.fullName.trim(),
      phone_e164: phoneE164,
      role_id: values.roleId,
      member_id: values.memberId || null,
      is_active: values.isActive,
    };

    const { error } = editing
      ? await supabase
          .from("employees")
          .update(fields)
          .eq("id", editing.id)
          .eq("workspace_id", wsId)
      : await supabase
          .from("employees")
          .insert({ workspace_id: wsId, ...fields });

    if (error) {
      toast.error(mapDatabaseErrorMessage(error));
      return;
    }
    toast.success(editing ? "Persona actualizada." : "Persona agregada.");
    await onSaved();
    onOpenChange(false);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {editing
              ? "Editar persona"
              : presetMember
                ? "Sumar al personal"
                : "Nueva persona"}
          </DialogTitle>
          <DialogDescription>
            El puesto es el rol de la persona. Si tiene cuenta, se cambia con
            «Cambiar rol».
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            void onSubmit(e);
          }}
          className="px-6 py-4 space-y-4"
          noValidate
        >
          <FormField
            label="Nombre y apellido"
            htmlFor="person-name"
            error={form.formState.errors.fullName?.message}
            required
          >
            <Input
              id="person-name"
              placeholder="Tomás Gómez"
              {...form.register("fullName")}
            />
          </FormField>

          <FormField
            label="Puesto"
            htmlFor="person-role"
            error={form.formState.errors.roleId?.message}
            hint={
              linked
                ? "Sigue el rol de su cuenta."
                : "Se propone como rol cuando le des acceso."
            }
            required
          >
            {linked ? (
              <Input
                id="person-role"
                readOnly
                value={
                  linkableAccounts.find((a) => a.member_id === memberId)
                    ?.role_name ??
                  roles.find((r) => r.id === form.getValues("roleId"))?.name ??
                  "Rol de la cuenta"
                }
              />
            ) : (
              <select
                id="person-role"
                className={SELECT_CLASS}
                {...form.register("roleId")}
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
          </FormField>

          <FormField
            label="Teléfono"
            htmlFor="person-phone"
            error={form.formState.errors.phone?.message}
          >
            <Input
              id="person-phone"
              placeholder="11 4455 6677"
              {...form.register("phone")}
            />
          </FormField>

          {showAccountSelect && (
            <FormField
              label="Cuenta del espacio"
              htmlFor="person-member"
              hint="Vinculada, la persona ve sus trabajos asignados y su puesto pasa a ser el rol de la cuenta."
            >
              <select
                id="person-member"
                className={SELECT_CLASS}
                {...form.register("memberId")}
              >
                <option value="">Sin cuenta vinculada</option>
                {currentAccount && (
                  <option value={currentAccount.member_id}>
                    {currentAccount.label} ({currentAccount.role_name})
                  </option>
                )}
                {accountOptions.map((a) => (
                  <option key={a.member_id} value={a.member_id}>
                    {a.label} ({a.role_name})
                  </option>
                ))}
              </select>
            </FormField>
          )}

          <label className="flex items-center gap-2 text-[14px] cursor-pointer">
            <input type="checkbox" {...form.register("isActive")} />
            <span>Activa en el personal (se le pueden asignar trabajos)</span>
          </label>

          <DialogFooter className="px-0 pb-0">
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
              {editing ? "Guardar" : "Agregar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
