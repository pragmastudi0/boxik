import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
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

interface Feature {
  code: string;
  name: string;
  kind: string;
}

interface Plan {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
  plan_features: Array<{
    feature_code: string;
    enabled: boolean;
    limit_value: number | null;
  }>;
}

const cardStyle = {
  backgroundColor: "#1A2026",
  borderColor: "rgba(245, 246, 246, 0.12)",
  color: "#F5F6F6",
};

function PlanDialog({
  plan,
  features,
  onClose,
  onSaved,
}: {
  plan: Plan | null;
  features: Feature[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const supabase = getSupabaseClient();
  const isOnline = useOnlineStatus();
  const [code, setCode] = useState(plan?.code ?? "");
  const [name, setName] = useState(plan?.name ?? "");
  const [isActive, setIsActive] = useState(plan?.is_active ?? true);
  const [enabled, setEnabled] = useState(
    () =>
      new Set(
        plan
          ? plan.plan_features
              .filter((f) => f.enabled)
              .map((f) => f.feature_code)
          : features.map((f) => f.code),
      ),
  );
  const [limits, setLimits] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (plan?.plan_features ?? []).map((f) => [
        f.feature_code,
        f.limit_value === null ? "" : String(f.limit_value),
      ]),
    ),
  );
  const [busy, setBusy] = useState(false);

  const handleSave = async () => {
    if (!supabase) return;
    const limitOf = (f: Feature) => (limits[f.code] ?? "").trim();
    if (
      features.some(
        (f) =>
          f.kind === "limit" &&
          limitOf(f) !== "" &&
          !/^[1-9]\d{0,5}$/.test(limitOf(f)),
      )
    ) {
      toast.error("Los límites son números enteros desde 1, o vacío.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("platform_save_plan", {
        p_code: code.trim().toLowerCase(),
        p_name: name.trim(),
        p_is_active: isActive,
        p_features: features.map((f) =>
          f.kind === "limit"
            ? {
                code: f.code,
                enabled: true,
                limit_value: limitOf(f) === "" ? null : Number(limitOf(f)),
              }
            : { code: f.code, enabled: enabled.has(f.code), limit_value: null },
        ),
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Plan guardado.");
      await onSaved();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {plan ? `Editar ${plan.name}` : "Nuevo plan"}
          </DialogTitle>
          <DialogDescription>
            Define módulos y límites. No cobra suscripciones.
          </DialogDescription>
        </DialogHeader>
        <div className="px-6 py-4 space-y-3 max-h-[60vh] overflow-y-auto">
          <FormField label="Código" htmlFor="plan-code" required>
            <Input
              id="plan-code"
              className="font-mono-data"
              placeholder="profesional"
              disabled={Boolean(plan)}
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
              }}
            />
          </FormField>
          <FormField label="Nombre" htmlFor="plan-name" required>
            <Input
              id="plan-name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
              }}
            />
          </FormField>
          {features
            .filter((f) => f.kind !== "limit")
            .map((f) => (
              <label
                key={f.code}
                className="flex items-center gap-2 text-[14px]"
              >
                <input
                  type="checkbox"
                  disabled={f.code === "core"}
                  checked={f.code === "core" || enabled.has(f.code)}
                  onChange={(e) => {
                    const next = new Set(enabled);
                    if (e.target.checked) next.add(f.code);
                    else next.delete(f.code);
                    setEnabled(next);
                  }}
                />
                {f.name}
              </label>
            ))}
          {features
            .filter((f) => f.kind === "limit")
            .map((f) => (
              <FormField
                key={f.code}
                label={f.name}
                htmlFor={`plan-${f.code}`}
                hint="Vacío: sin límite"
              >
                <Input
                  id={`plan-${f.code}`}
                  inputMode="numeric"
                  value={limits[f.code] ?? ""}
                  onChange={(e) => {
                    setLimits((prev) => ({
                      ...prev,
                      [f.code]: e.target.value,
                    }));
                  }}
                />
              </FormField>
            ))}
          <label className="flex items-center gap-2 text-[14px]">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => {
                setIsActive(e.target.checked);
              }}
            />
            Se puede asignar a empresas
          </label>
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            loading={busy}
            disabled={!isOnline || !code.trim() || name.trim().length < 2}
            onClick={() => {
              void handleSave();
            }}
          >
            Guardar plan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Planes, módulos y límites por organización (FR-PLT-08). */
export function PlatformPlansSection({
  organizations,
  onChanged,
}: {
  organizations: Array<{ id: string; name: string }>;
  onChanged: () => Promise<void>;
}) {
  const supabase = getSupabaseClient();
  const isOnline = useOnlineStatus();
  const [dialogPlan, setDialogPlan] = useState<Plan | "new" | null>(null);
  const [busy, setBusy] = useState(false);

  const plansQuery = useQuery({
    queryKey: ["platform", "plans"],
    enabled: Boolean(supabase),
    queryFn: async () => {
      if (!supabase) return null;
      const [plans, features, subs] = await Promise.all([
        supabase
          .from("plans")
          .select(
            "id, code, name, is_active, plan_features(feature_code, enabled, limit_value)",
          )
          .order("name", { ascending: true }),
        supabase
          .from("features")
          .select("code, name, kind")
          .order("kind", { ascending: false })
          .order("name", { ascending: true }),
        supabase
          .from("organization_subscriptions")
          .select("organization_id, plan_id")
          .in("status", ["active", "trialing"]),
      ]);
      if (plans.error) throw plans.error;
      if (features.error) throw features.error;
      if (subs.error) throw subs.error;
      return {
        plans: plans.data,
        features: features.data,
        planByOrg: new Map(
          subs.data.map((s) => [s.organization_id, s.plan_id]),
        ),
      };
    },
  });

  const handleAssign = async (organizationId: string, planId: string) => {
    if (!supabase || !planId) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("platform_assign_plan", {
        p_organization_id: organizationId,
        p_plan_id: planId,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Plan asignado.");
      await onChanged();
    } finally {
      setBusy(false);
    }
  };

  const data = plansQuery.data;

  return (
    <Card className="p-5 space-y-4" style={cardStyle}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[18px] font-semibold">Planes y módulos</h2>
        <Button
          type="button"
          variant="secondary"
          disabled={!isOnline || !data}
          onClick={() => {
            setDialogPlan("new");
          }}
        >
          Nuevo plan
        </Button>
      </div>
      {plansQuery.isError && (
        <Alert variant="danger">No pudimos cargar los planes.</Alert>
      )}
      {data && (
        <>
          <div className="flex flex-wrap gap-2">
            {data.plans.map((p) => (
              <Button
                key={p.id}
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setDialogPlan(p);
                }}
              >
                Editar {p.name}
                {!p.is_active && <Badge variant="neutral">Inactivo</Badge>}
              </Button>
            ))}
          </div>
          <div className="divide-y divide-white/10">
            {organizations.map((org) => (
              <div
                key={org.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-3"
              >
                <span className="text-[14px]">{org.name}</span>
                <select
                  aria-label={`Plan de ${org.name}`}
                  disabled={!isOnline || busy}
                  value={data.planByOrg.get(org.id) ?? ""}
                  onChange={(e) => {
                    void handleAssign(org.id, e.target.value);
                  }}
                  className="h-9 rounded-[8px] border border-white/20 bg-[#101418] px-3 text-[13px] text-[#F5F6F6]"
                >
                  <option value="" disabled>
                    Sin plan
                  </option>
                  {data.plans
                    .filter(
                      (p) => p.is_active || p.id === data.planByOrg.get(org.id),
                    )
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </div>
            ))}
          </div>
        </>
      )}
      {dialogPlan && data && (
        <PlanDialog
          plan={dialogPlan === "new" ? null : dialogPlan}
          features={data.features}
          onClose={() => {
            setDialogPlan(null);
          }}
          onSaved={onChanged}
        />
      )}
    </Card>
  );
}
