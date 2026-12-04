import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  usePermission,
  useWorkspace,
} from "@/features/workspaces/useWorkspace";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import { formatMoneyFromMinor } from "@/shared/lib/money";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { DEFAULT_TIME_ZONE, todayInZone } from "@/shared/lib/workspace-time";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";

type PeriodOption = "day" | "week" | "month";

interface DashboardSummaryPayload {
  period: string;
  timezone: string;
  has_finance_access: boolean;
  operations: {
    total_appointments: number;
    delivered_count: number;
    active_count: number;
    cancelled_count: number;
    avg_estimated_minutes: number;
    by_status: Record<string, number>;
  };
  productivity: Array<{
    employee_id: string;
    employee_name: string;
    vehicles_count: number;
    weighted_points: number;
  }>;
  customers: {
    new_customers: number;
    returning_customers: number;
  };
  finance: {
    gross_revenue_minor: number;
    refunds_minor: number;
    net_revenue_minor: number;
    expenses_minor: number;
    net_result_minor: number;
    avg_ticket_minor: number;
    pending_balance_minor: number;
    in_progress_balance_minor: number;
    corrections_minor: number;
    reservations: ReservationBalance;
    overdue_reservations: ReservationBalance;
    by_payment_method: Array<{ method_name: string; net_minor: number }>;
  } | null;
}

interface ReservationBalance {
  count: number;
  total_minor: number;
  advance_paid_minor: number;
  remaining_minor: number;
}

const STATUS_LABELS: Record<string, string> = {
  reserved: "Reservados",
  received: "Recibidos",
  in_progress: "En proceso",
  ready: "Listos",
  delivered: "Entregados",
  cancelled: "Cancelados",
  no_show: "Ausentes",
};

export function DashboardPage() {
  const { slug = "" } = useParams();
  const { activeWorkspace } = useWorkspace();
  const canReadDashboard = usePermission("dashboard.read");
  const canReadFinance = usePermission("dashboard.finance");
  const canReadJobs = usePermission("jobs.read_assigned");
  const supabase = getSupabaseClient();
  const wsId = activeWorkspace?.workspace_id ?? "";

  const timeZone = activeWorkspace?.timezone ?? DEFAULT_TIME_ZONE;

  const [period, setPeriod] = useState<PeriodOption>("day");
  // null = hoy en la zona del lavadero
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const refDate = pickedDate ?? todayInZone(timeZone);

  const dashQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "dashboard", {
      period,
      refDate,
      canReadFinance,
    }),
    placeholderData: keepPreviousData,
    enabled: Boolean(supabase && wsId && canReadDashboard),
    queryFn: async () => {
      if (!supabase) return null;
      const [sumRes, revRes] = await Promise.all([
        supabase.rpc("dashboard_summary", {
          p_workspace_id: wsId,
          p_period: period,
          p_ref_date: refDate,
        }),
        canReadFinance
          ? supabase.rpc("revenue_series", {
              p_workspace_id: wsId,
              p_period: period,
              p_ref_date: refDate,
            })
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (sumRes.error) throw sumRes.error;
      if (revRes.error) throw revRes.error;
      return {
        summary: sumRes.data as unknown as DashboardSummaryPayload,
        series: revRes.data,
      };
    },
  });

  // Operator sin dashboard.read va directo a su cola segura de trabajos asignados (D-08)
  if (!canReadDashboard && canReadJobs) {
    return <Navigate to={`/w/${slug}/trabajos`} replace />;
  }

  if (!canReadDashboard) {
    return (
      <Card>
        <EmptyState
          title="Acceso restringido"
          description="Tu rol no tiene permiso para ver indicadores del espacio."
        />
      </Card>
    );
  }

  if (dashQuery.isLoading) {
    return <LoadingSkeleton rows={6} />;
  }

  if (dashQuery.isError || !dashQuery.data?.summary) {
    return (
      <ErrorState
        description="No pudimos calcular los indicadores del lavadero."
        onRetry={() => {
          void dashQuery.refetch();
        }}
      />
    );
  }

  const { summary, series } = dashQuery.data;
  const statusData = Object.entries(summary.operations.by_status)
    .filter(([, count]) => count > 0)
    .map(([key, count]) => ({
      name: STATUS_LABELS[key] ?? key,
      cantidad: count,
    }));

  const seriesChartData = series.map((pt) => ({
    fecha: pt.bucket_date.slice(5),
    ingresos: pt.revenue_minor / 100,
    egresos: pt.expenses_minor / 100,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] leading-[32px]">
            {activeWorkspace?.name}
          </h1>
          <p className="text-[14px] text-[var(--texto-3)]">
            Panel operativo en tiempo real · Zona horaria {summary.timezone}
          </p>
        </div>

        <div className="flex items-center gap-1.5" data-tour="dashboard-period">
          {(
            [
              { id: "day", label: "Día" },
              { id: "week", label: "Semana" },
              { id: "month", label: "Mes" },
            ] as const
          ).map((opt) => (
            <Button
              key={opt.id}
              type="button"
              size="sm"
              variant={period === opt.id ? "primary" : "secondary"}
              onClick={() => {
                setPeriod(opt.id);
              }}
            >
              {opt.label}
            </Button>
          ))}
          <Input
            type="date"
            aria-label="Fecha del panel"
            className="w-auto h-9"
            value={refDate}
            onChange={(e) => {
              setPickedDate(e.target.value || null);
            }}
          />
        </div>
      </div>

      {/* KPIs Operativos (FR-DSH-01) */}
      <div
        className="grid grid-cols-2 lg:grid-cols-4 gap-4"
        data-tour="dashboard-ops-kpis"
      >
        {(
          [
            ["Turnos programados", summary.operations.total_appointments],
            ["Pendientes de recibir", summary.operations.by_status.reserved],
            ["Recibidos", summary.operations.by_status.received],
            ["En proceso", summary.operations.by_status.in_progress],
            ["Listos para retirar", summary.operations.by_status.ready],
            ["Vehículos entregados", summary.operations.delivered_count],
            ["Cancelados y ausentes", summary.operations.cancelled_count],
            [
              "Duración estimada prom.",
              `${String(summary.operations.avg_estimated_minutes)} min`,
            ],
          ] as const
        ).map(([label, value]) => (
          <Card key={label} className="p-4">
            <div className="text-[12px] uppercase tracking-wide text-[var(--texto-3)]">
              {label}
            </div>
            <div className="mt-1 font-display text-[26px] num-tabular">
              {value ?? 0}
            </div>
          </Card>
        ))}
      </div>

      {/* KPIs y gráfico financiero solo si dashboard.finance */}
      {summary.has_finance_access && summary.finance && (
        <>
          <div
            className="grid grid-cols-2 lg:grid-cols-3 gap-4"
            data-tour="dashboard-finance"
          >
            <Card className="p-4">
              <div className="text-[12px] uppercase tracking-wide text-[var(--texto-3)]">
                Ingresos netos
              </div>
              <div className="mt-1 font-display text-[24px] num-tabular">
                {formatMoneyFromMinor(summary.finance.net_revenue_minor)}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-[12px] uppercase tracking-wide text-[var(--texto-3)]">
                Egresos operativos
              </div>
              <div className="mt-1 font-display text-[24px] num-tabular">
                {formatMoneyFromMinor(summary.finance.expenses_minor)}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-[12px] uppercase tracking-wide text-[var(--texto-3)]">
                Resultado neto
              </div>
              <div className="mt-1 font-display text-[24px] num-tabular">
                {formatMoneyFromMinor(summary.finance.net_result_minor)}
              </div>
            </Card>
          </div>

          <div
            className="grid grid-cols-1 sm:grid-cols-3 gap-4"
            data-tour="dashboard-balances"
          >
            <Card className="p-4">
              <div className="text-[12px] uppercase tracking-wide text-[var(--texto-3)]">
                Pendiente de cobro
              </div>
              <div className="mt-1 font-display text-[24px] num-tabular">
                {formatMoneyFromMinor(summary.finance.pending_balance_minor)}
              </div>
              <p className="mt-1 text-[12px] text-[var(--texto-3)]">
                Vehículos entregados con saldo, a hoy.
              </p>
            </Card>
            <Card className="p-4">
              <div className="text-[12px] uppercase tracking-wide text-[var(--texto-3)]">
                Saldo de servicios en curso
              </div>
              <div className="mt-1 font-display text-[24px] num-tabular">
                {formatMoneyFromMinor(
                  summary.finance.in_progress_balance_minor,
                )}
              </div>
              <p className="mt-1 text-[12px] text-[var(--texto-3)]">
                Recibidos, en proceso y listos, a hoy.
              </p>
            </Card>
            <Card className="p-4">
              <div className="text-[12px] uppercase tracking-wide text-[var(--texto-3)]">
                Ingresos potenciales por reservas
              </div>
              <div className="mt-1 font-display text-[24px] num-tabular">
                {formatMoneyFromMinor(summary.finance.reservations.total_minor)}
              </div>
              <p className="mt-1 text-[12px] text-[var(--texto-3)]">
                {summary.finance.reservations.count} reservas del período ·
                anticipos cobrados{" "}
                {formatMoneyFromMinor(
                  summary.finance.reservations.advance_paid_minor,
                )}{" "}
                · resta{" "}
                {formatMoneyFromMinor(
                  summary.finance.reservations.remaining_minor,
                )}
              </p>
            </Card>
          </div>

          {summary.finance.overdue_reservations.count > 0 && (
            <Alert variant="warning">
              Reservas pendientes de resolución:{" "}
              {summary.finance.overdue_reservations.count} con horario vencido
              por{" "}
              {formatMoneyFromMinor(
                summary.finance.overdue_reservations.total_minor,
              )}
              . No suman a los ingresos potenciales: recibilas, cancelalas o
              marcalas como ausentes en la agenda.
            </Alert>
          )}

          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold">
                Evolución de ingresos vs egresos (ARS)
              </h2>
              <Badge variant="accent">Acceso financiero</Badge>
            </div>
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={seriesChartData}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="fecha" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="ingresos"
                    name="Ingresos"
                    stroke="#FF5A1F"
                    fill="rgba(255, 90, 31, 0.22)"
                  />
                  <Area
                    type="monotone"
                    dataKey="egresos"
                    name="Egresos"
                    stroke="#64748B"
                    fill="rgba(100, 116, 139, 0.18)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5 space-y-3" data-tour="dashboard-status-chart">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold">
              Vehículos por estado operativo
            </h2>
            <Link
              to={`/w/${slug}/agenda`}
              className="text-[13px] font-medium hover:underline"
              style={{ color: "var(--marca-espacio)" }}
            >
              Ver agenda
            </Link>
          </div>
          {statusData.length === 0 ? (
            <p className="text-[13px] text-[var(--texto-3)] py-8 text-center">
              Sin turnos registrados en este período.
            </p>
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={statusData}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar
                    dataKey="cantidad"
                    name="Turnos"
                    fill="#FF5A1F"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-3" data-tour="dashboard-productivity">
          <h2 className="text-[16px] font-semibold">
            Productividad por operario (puntos ponderados)
          </h2>
          {summary.productivity.length === 0 ? (
            <p className="text-[13px] text-[var(--texto-3)] py-8 text-center">
              Aún no hay operarios activos cargados.
            </p>
          ) : (
            <div
              className="w-full"
              style={{
                height: Math.max(160, summary.productivity.length * 44),
              }}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={summary.productivity.map((emp) => ({
                    name: `${emp.employee_name} (${String(emp.vehicles_count)})`,
                    puntos: emp.weighted_points,
                  }))}
                  layout="vertical"
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis type="number" tick={{ fontSize: 12 }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={150}
                    tick={{ fontSize: 12 }}
                  />
                  <Tooltip />
                  <Bar
                    dataKey="puntos"
                    name="Puntos"
                    fill="#64748B"
                    radius={[0, 6, 6, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="text-[12px] text-[var(--texto-3)]">
            Entre paréntesis, vehículos atendidos.
          </p>
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="text-[16px] font-semibold">
            Clientes nuevos y recurrentes
          </h2>
          {summary.customers.new_customers +
            summary.customers.returning_customers ===
          0 ? (
            <p className="text-[13px] text-[var(--texto-3)] py-8 text-center">
              Sin clientes en este período.
            </p>
          ) : (
            <div className="h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    {
                      name: "Nuevos",
                      clientes: summary.customers.new_customers,
                    },
                    {
                      name: "Recurrentes",
                      clientes: summary.customers.returning_customers,
                    },
                  ]}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar
                    dataKey="clientes"
                    name="Clientes"
                    fill="#FF5A1F"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
