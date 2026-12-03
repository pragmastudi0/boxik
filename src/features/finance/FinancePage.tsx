import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { FinanceCatalogs } from "@/features/finance/FinanceCatalogs";
import {
  usePermission,
  useWorkspace,
} from "@/features/workspaces/useWorkspace";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { fetchAllPages } from "@/shared/lib/fetch-all";
import { formatMoneyFromMinor, parseUserMoneyInput } from "@/shared/lib/money";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { formatPlateForDisplay, type PlateFormat } from "@/shared/lib/plate";
import { getSupabaseClient } from "@/shared/lib/supabase";
import {
  DEFAULT_TIME_ZONE,
  formatInZone,
  todayInZone,
} from "@/shared/lib/workspace-time";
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

type FinanceTab = "cash" | "payments" | "expenses" | "reports" | "catalogs";

const LIST_PAGE = 50;

interface FinanceReportData {
  gross_revenue_minor: number;
  refunds_minor: number;
  corrections_minor: number;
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
  const canManageMethods = usePermission("payment_methods.manage");
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const wsId = activeWorkspace?.workspace_id ?? "";
  const timeZone = activeWorkspace?.timezone ?? DEFAULT_TIME_ZONE;
  const formatDateTime = (iso: string) =>
    formatInZone(iso, "dd/MM/yyyy HH:mm", timeZone);

  // Recepción cobra sin ver la caja: su primera pestaña es la de cobros
  // Se deriva: al montar, los permisos pueden no haber llegado todavía
  const [pickedTab, setTab] = useState<FinanceTab | null>(null);
  const tab: FinanceTab =
    pickedTab ?? (canReadCash ? "cash" : canCreatePay ? "payments" : "reports");
  const [listLimit, setListLimit] = useState(LIST_PAGE);
  const [pickedReportDate, setReportDate] = useState<string | null>(null);
  const reportDate = pickedReportDate ?? todayInZone(timeZone);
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
  const [payIncomeCatId, setPayIncomeCatId] = useState("");
  const [refundOfId, setRefundOfId] = useState("");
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
    kind: "payment" | "expense" | "movement";
    id: string;
    label: string;
  } | null>(null);
  const [voidReason, setVoidReason] = useState("");

  // D-13: lo registrado en una caja cerrada se corrige con un registro vinculado
  const [correctionTarget, setCorrectionTarget] = useState<{
    kind: "payment" | "expense" | "cash_movement";
    id: string;
    label: string;
  } | null>(null);
  const [correctionAmount, setCorrectionAmount] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionKey, setCorrectionKey] = useState(() => crypto.randomUUID());

  const financeQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "finance", {
      reportPeriod,
      reportDate,
      listLimit,
    }),
    placeholderData: keepPreviousData,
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
        incCatRes,
        issuesRes,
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
          .order("sort_order", { ascending: true }),
        canReadCash
          ? supabase
              .from("expense_categories")
              .select("id, name, is_active")
              .eq("workspace_id", wsId)
              .order("name", { ascending: true })
          : Promise.resolve({ data: [], error: null }),
        supabase
          .from("payments")
          .select(
            "id, appointment_id, payment_method_id, kind, amount_minor, status, void_reason, occurred_at, refund_of_payment_id, is_correction, cash_session_id, customers(full_name)",
          )
          .eq("workspace_id", wsId)
          .order("occurred_at", { ascending: false })
          .limit(listLimit),
        canReadCash
          ? supabase
              .from("expenses")
              .select(
                "id, expense_category_id, payment_method_id, amount_minor, description, status, void_reason, occurred_at, cash_session_id, correction_of_expense_id",
              )
              .eq("workspace_id", wsId)
              .order("occurred_at", { ascending: false })
              .limit(listLimit)
          : Promise.resolve({ data: [], error: null }),
        canReadCash
          ? supabase
              .from("cash_movements")
              .select(
                "id, cash_session_id, movement_type, amount_minor, reason, status, occurred_at, correction_of_movement_id",
              )
              .eq("workspace_id", wsId)
              .order("occurred_at", { ascending: false })
              .limit(listLimit)
          : Promise.resolve({ data: [], error: null }),
        supabase
          .from("appointments")
          .select(
            "id, total_minor, scheduled_start, status, customers(full_name), vehicles(plate_normalized, plate_format)",
          )
          .eq("workspace_id", wsId)
          .in("status", [
            "reserved",
            "received",
            "in_progress",
            "ready",
            "delivered",
          ])
          .order("scheduled_start", { ascending: false })
          .limit(200),
        canReports
          ? supabase.rpc("finance_report", {
              p_workspace_id: wsId,
              p_period: reportPeriod,
              p_ref_date: reportDate,
            })
          : Promise.resolve({ data: null, error: null }),
        supabase
          .from("income_categories")
          .select("id, name")
          .eq("workspace_id", wsId)
          .eq("is_active", true)
          .order("name", { ascending: true }),
        canReports
          ? supabase
              .rpc("finance_inconsistencies", { p_workspace_id: wsId })
              .limit(50)
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (regRes.error) throw regRes.error;
      if (sessRes.error) throw sessRes.error;
      if (pmRes.error) throw pmRes.error;
      if (expCatRes.error) throw expCatRes.error;
      if (payRes.error) throw payRes.error;
      if (expRes.error) throw expRes.error;
      if (movRes.error) throw movRes.error;
      if (apptRes.error) throw apptRes.error;
      if (repRes.error) throw repRes.error;
      if (incCatRes.error) throw incCatRes.error;
      if (issuesRes.error) throw issuesRes.error;

      // Totales de la sesión abierta: todos sus registros, no solo los listados
      const openId = sessRes.data.find((x) => x.status === "open")?.id;
      const session =
        openId && canReadCash
          ? await Promise.all([
              fetchAllPages((from, to) =>
                supabase
                  .from("payments")
                  .select("payment_method_id, kind, amount_minor")
                  .eq("workspace_id", wsId)
                  .eq("cash_session_id", openId)
                  .eq("status", "confirmed")
                  .order("id", { ascending: true })
                  .range(from, to),
              ),
              fetchAllPages((from, to) =>
                supabase
                  .from("expenses")
                  .select("payment_method_id, amount_minor")
                  .eq("workspace_id", wsId)
                  .eq("cash_session_id", openId)
                  .eq("status", "confirmed")
                  .order("id", { ascending: true })
                  .range(from, to),
              ),
              fetchAllPages((from, to) =>
                supabase
                  .from("cash_movements")
                  .select("movement_type, amount_minor")
                  .eq("workspace_id", wsId)
                  .eq("cash_session_id", openId)
                  .eq("status", "confirmed")
                  .order("id", { ascending: true })
                  .range(from, to),
              ),
            ])
          : null;

      return {
        registers: regRes.data,
        sessions: sessRes.data,
        paymentMethods: pmRes.data,
        expenseCategories: expCatRes.data,
        payments: payRes.data,
        expenses: expRes.data,
        movements: movRes.data,
        appointments: apptRes.data,
        incomeCategories: incCatRes.data,
        inconsistencies: issuesRes.data,
        session: session
          ? {
              payments: session[0],
              expenses: session[1],
              movements: session[2],
            }
          : null,
        report: repRes.data as FinanceReportData | null,
      };
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: workspaceQueryKey(wsId),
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
  const allMethods = data?.paymentMethods ?? [];
  const paymentMethods = allMethods.filter((m) => m.is_active);
  const allExpenseCategories = data?.expenseCategories ?? [];
  const expenseCategories = allExpenseCategories.filter((c) => c.is_active);
  const pmNameMap = new Map(allMethods.map((m) => [m.id, m.name]));
  const expCatMap = new Map(allExpenseCategories.map((c) => [c.id, c.name]));
  const cashMethodIds = new Set(
    allMethods.filter((m) => m.affects_cash_drawer).map((m) => m.id),
  );

  // Mismo cálculo que close_cash_session, para mostrarlo con la caja abierta
  const sumBy = <T extends { amount_minor: number }>(
    rows: T[],
    sign: (row: T) => number,
  ) => rows.reduce((acc, row) => acc + sign(row) * row.amount_minor, 0);
  const paymentSign = (p: { kind: string }) => (p.kind === "refund" ? -1 : 1);
  const sessionTotals =
    openSession && data?.session
      ? {
          income: sumBy(data.session.payments, paymentSign),
          expenses: sumBy(data.session.expenses, () => 1),
          cashInDrawer:
            openSession.opening_float_minor +
            sumBy(
              data.session.payments.filter((p) =>
                cashMethodIds.has(p.payment_method_id),
              ),
              paymentSign,
            ) -
            sumBy(
              data.session.expenses.filter((e) =>
                cashMethodIds.has(e.payment_method_id),
              ),
              () => 1,
            ) +
            sumBy(data.session.movements, (m) =>
              m.movement_type === "deposit" ||
              m.movement_type === "adjustment_in"
                ? 1
                : -1,
            ),
        }
      : null;

  const confirmedPayments = (data?.payments ?? []).filter(
    (p) => p.kind === "payment" && p.status === "confirmed",
  );
  /** Lo que queda por devolver de un cobro, según las devoluciones listadas. */
  const refundableMinor = (paymentId: string, amountMinor: number) =>
    amountMinor -
    (data?.payments ?? [])
      .filter(
        (p) => p.refund_of_payment_id === paymentId && p.status === "confirmed",
      )
      .reduce((acc, p) => acc + p.amount_minor, 0);

  const openSessionIds = new Set(
    sessions.filter((s) => s.status === "open").map((s) => s.id),
  );
  // Sin acceso a las sesiones no se sabe: se ofrece anular y la base decide
  const isInClosedSession = (sessionId: string | null) =>
    canReadCash && sessionId !== null && !openSessionIds.has(sessionId);
  const minorToInput = (minor: number) => String(minor / 100).replace(".", ",");
  const correctableExpense = (id: string, amountMinor: number) =>
    amountMinor -
    (data?.expenses ?? [])
      .filter(
        (e) => e.correction_of_expense_id === id && e.status === "confirmed",
      )
      .reduce((acc, e) => acc + e.amount_minor, 0);
  const correctableMovement = (id: string, amountMinor: number) =>
    amountMinor -
    (data?.movements ?? [])
      .filter(
        (m) => m.correction_of_movement_id === id && m.status === "confirmed",
      )
      .reduce((acc, m) => acc + m.amount_minor, 0);
  const refundSource = data?.payments.find((p) => p.id === refundOfId);
  const refundNeedsReason =
    payKind === "refund" &&
    refundSource !== undefined &&
    isInClosedSession(refundSource.cash_session_id);

  const openPaymentForm = (
    kind: "payment" | "refund",
    original?: { id: string; amount_minor: number; payment_method_id: string },
  ) => {
    setPayKind(kind);
    setPayMethodId(
      paymentMethods.find((m) => m.id === original?.payment_method_id)?.id ??
        paymentMethods[0]?.id ??
        "",
    );
    setPayApptId("");
    setPayIncomeCatId("");
    setPayNotes("");
    setRefundOfId(original?.id ?? "");
    setPayAmountPesos(
      original
        ? String(
            refundableMinor(original.id, original.amount_minor) / 100,
          ).replace(".", ",")
        : "",
    );
    setPayAttemptKey(crypto.randomUUID());
    setPayOpen(true);
  };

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
      const { data: result, error } = await supabase.rpc("close_cash_session", {
        p_cash_session_id: openSession.id,
        p_counted_cash_minor: countedMinor,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      const summary = result as {
        expected_cash_minor: number;
        difference_minor: number;
      };
      toast.success(
        `Caja cerrada. Esperado ${formatMoneyFromMinor(summary.expected_cash_minor)} · Diferencia ${formatMoneyFromMinor(summary.difference_minor)}`,
        { duration: 10_000 },
      );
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
        if (!refundOfId) {
          toast.error("Seleccioná el cobro que vas a devolver.");
          return;
        }
        if (refundNeedsReason && payNotes.trim().length < 3) {
          toast.error(
            "Ese cobro es de una caja cerrada: indicá el motivo de la devolución.",
          );
          return;
        }
        const { error } = await supabase.rpc("register_refund", {
          p_workspace_id: wsId,
          p_payment_method_id: chosenPm,
          p_amount_minor: amountMinor,
          p_idempotency_key: payAttemptKey,
          p_refund_of_payment_id: refundOfId,
          p_notes: payNotes.trim() || undefined,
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
          p_income_category_id: payApptId
            ? undefined
            : payIncomeCatId || undefined,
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
          : voidTarget.kind === "expense"
            ? await supabase.rpc("void_expense", {
                p_expense_id: voidTarget.id,
                p_reason: voidReason.trim(),
              })
            : await supabase.rpc("void_cash_movement", {
                p_movement_id: voidTarget.id,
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

  const handleCorrection = async () => {
    if (!supabase || !correctionTarget) return;
    const amountMinor = parseUserMoneyInput(correctionAmount);
    if (amountMinor === null || amountMinor <= 0) {
      toast.error("Ingresá un importe válido.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("register_correction", {
        p_source_type: correctionTarget.kind,
        p_source_id: correctionTarget.id,
        p_amount_minor: amountMinor,
        p_reason: correctionReason.trim(),
        p_idempotency_key: correctionKey,
      });
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return;
      }
      toast.success("Corrección registrada. El arqueo cerrado no cambió.");
      setCorrectionTarget(null);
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
            Apertura y arqueo de caja, cobros, egresos y resultados.
          </p>
        </div>

        <div className="flex flex-wrap gap-2" data-tour="finance-actions">
          {canCreatePay && (
            <Button
              type="button"
              disabled={!isOnline}
              onClick={() => {
                openPaymentForm("payment");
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
                openPaymentForm("refund");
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

      <div className="flex flex-wrap gap-2" data-tour="finance-tabs">
        {[
          { id: "cash", label: "Caja y arqueo", show: canReadCash },
          {
            id: "payments",
            label: "Cobros y devoluciones",
            show: canReadCash || canCreatePay,
          },
          { id: "expenses", label: "Egresos", show: canReadCash },
          { id: "reports", label: "Resultados", show: canReports },
          {
            id: "catalogs",
            label: "Medios y categorías",
            show: canManageMethods || canManageExp,
          },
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
          <Card className="p-5 space-y-4" data-tour="finance-cash">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-semibold">
                  {openSession ? "Sesión de caja abierta" : "Caja cerrada"}
                </h2>
                <p className="text-[13px] text-[var(--texto-3)]">
                  {openSession
                    ? `Abierta el ${formatDateTime(openSession.opened_at)} · Fondo inicial ${formatMoneyFromMinor(openSession.opening_float_minor)}`
                    : "Abrí una sesión de caja antes de registrar cobros o egresos en efectivo."}
                </p>
              </div>
              <Badge variant={openSession ? "success" : "neutral"}>
                {openSession ? "Abierta" : "Cerrada"}
              </Badge>
            </div>

            {sessionTotals && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[var(--borde)]">
                {(
                  [
                    ["Ingresos de la sesión", sessionTotals.income],
                    ["Egresos de la sesión", sessionTotals.expenses],
                    ["Efectivo esperado en caja", sessionTotals.cashInDrawer],
                  ] as const
                ).map(([label, minor]) => (
                  <div key={label}>
                    <div className="text-[12px] text-[var(--texto-3)]">
                      {label}
                    </div>
                    <div className="font-semibold num-tabular">
                      {formatMoneyFromMinor(minor)}
                    </div>
                  </div>
                ))}
              </div>
            )}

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
                Movimientos internos de caja (no son ingresos ni egresos)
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
                      {m.correction_of_movement_id && (
                        <Badge variant="warning">Corrección</Badge>
                      )}
                      {canOperateCash &&
                        m.status === "confirmed" &&
                        isInClosedSession(m.cash_session_id) &&
                        correctableMovement(m.id, m.amount_minor) > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="tertiary"
                            disabled={!isOnline}
                            onClick={() => {
                              setCorrectionTarget({
                                kind: "cash_movement",
                                id: m.id,
                                label: m.reason,
                              });
                              setCorrectionAmount(
                                minorToInput(
                                  correctableMovement(m.id, m.amount_minor),
                                ),
                              );
                              setCorrectionReason("");
                              setCorrectionKey(crypto.randomUUID());
                            }}
                          >
                            Corregir registro
                          </Button>
                        )}
                      {canOperateCash &&
                        m.status === "confirmed" &&
                        !isInClosedSession(m.cash_session_id) && (
                          <Button
                            type="button"
                            size="sm"
                            variant="tertiary"
                            disabled={!isOnline}
                            onClick={() => {
                              setVoidTarget({
                                kind: "movement",
                                id: m.id,
                                label: `${m.reason} · ${formatMoneyFromMinor(m.amount_minor)}`,
                              });
                            }}
                          >
                            Anular
                          </Button>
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
                          {s.closed_at ? formatDateTime(s.closed_at) : "—"}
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
                <th className="py-3 px-4 font-semibold">Cliente</th>
                <th className="py-3 px-4 font-semibold">Medio</th>
                <th className="py-3 px-4 font-semibold text-right">Importe</th>
                <th className="py-3 px-4 font-semibold">Estado</th>
                {(canVoidPay || canRefund) && (
                  <th className="py-3 px-4 font-semibold text-right">Acción</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--borde)] text-[14px]">
              {(data?.payments ?? []).map((p) => (
                <tr key={p.id}>
                  <td className="py-3 px-4">{formatDateTime(p.occurred_at)}</td>
                  <td className="py-3 px-4">
                    <Badge variant={p.kind === "refund" ? "warning" : "info"}>
                      {p.is_correction
                        ? "Corrección"
                        : p.kind === "refund"
                          ? "Devolución"
                          : "Cobro"}
                    </Badge>
                  </td>
                  <td className="py-3 px-4">{p.customers?.full_name ?? "—"}</td>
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
                  {(canVoidPay || canRefund) && (
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {canRefund &&
                        p.kind === "payment" &&
                        p.status === "confirmed" &&
                        refundableMinor(p.id, p.amount_minor) > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="tertiary"
                            disabled={!isOnline}
                            onClick={() => {
                              openPaymentForm("refund", p);
                            }}
                          >
                            Devolver
                          </Button>
                        )}
                      {canVoidPay &&
                        p.kind === "payment" &&
                        p.status === "confirmed" &&
                        isInClosedSession(p.cash_session_id) &&
                        refundableMinor(p.id, p.amount_minor) > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="tertiary"
                            disabled={!isOnline}
                            onClick={() => {
                              setCorrectionTarget({
                                kind: "payment",
                                id: p.id,
                                label: formatMoneyFromMinor(p.amount_minor),
                              });
                              setCorrectionAmount(
                                minorToInput(
                                  refundableMinor(p.id, p.amount_minor),
                                ),
                              );
                              setCorrectionReason("");
                              setCorrectionKey(crypto.randomUUID());
                            }}
                          >
                            Corregir registro
                          </Button>
                        )}
                      {canVoidPay &&
                        p.status === "confirmed" &&
                        !isInClosedSession(p.cash_session_id) && (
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
          {(data?.payments ?? []).length >= listLimit && (
            <div className="p-3 text-center">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setListLimit((n) => n + LIST_PAGE);
                }}
              >
                Ver más
              </Button>
            </div>
          )}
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
                  <td className="py-3 px-4">{formatDateTime(e.occurred_at)}</td>
                  <td className="py-3 px-4 font-medium">
                    {e.description}{" "}
                    {e.correction_of_expense_id && (
                      <Badge variant="warning">Corrección</Badge>
                    )}
                  </td>
                  <td className="py-3 px-4 text-[var(--texto-2)]">
                    {expCatMap.get(e.expense_category_id) ?? "—"}
                  </td>
                  <td className="py-3 px-4 text-right num-tabular font-semibold">
                    {e.correction_of_expense_id ? "- " : ""}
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
                      {e.status === "confirmed" &&
                        isInClosedSession(e.cash_session_id) &&
                        correctableExpense(e.id, e.amount_minor) > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="tertiary"
                            disabled={!isOnline}
                            onClick={() => {
                              setCorrectionTarget({
                                kind: "expense",
                                id: e.id,
                                label: e.description,
                              });
                              setCorrectionAmount(
                                minorToInput(
                                  correctableExpense(e.id, e.amount_minor),
                                ),
                              );
                              setCorrectionReason("");
                              setCorrectionKey(crypto.randomUUID());
                            }}
                          >
                            Corregir registro
                          </Button>
                        )}
                      {e.status === "confirmed" &&
                        !isInClosedSession(e.cash_session_id) && (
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
          {(data?.expenses ?? []).length >= listLimit && (
            <div className="p-3 text-center">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setListLimit((n) => n + LIST_PAGE);
                }}
              >
                Ver más
              </Button>
            </div>
          )}
        </Card>
      )}

      {tab === "reports" && canReports && data?.report && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            {(
              [
                { id: "day", label: "Día" },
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
            <Input
              type="date"
              aria-label="Fecha del reporte"
              className="w-auto h-9"
              value={reportDate}
              onChange={(e) => {
                if (e.target.value) setReportDate(e.target.value);
              }}
            />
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
                Resultado neto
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
              {data.report.corrections_minor > 0 && (
                <p className="mt-1 text-[12px] text-[var(--texto-3)]">
                  Además, correcciones de registros por{" "}
                  {formatMoneyFromMinor(data.report.corrections_minor)}
                </p>
              )}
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

          {data.inconsistencies.length > 0 && (
            <Card className="p-5 space-y-2">
              <h3 className="text-[15px] font-semibold">Registros a revisar</h3>
              <p className="text-[13px] text-[var(--texto-3)]">
                Nada se modifica solo. Corregí cada caso desde Cobros y
                devoluciones.
              </p>
              {data.inconsistencies.map((i) => (
                <div
                  key={`${i.issue}-${i.record_id}`}
                  className="flex justify-between gap-3 text-[13px]"
                >
                  <span>
                    {formatDateTime(i.occurred_at)} ·{" "}
                    {i.issue === "overpaid_appointment"
                      ? "Turno cobrado de más: devolvé o corregí el excedente"
                      : "Anulado después del cierre: revisá el arqueo de esa caja"}
                  </span>
                  <span className="num-tabular font-medium">
                    {formatMoneyFromMinor(i.amount_minor)}
                  </span>
                </div>
              ))}
            </Card>
          )}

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

      {tab === "catalogs" && (canManageMethods || canManageExp) && (
        <FinanceCatalogs
          wsId={wsId}
          canManageMethods={canManageMethods}
          canManageCategories={canManageExp}
        />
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

            {payKind === "refund" ? (
              <FormField label="Cobro original" htmlFor="pay-original" required>
                <select
                  id="pay-original"
                  value={refundOfId}
                  onChange={(e) => {
                    setRefundOfId(e.target.value);
                  }}
                  className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
                >
                  <option value="">Seleccionar cobro...</option>
                  {confirmedPayments.map((p) => (
                    <option key={p.id} value={p.id}>
                      {formatDateTime(p.occurred_at)} ·{" "}
                      {p.customers?.full_name ?? "Sin cliente"} ·{" "}
                      {formatMoneyFromMinor(p.amount_minor)}
                    </option>
                  ))}
                </select>
              </FormField>
            ) : (
              <>
                <FormField label="Turno asociado" htmlFor="pay-appt">
                  <select
                    id="pay-appt"
                    value={payApptId}
                    onChange={(e) => {
                      setPayApptId(e.target.value);
                    }}
                    className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
                  >
                    <option value="">Sin turno específico</option>
                    {(data?.appointments ?? []).map((a) => {
                      const cust = a.customers as typeof a.customers | null;
                      const veh = a.vehicles as typeof a.vehicles | null;
                      return (
                        <option key={a.id} value={a.id}>
                          {formatInZone(a.scheduled_start, "dd/MM", timeZone)} ·{" "}
                          {cust?.full_name ?? "Cliente"} ·{" "}
                          {veh
                            ? formatPlateForDisplay(
                                veh.plate_normalized,
                                veh.plate_format as PlateFormat,
                              )
                            : "—"}{" "}
                          · {formatMoneyFromMinor(a.total_minor)}
                        </option>
                      );
                    })}
                  </select>
                </FormField>
                {!payApptId && (data?.incomeCategories ?? []).length > 0 && (
                  <FormField label="Categoría de ingreso" htmlFor="pay-inc-cat">
                    <select
                      id="pay-inc-cat"
                      value={payIncomeCatId}
                      onChange={(e) => {
                        setPayIncomeCatId(e.target.value);
                      }}
                      className="w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
                    >
                      <option value="">Sin categoría</option>
                      {(data?.incomeCategories ?? []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </FormField>
                )}
              </>
            )}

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

            {refundNeedsReason && (
              <Alert variant="warning">
                Ese cobro es de una caja cerrada. Registrá una devolución solo
                si le devolvés dinero al cliente: el efectivo sale de la caja
                abierta hoy. Si fue un error de carga, usá “Corregir registro”.
              </Alert>
            )}

            <FormField
              label={refundNeedsReason ? "Motivo de la devolución" : "Notas"}
              htmlFor="pay-notes"
              required={refundNeedsReason}
            >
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
        open={Boolean(correctionTarget)}
        onOpenChange={(open) => {
          if (!open) setCorrectionTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Corregir {correctionTarget?.label}</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-4 space-y-3">
            <Alert variant="warning">
              La caja de ese registro ya cerró: su arqueo no cambia. Se agrega
              una corrección vinculada, con fecha de hoy, que no mueve efectivo.
              Si le devolvés dinero al cliente, registrá una devolución.
            </Alert>
            <FormField
              label="Importe a corregir (ARS)"
              htmlFor="correction-amt"
              required
            >
              <Input
                id="correction-amt"
                className="num-tabular"
                value={correctionAmount}
                onChange={(e) => {
                  setCorrectionAmount(e.target.value);
                }}
              />
            </FormField>
            <FormField label="Motivo" htmlFor="correction-reason" required>
              <Input
                id="correction-reason"
                placeholder="Ej. Se cargó dos veces"
                value={correctionReason}
                onChange={(e) => {
                  setCorrectionReason(e.target.value);
                }}
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setCorrectionTarget(null);
              }}
            >
              Volver
            </Button>
            <Button
              type="button"
              disabled={!isOnline || busy || correctionReason.trim().length < 3}
              onClick={() => {
                void handleCorrection();
              }}
            >
              Registrar corrección
            </Button>
          </DialogFooter>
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
