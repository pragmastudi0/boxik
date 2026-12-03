import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { useState } from "react";
import { toast } from "sonner";
import {
  usePermission,
  useWorkspace,
} from "@/features/workspaces/useWorkspace";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { formatMoneyFromMinor, parseUserMoneyInput } from "@/shared/lib/money";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { FormField } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

type FinanceTab = "cash" | "payments" | "expenses" | "reports";

interface FinanceReportData {
  gross_revenue_minor: number;
  refunds_minor: number;
  net_revenue_minor: number;
  expenses_minor: number;
  net_result_minor: number;
  by_payment_method: Array<{
    method_id: string;
    method_name: string;
    net_minor: number;
  }>;
  by_expense_category: Array<{
    category_id: string;
    category_name: string;
    total_minor: number;
  }>;
  cash_movements_summary: {
    deposits_minor: number;
    withdrawals_minor: number;
  };
}

export function FinancePage() {
  const { activeWorkspace } = useWorkspace();
  const canReadCash = usePermission("cash.read");
  const canOperateCash = usePermission("cash.operate");
  const canCreatePay = usePermission("payments.create");
  const canVoidPay = usePermission("payments.void");
  const canRefund = usePermission("refunds.create");
  const canManageExp = usePermission("expenses.manage");
  const canReports = usePermission("finance.reports");
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const wsId = activeWorkspace?.workspace_id ?? "";

  const [tab, setTab] = useState<FinanceTab>("cash");
  const [reportPeriod, setReportPeriod] = useState<"day" | "week" | "month">(
    "day",
  );
  const [busy, setBusy] = useState(false);

  // Formularios modales / inline
  const [openFloatInput, setOpenFloatInput] = useState("10000");
  const [countedCashInput, setCountedCashInput] = useState("");
  const [closeModalOpen, setCloseModalOpen] = useState(false);

  const [payOpen, setPayOpen] = useState(false);
  const [payKind, setPayKind] = useState<"payment" | "refund">("payment");
  const [payAmountPesos, setPayAmountPesos] = useState("");
  const [payMethodId, setPayMethodId] = useState("");
  const [payApptId, setPayApptId] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [payAttemptKey, setPayAttemptKey] = useState(() => crypto.randomUUID());

  const [expOpen, setExpOpen] = useState(false);
  const [expDesc, setExpDesc] = useState("");
  const [expAmountPesos, setExpAmountPesos] = useState("");
  const [expCatId, setExpCatId] = useState("");
  const [expMethodId, setExpMethodId] = useState("");
  const [expAttemptKey, setExpAttemptKey] = useState(() => crypto.randomUUID());

  const [movOpen, setMovOpen] = useState(false);
  const [movType, setMovType] = useState<"deposit" | "withdrawal">(
    "withdrawal",
  );
  const [movAmountPesos, setMovAmountPesos] = useState("");
  const [movReason, setMovReason] = useState("");
  const [movAttemptKey, setMovAttemptKey] = useState(() => crypto.randomUUID());

  const [voidTarget, setVoidTarget] = useState<{
    kind: "payment" | "expense";
    id: string;
    label: string;
  } | null>(null);
  const [voidReason, setVoidReason] = useState("");

  const financeQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "finance", { reportPeriod }),
    enabled: Boolean(
      supabase && wsId && (canReadCash || canCreatePay || canReports),
    ),
    queryFn: async () => {
      if (!supabase) return null;
      const [
        regRes,
        sessRes,
        pmRes,
        expCatRes,
        payRes,
        expRes,
        movRes,
        apptRes,
        repRes,
      ] = await Promise.all([
        supabase
          .from("cash_registers")
          .select("id, name, is_active")
          .eq("workspace_id", wsId)
          .eq("is_active", true),
        supabase
          .from("cash_sessions")
          .select(
            "id, cash_register_id, status, opening_float_minor, expected_cash_minor, counted_cash_minor, difference_minor, opened_at, closed_at",
          )
          .eq("workspace_id", wsId)
          .order("opened_at", { ascending: false })
          .limit(20),
        supabase
          .from("payment_methods")
          .select("id, code, name, affects_cash_drawer, is_active")
          .eq("workspace_id", wsId)
          .eq("is_active", true)
          .order("sort_order", { ascending: true }),
        canReadCash
          ? supabase
              .from("expense_categories")
              .select("id, name")
              .eq("workspace_id", wsId)
              .eq("is_active", true)
              .order("name", { ascending: true })
          : Promise.resolve({ data: [], error: null }),
        supabase
          .from("payments")
          .select(
            "id, appointment_id, payment_method_id, kind, amount_minor, status, void_reason, occurred_at",
          )
          .eq("workspace_id", wsId)
          .order("occurred_at", { ascending: false })
          .limit(50),
        canReadCash
          ? supabase
              .from("expenses")
              .select(
                "id, expense_category_id, payment_method_id, amount_minor, description, status, void_reason, occurred_at",
              )
              .eq("workspace_id", wsId)
              .order("occurred_at", { ascending: false })
              .limit(50)
          : Promise.resolve({ data: [], error: null }),
        canReadCash
          ? supabase
              .from("cash_movements")
              .select(
                "id, cash_session_id, movement_type, amount_minor, reason, status, occurred_at",
              )
              .eq("workspace_id", wsId)
              .order("occurred_at", { ascending: false })
              .limit(30)
          : Promise.resolve({ data: [], error: null }),
        supabase
          .from("appointments")
          .select("id, total_minor, scheduled_start, status")
          .eq("workspace_id", wsId)
          .in("status", [
            "reserved",
            "received",
            "in_progress",
            "ready",
            "delivered",
          ])
          .order("scheduled_start", { ascending: false })
          .limit(25),
        canReports
          ? supabase.rpc("finance_report", {
              p_workspace_id: wsId,
              p_period: reportPeriod,
              p_ref_date: format(new Date(), "yyyy-MM-dd"),
            })
          : Promise.resolve({ data: null, error: null }),
      ]);

      if (regRes.error) throw regRes.error;
      if (sessRes.error) throw sessRes.error;
      if (pmRes.error) throw pmRes.error;
      if (expCatRes.error) throw expCatRes.error;
      if (payRes.error) throw payRes.error;
      if (expRes.error) throw expRes.error;
      if (movRes.error) throw movRes.error;
      if (repRes.error) throw repRes.error;

      return {
        registers: regRes.data,
        sessions: sessRes.data,
        paymentMethods: pmRes.data,
        expenseCategories: expCatRes.data,
        payments: payRes.data,
        expenses: expRes.data,
        movements: movRes.data,
        appointments: apptRes.data ?? [],
        report: repRes.data as FinanceReportData | null,
      };
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: workspaceQueryKey(wsId, "finance"),
    });
  };

  if (!canReadCash && !canCreatePay && !canReports) {
    return (
      <Card>
        <EmptyState
          title="Acceso restringido"
          description="Tu rol no tiene acceso al módulo de caja y finanzas."
        />
      </Card>
    );
  }

  if (financeQuery.isLoading) {
    return <LoadingSkeleton rows={6} />;
  }

  if (financeQuery.isError) {
    return (
      <ErrorState
        description="No pudimos cargar la información de caja y finanzas."
        onRetry={() => {
          void financeQuery.refetch();
        }}
      />
    );
  }

  const data = financeQuery.data;
  const registers = data?.registers ?? [];
  const sessions = data?.sessions ?? [];
  const openSession = sessions.find((s) => s.status === "open") ?? null;
  const paymentMethods = data?.paymentMethods ?? [];
  const expenseCategories = data?.expenseCategories ?? [];
  const pmNameMap = new Map(paymentMethods.map((m) => [m.id, m.name]));
  const expCatMap = new Map(expenseCategories.map((c) => [c.id, c.name]));

  const handleOpenCash = async () => {
    if (!supabase || !registers[0]) return;
    const minor = parseUserMoneyInput(openFloatInput);
    if (minor === null || minor < 0) {
      toast.error("Ingresá un fondo inicial válido.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("open_cash_session", {
        p_workspace_id: wsId,
        p_cash_register_id: registers[0].id,
        p_opening_float_minor: minor,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Caja abierta.");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleCloseCash = async () => {
    if (!supabase || !openSession) return;
    const countedMinor = parseUserMoneyInput(countedCashInput);
    if (countedMinor === null || countedMinor < 0) {
      toast.error("Ingresá el efectivo contado en caja.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("close_cash_session", {
        p_cash_session_id: openSession.id,
        p_counted_cash_minor: countedMinor,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Arqueo registrado y caja cerrada.");
      setCloseModalOpen(false);
      setCountedCashInput("");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitPayment = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (!supabase) return;
    const amountMinor = parseUserMoneyInput(payAmountPesos);
    const chosenPm = payMethodId || paymentMethods[0]?.id || "";
    if (!chosenPm || amountMinor === null || amountMinor <= 0) {
      toast.error("Completá el medio de pago y un importe mayor a cero.");
      return;
    }
    setBusy(true);
    try {
      if (payKind === "refund") {
        if (!payApptId) {
          toast.error("Seleccioná el turno al que corresponde la devolución.");
          return;
        }
        const { error } = await supabase.rpc("register_refund", {
          p_workspace_id: wsId,
          p_payment_method_id: chosenPm,
          p_amount_minor: amountMinor,
          p_idempotency_key: payAttemptKey,
          p_appointment_id: payApptId,
          p_notes: payNotes.trim() || "Devolución",
        });
        if (error) {
          toast.error(mapDatabaseErrorMessage(error));
          return;
        }
        toast.success("Devolución registrada.");
      } else {
        const { error } = await supabase.rpc("register_payment", {
          p_workspace_id: wsId,
          p_payment_method_id: chosenPm,
          p_amount_minor: amountMinor,
          p_idempotency_key: payAttemptKey,
          p_appointment_id: payApptId || undefined,
          p_notes: payNotes.trim() || undefined,
        });
        if (error) {
          toast.error(mapDatabaseErrorMessage(error));
          return;
        }
        toast.success("Cobro registrado.");
      }
      setPayOpen(false);
      setPayAmountPesos("");
      setPayNotes("");
      setPayAttemptKey(crypto.randomUUID());
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitExpense = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (!supabase) return;
    const amountMinor = parseUserMoneyInput(expAmountPesos);
    const chosenCat = expCatId || expenseCategories[0]?.id || "";
    const chosenPm = expMethodId || paymentMethods[0]?.id || "";
    if (
      !chosenCat ||
      !chosenPm ||
      amountMinor === null ||
      amountMinor <= 0 ||
      expDesc.trim().length < 2
    ) {
      toast.error("Completá categoría, medio de pago, descripción e importe.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("register_expense", {
        p_workspace_id: wsId,
        p_expense_category_id: chosenCat,
        p_payment_method_id: chosenPm,
        p_amount_minor: amountMinor,
        p_description: expDesc.trim(),
        p_idempotency_key: expAttemptKey,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Egreso registrado.");
      setExpOpen(false);
      setExpDesc("");
      setExpAmountPesos("");
      setExpAttemptKey(crypto.randomUUID());
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitMovement = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (!supabase || !openSession) return;
    const amountMinor = parseUserMoneyInput(movAmountPesos);
    if (
      amountMinor === null ||
      amountMinor <= 0 ||
      movReason.trim().length < 2
    ) {
      toast.error("Ingresá un importe válido y el motivo del movimiento.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("register_cash_movement", {
        p_workspace_id: wsId,
        p_cash_session_id: openSession.id,
        p_movement_type: movType,
        p_amount_minor: amountMinor,
        p_reason: movReason.trim(),
        p_idempotency_key: movAttemptKey,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Movimiento de caja registrado.");
      setMovOpen(false);
      setMovAmountPesos("");
      setMovReason("");
      setMovAttemptKey(crypto.randomUUID());
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleVoid = async () => {
    if (!supabase || !voidTarget || voidReason.trim().length < 3) {
      toast.error("Indicá un motivo de al menos 3 caracteres.");
      return;
    }
    setBusy(true);
    try {
      const { error } =
        voidTarget.kind === "payment"
          ? await supabase.rpc("void_payment", {
              p_payment_id: voidTarget.id,
              p_reason: voidReason.trim(),
            })
          : await supabase.rpc("void_expense", {
              p_expense_id: voidTarget.id,
              p_reason: voidReason.trim(),
            });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Registro anulado manteniendo trazabilidad contable.");
      setVoidTarget(null);
      setVoidReason("");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">
            Caja y finanzas
          </h1>
          <p className="text-[14px] text-[var(--texto-3)]">
            Apertura y arqueo de caja, cobros idempotentes, egresos y resultados
            P&L.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canCreatePay && (
            <Button
              type="button"
              disabled={!isOnline}
              onClick={() => {
                setPayKind("payment");
                setPayMethodId(paymentMethods[0]?.id ?? "");
                setPayAttemptKey(crypto.randomUUID());
                setPayOpen(true);
              }}
            >
              Registrar cobro
            </Button>
          )}
          {canRefund && (
            <Button
              type="button"
              variant="secondary"
              disabled={!isOnline}
              onClick={() => {
                setPayKind("refund");
                setPayMethodId(paymentMethods[0]?.id ?? "");
                setPayAttemptKey(crypto.randomUUID());
                setPayOpen(true);
              }}
            >
              Devolución
            </Button>
          )}
          {canManageExp && (
            <Button
              type="button"
              variant="secondary"
              disabled={!isOnline}
              onClick={() => {
                setExpCatId(expenseCategories[0]?.id ?? "");
                setExpMethodId(paymentMethods[0]?.id ?? "");
                setExpAttemptKey(crypto.randomUUID());
                setExpOpen(true);
              }}
            >
              Registrar egreso
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: "cash", label: "Caja y arqueo", show: canReadCash },
          {
            id: "payments",
            label: "Cobros y devoluciones",
            show: canReadCash || canCreatePay,
          },
          { id: "expenses", label: "Egresos", show: canReadCash },
          { id: "reports", label: "Resultados (P&L)", show: canReports },
        ]
          .filter((t) => t.show)
          .map((t) => (
            <Button
              key={t.id}
              type="button"
              size="sm"
              variant={tab === t.id ? "primary" : "secondary"}
              onClick={() => {
                setTab(t.id as FinanceTab);
              }}
            >
              {t.label}
            </Button>
          ))}
      </div>

      {tab === "cash" && canReadCash && (
        <div className="space-y-4">
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-semibold">
                  {openSession ? "Sesión de caja abierta" : "Caja cerrada"}
                </h2>
                <p className="text-[13px] text-[var(--texto-3)]">
                  {openSession
                    ? `Abierta el ${new Date(openSession.opened_at).toLocaleString("es-AR")} · Fondo inicial ${formatMoneyFromMinor(openSession.opening_float_minor)}`
                    : "Abrí una sesión de caja antes de registrar cobros o egresos en efectivo."}
                </p>
              </div>
              <Badge variant={openSession ? "success" : "neutral"}>
                {openSession ? "Abierta" : "Cerrada"}
              </Badge>
            </div>

            {canOperateCash && !openSession && (
              <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-[var(--borde)]">
                <FormField label="Fondo inicial (ARS)" htmlFor="open-float">
                  <Input
                    id="open-float"
                    className="w-44 num-tabular"
                    value={openFloatInput}
                    onChange={(e) => {
                      setOpenFloatInput(e.target.value);
                    }}
                  />
                </FormField>
                <Button
                  type="button"
                  disabled={!isOnline || busy || registers.length === 0}
                  onClick={() => {
                    void handleOpenCash();
                  }}
                >
                  Abrir caja
                </Button>
              </div>
            )}

            {canOperateCash && openSession && (
              <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--borde)]">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!isOnline}
                  onClick={() => {
                    setMovAttemptKey(crypto.randomUUID());
                    setMovOpen(true);
                  }}
                >
                  Ingreso / retiro interno
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={!isOnline}
                  onClick={() => {
                    setCloseModalOpen(true);
                  }}
                >
                  Cerrar y arquear caja
                </Button>
              </div>
            )}
          </Card>

          {(data?.movements ?? []).length > 0 && (
            <Card className="p-5 space-y-3">
              <h3 className="text-[15px] font-semibold">
                Movimientos internos de caja (no afectan P&L)
              </h3>
              <div className="space-y-2 text-[13px]">
                {(data?.movements ?? []).map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between border-b border-[var(--borde)] pb-2 last:border-b-0"
                  >
                    <div>
                      <span className="font-medium">
                        {m.movement_type === "deposit" ||
                        m.movement_type === "adjustment_in"
                          ? "Ingreso a caja"
                          : "Retiro de caja"}
                      </span>
                      <span className="text-[var(--texto-3)]">
                        {" "}
                        · {m.reason}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="num-tabular font-semibold">
                        {formatMoneyFromMinor(m.amount_minor)}
                      </span>
                      {m.status === "voided" && (
                        <Badge variant="neutral">Anulado</Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {sessions.filter((s) => s.status === "closed").length > 0 && (
            <Card className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[600px]">
                <thead>
                  <tr className="border-b border-[var(--borde)] text-[12px] uppercase tracking-wider text-[var(--texto-3)]">
                    <th className="py-3 px-4 font-semibold">Cierre</th>
                    <th className="py-3 px-4 font-semibold text-right">
                      Fondo
                    </th>
                    <th className="py-3 px-4 font-semibold text-right">
                      Esperado
                    </th>
                    <th className="py-3 px-4 font-semibold text-right">
                      Contado
                    </th>
                    <th className="py-3 px-4 font-semibold text-right">
                      Diferencia
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--borde)] text-[14px]">
                  {sessions
                    .filter((s) => s.status === "closed")
                    .map((s) => (
                      <tr key={s.id}>
                        <td className="py-3 px-4">
                          {s.closed_at
                            ? new Date(s.closed_at).toLocaleString("es-AR")
                            : "—"}
                        </td>
                        <td className="py-3 px-4 text-right num-tabular">
                          {formatMoneyFromMinor(s.opening_float_minor)}
                        </td>
                        <td className="py-3 px-4 text-right num-tabular">
                          {formatMoneyFromMinor(s.expected_cash_minor ?? 0)}
                        </td>
                        <td className="py-3 px-4 text-right num-tabular">
                          {formatMoneyFromMinor(s.counted_cash_minor ?? 0)}
                        </td>
                        <td className="py-3 px-4 text-right num-tabular font-semibold">
                          {formatMoneyFromMinor(s.difference_minor ?? 0)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {tab === "payments" && (
        <Card className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[640px]">
            <thead>
              <tr className="border-b border-[var(--borde)] text-[12px] uppercase tracking-wider text-[var(--texto-3)]">
                <th className="py-3 px-4 font-semibold">Fecha</th>
                <th className="py-3 px-4 font-semibold">Tipo</th>
                <th className="py-3 px-4 font-semibold">Medio</th>
                <th className="py-3 px-4 font-semibold text-right">Importe</th>
                <th className="py-3 px-4 font-semibold">Estado</th>
                {canVoidPay && (
                  <th className="py-3 px-4 font-semibold text-right">Acción</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--borde)] text-[14px]">
              {(data?.payments ?? []).map((p) => (
                <tr key={p.id}>
                  <td className="py-3 px-4">
                    {new Date(p.occurred_at).toLocaleString("es-AR")}
                  </td>
                  <td className="py-3 px-4">
                    <Badge variant={p.kind === "refund" ? "warning" : "info"}>
                      {p.kind === "refund" ? "Devolución" : "Cobro"}
                    </Badge>
                  </td>
                  <td className="py-3 px-4">
                    {pmNameMap.get(p.payment_method_id) ?? "—"}
                  </td>
                  <td className="py-3 px-4 text-right num-tabular font-semibold">
                    {p.kind === "refund" ? "- " : ""}
                    {formatMoneyFromMinor(p.amount_minor)}
                  </td>
                  <td className="py-3 px-4">
                    {p.status === "voided" ? (
                      <Badge variant="neutral">Anulado: {p.void_reason}</Badge>
                    ) : (
                      <Badge variant="success">Confirmado</Badge>
                    )}
                  </td>
                  {canVoidPay && (
                    <td className="py-3 px-4 text-right">
                      {p.status === "confirmed" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="tertiary"
                          disabled={!isOnline}
                          onClick={() => {
                            setVoidTarget({
                              kind: "payment",
                              id: p.id,
                              label: formatMoneyFromMinor(p.amount_minor),
                            });
                          }}
                        >
                          Anular
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === "expenses" && canReadCash && (
        <Card className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[640px]">
            <thead>
              <tr className="border-b border-[var(--borde)] text-[12px] uppercase tracking-wider text-[var(--texto-3)]">
                <th className="py-3 px-4 font-semibold">Fecha</th>
                <th className="py-3 px-4 font-semibold">Descripción</th>
                <th className="py-3 px-4 font-semibold">Categoría</th>
                <th className="py-3 px-4 font-semibold text-right">Importe</th>
                <th className="py-3 px-4 font-semibold">Estado</th>
                {canManageExp && (
                  <th className="py-3 px-4 font-semibold text-right">Acción</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--borde)] text-[14px]">
              {(data?.expenses ?? []).map((e) => (
                <tr key={e.id}>
                  <td className="py-3 px-4">
                    {new Date(e.occurred_at).toLocaleString("es-AR")}
                  </td>
                  <td className="py-3 px-4 font-medium">{e.description}</td>
                  <td className="py-3 px-4 text-[var(--texto-2)]">
                    {expCatMap.get(e.expense_category_id) ?? "—"}
                  </td>
                  <td className="py-3 px-4 text-right num-tabular font-semibold">
                    {formatMoneyFromMinor(e.amount_minor)}
                  </td>
                  <td className="py-3 px-4">
                    {e.status === "voided" ? (
                      <Badge variant="neutral">Anulado: {e.void_reason}</Badge>
                    ) : (
                      <Badge variant="success">Confirmado</Badge>
                    )}
                  </td>
                  {canManageExp && (
                    <td className="py-3 px-4 text-right">
                      {e.status === "confirmed" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="tertiary"
                          disabled={!isOnline}
                          onClick={() => {
                            setVoidTarget({
                              kind: "expense",
                              id: e.id,
                              label: e.description,
                            });
                          }}
                        >
                          Anular
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === "reports" && canReports && data?.report && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            {(
              [
                { id: "day", label: "Hoy" },
                { id: "week", label: "Semana" },
                { id: "month", label: "Mes" },
              ] as const
            ).map((p) => (
              <Button
                key={p.id}
                type="button"
                size="sm"
                variant={reportPeriod === p.id ? "primary" : "secondary"}
                onClick={() => {
                  setReportPeriod(p.id);
                }}
              >
                {p.label}
              </Button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-4">
              <div className="text-[12px] text-[var(--texto-3)] uppercase">
                Ingresos netos
              </div>
              <div className="mt-1 font-display text-[22px] num-tabular">
                {formatMoneyFromMinor(data.report.net_revenue_minor)}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-[12px] text-[var(--texto-3)] uppercase">
                Egresos operativos
              </div>
              <div className="mt-1 font-display text-[22px] num-tabular">
                {formatMoneyFromMinor(data.report.expenses_minor)}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-[12px] text-[var(--texto-3)] uppercase">
                Resultado neto (P&L)
              </div>
              <div className="mt-1 font-display text-[22px] num-tabular">
                {formatMoneyFromMinor(data.report.net_result_minor)}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-[12px] text-[var(--texto-3)] uppercase">
                Devoluciones
              </div>
              <div className="mt-1 font-display text-[22px] num-tabular">
                {formatMoneyFromMinor(data.report.refunds_minor)}
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="p-5 space-y-2">
              <h3 className="text-[15px] font-semibold">Por medio de pago</h3>
              {data.report.by_payment_method.map((m) => (
                <div
                  key={m.method_id}
                  className="flex justify-between text-[14px]"
                >
                  <span>{m.method_name}</span>
                  <span className="num-tabular font-medium">
                    {formatMoneyFromMinor(m.net_minor)}
                  </span>
                </div>
              ))}
            </Card>
            <Card className="p-5 space-y-2">
              <h3 className="text-[15px] font-semibold">
                Egresos por categoría
              </h3>
              {data.report.by_expense_category.map((c) => (
                <div
                  key={c.category_id}
                  className="flex justify-between text-[14px]"
                >
                  <span>{c.category_name}</span>
                  <span className="num-tabular font-medium">
                    {formatMoneyFromMinor(c.total_minor)}
                  </span>
                </div>
              ))}
            </Card>
          </div>

          <Alert variant="info">
            Los movimientos internos de caja (ingresos:{" "}
            {formatMoneyFromMinor(
              data.report.cash_movements_summary.deposits_minor,
            )}{" "}
            · retiros:{" "}
            {formatMoneyFromMinor(
              data.report.cash_movements_summary.withdrawals_minor,
            )}
            ) se contabilizan aparte y no distorsionan ingresos ni egresos
            operativos.
          </Alert>
        </div>
      )}

      {/* Modales */}
      <Dialog open={closeModalOpen} onOpenChange={setCloseModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Arqueo y cierre de caja</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-4 space-y-3">
            <p className="text-[13px] text-[var(--texto-2)]">
              Contá el efectivo físico disponible en caja para calcular
              automáticamente la diferencia contra el saldo esperado.
            </p>
            <FormField
              label="Efectivo contado (ARS)"
              htmlFor="close-cash"
              required
            >
              <Input
                id="close-cash"
                className="num-tabular"
                placeholder="35000"
                value={countedCashInput}
                onChange={(e) => {
                  setCountedCashInput(e.target.value);
                }}
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setCloseModalOpen(false);
              }}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!isOnline || busy}
              onClick={() => {
                void handleCloseCash();
              }}
            >
              Confirmar cierre
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {payKind === "refund"
                ? "Registrar devolución"
                : "Registrar cobro"}
            </DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              void handleSubmitPayment(e);
            }}
            className="px-6 py-4 space-y-4"
          >
            <FormField label="Medio de pago" htmlFor="pay-method" required>
              <select
                id="pay-method"
                value={payMethodId}
                onChange={(e) => {
                  setPayMethodId(e.target.value);
                }}
                className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
              >
                {paymentMethods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField
              label="Turno asociado"
              htmlFor="pay-appt"
              required={payKind === "refund"}
            >
              <select
                id="pay-appt"
                value={payApptId}
                onChange={(e) => {
                  setPayApptId(e.target.value);
                }}
                className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
              >
                <option value="">Sin turno específico</option>
                {(data?.appointments ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {new Date(a.scheduled_start).toLocaleDateString("es-AR")} ·
                    Total {formatMoneyFromMinor(a.total_minor)}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Importe (ARS)" htmlFor="pay-amt" required>
              <Input
                id="pay-amt"
                className="num-tabular"
                placeholder="22000"
                value={payAmountPesos}
                onChange={(e) => {
                  setPayAmountPesos(e.target.value);
                }}
              />
            </FormField>

            <FormField label="Notas" htmlFor="pay-notes">
              <Input
                id="pay-notes"
                value={payNotes}
                onChange={(e) => {
                  setPayNotes(e.target.value);
                }}
              />
            </FormField>

            <DialogFooter className="px-0 pb-0">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setPayOpen(false);
                }}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={!isOnline} loading={busy}>
                Confirmar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={expOpen} onOpenChange={setExpOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar egreso operativo</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              void handleSubmitExpense(e);
            }}
            className="px-6 py-4 space-y-4"
          >
            <FormField label="Categoría" htmlFor="exp-cat" required>
              <select
                id="exp-cat"
                value={expCatId}
                onChange={(e) => {
                  setExpCatId(e.target.value);
                }}
                className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
              >
                {expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Medio de pago" htmlFor="exp-pm" required>
              <select
                id="exp-pm"
                value={expMethodId}
                onChange={(e) => {
                  setExpMethodId(e.target.value);
                }}
                className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
              >
                {paymentMethods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Descripción" htmlFor="exp-desc" required>
              <Input
                id="exp-desc"
                placeholder="Compra de cera líquida"
                value={expDesc}
                onChange={(e) => {
                  setExpDesc(e.target.value);
                }}
              />
            </FormField>

            <FormField label="Importe (ARS)" htmlFor="exp-amt" required>
              <Input
                id="exp-amt"
                className="num-tabular"
                placeholder="15000"
                value={expAmountPesos}
                onChange={(e) => {
                  setExpAmountPesos(e.target.value);
                }}
              />
            </FormField>

            <DialogFooter className="px-0 pb-0">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setExpOpen(false);
                }}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={!isOnline} loading={busy}>
                Registrar egreso
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={movOpen} onOpenChange={setMovOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Movimiento interno de caja</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              void handleSubmitMovement(e);
            }}
            className="px-6 py-4 space-y-4"
          >
            <FormField label="Tipo" htmlFor="mov-type" required>
              <select
                id="mov-type"
                value={movType}
                onChange={(e) => {
                  setMovType(e.target.value as "deposit" | "withdrawal");
                }}
                className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
              >
                <option value="withdrawal">Retiro de efectivo</option>
                <option value="deposit">Ingreso de cambio / refuerzo</option>
              </select>
            </FormField>
            <FormField label="Importe (ARS)" htmlFor="mov-amt" required>
              <Input
                id="mov-amt"
                className="num-tabular"
                value={movAmountPesos}
                onChange={(e) => {
                  setMovAmountPesos(e.target.value);
                }}
              />
            </FormField>
            <FormField label="Motivo" htmlFor="mov-reason" required>
              <Input
                id="mov-reason"
                placeholder="Cambio chico o retiro a resguardo"
                value={movReason}
                onChange={(e) => {
                  setMovReason(e.target.value);
                }}
              />
            </FormField>
            <DialogFooter className="px-0 pb-0">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setMovOpen(false);
                }}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={!isOnline} loading={busy}>
                Confirmar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(voidTarget)}
        onOpenChange={(open) => {
          if (!open) setVoidTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Anular {voidTarget?.label}</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-4 space-y-3">
            <Alert variant="warning">
              Los registros financieros nunca se eliminan. Al anularlo, queda
              constancia del motivo y del usuario en auditoría.
            </Alert>
            <FormField
              label="Motivo de anulación"
              htmlFor="void-reason"
              required
            >
              <Input
                id="void-reason"
                placeholder="Ej. Error de carga en medio de pago"
                value={voidReason}
                onChange={(e) => {
                  setVoidReason(e.target.value);
                }}
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setVoidTarget(null);
              }}
            >
              Volver
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!isOnline || busy || voidReason.trim().length < 3}
              onClick={() => {
                void handleVoid();
              }}
            >
              Confirmar anulación
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
