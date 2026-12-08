import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import {
  customRoleSchema,
  type CustomRoleValues,
} from "@/features/team/schemas";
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

const EMPTY_ROLE: CustomRoleValues = {
  key: "",
  name: "",
  description: "",
  permissionCodes: ["workspace.read"],
};

export function CreateCustomRoleDialog({
  open,
  onOpenChange,
  wsId,
  allowedPermissions,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  wsId: string;
  allowedPermissions: ReadonlyArray<{ code: string; description: string }>;
  onSaved: () => Promise<void>;
}) {
  const isOnline = useOnlineStatus();
  const supabase = getSupabaseClient();
  const form = useForm<CustomRoleValues>({
    resolver: zodResolver(customRoleSchema),
    defaultValues: EMPTY_ROLE,
  });

  const onSubmit = form.handleSubmit(async (values) => {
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
    form.reset(EMPTY_ROLE);
    onOpenChange(false);
    await onSaved();
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Crear rol personalizado</DialogTitle>
          <DialogDescription>
            Solo podés incluir permisos que tu rol actual posee en este espacio.
            El rol queda disponible como puesto.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            void onSubmit(e);
          }}
          className="space-y-3"
          noValidate
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <FormField
              label="Identificador (key)"
              htmlFor="cr-key"
              error={form.formState.errors.key?.message}
              required
            >
              <Input
                id="cr-key"
                placeholder="encargado_turno"
                {...form.register("key")}
              />
            </FormField>
            <FormField
              label="Nombre visible"
              htmlFor="cr-name"
              error={form.formState.errors.name?.message}
              required
            >
              <Input
                id="cr-name"
                placeholder="Encargado de turno"
                {...form.register("name")}
              />
            </FormField>
          </div>
          <FormField
            label="Descripción"
            htmlFor="cr-desc"
            error={form.formState.errors.description?.message}
          >
            <Input id="cr-desc" {...form.register("description")} />
          </FormField>
          <div className="space-y-1.5">
            <div className="text-[13px] font-medium">Permisos incluidos</div>
            <div className="max-h-48 overflow-y-auto border border-[var(--borde)] rounded-[8px] p-2 space-y-1">
              {allowedPermissions.map((p) => (
                <label
                  key={p.code}
                  className="flex items-start gap-2 text-[12px] cursor-pointer py-0.5"
                >
                  <input
                    type="checkbox"
                    value={p.code}
                    {...form.register("permissionCodes")}
                  />
                  <span>
                    <code className="font-mono-data">{p.code}</code> —{" "}
                    {p.description}
                  </span>
                </label>
              ))}
            </div>
            {form.formState.errors.permissionCodes?.message && (
              <p className="text-[12px] text-[var(--peligro)]">
                {form.formState.errors.permissionCodes.message}
              </p>
            )}
          </div>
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
              disabled={!isOnline || form.formState.isSubmitting}
            >
              Crear rol
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
