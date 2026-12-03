import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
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
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";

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
    by_payment_method: Array<{ method_name: string; net_minor: number }>;
  } | null;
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

  const [period, setPeriod] = useState<PeriodOption>("day");

  const dashQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "dashboard", { period, canReadFinance }),
    enabled: Boolean(supabase && wsId && canReadDashboard),
    queryFn: async () => {
      if (!supabase) return null;
      const todayStr = format(new Date(), "yyyy-MM-dd");
      const [sumRes, revRes] = await Promise.all([
        supabase.rpc("dashboard_summary", {
          p_workspace_id: wsId,
          p_period: period,
          p_ref_date: todayStr,
        }),
        canReadFinance
          ? supabase.rpc("revenue_series", {
              p_workspace_id: wsId,
              p_period: period,
              p_ref_date: todayStr,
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

        <div className="flex items-center gap-1.5">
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
        </div>
      </div>

      {/* KPIs Operativos */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="text-[12px] uppercase tracking-wide text-[var(--texto-3)]">
            Turnos en curso / activos
          </div>
          <div className="mt-1 font-display text-[26px] num-tabular">
            {summary.operations.active_count}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] uppercase tracking-wide text-[var(--texto-3)]">
            Vehículos entregados
          </div>
          <div className="mt-1 font-display text-[26px] num-tabular">
            {summary.operations.delivered_count}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] uppercase tracking-wide text-[var(--texto-3)]">
            Clientes nuevos vs recurrentes
          </div>
          <div className="mt-1 font-display text-[22px] num-tabular">
            {summary.customers.new_customers} /{" "}
            {summary.customers.returning_customers}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] uppercase tracking-wide text-[var(--texto-3)]">
            Duración estimada prom.
          </div>
          <div className="mt-1 font-display text-[26px] num-tabular">
            {summary.operations.avg_estimated_minutes} min
          </div>
        </Card>
      </div>

      {/* KPIs y gráfico financiero solo si dashboard.finance */}
      {summary.has_finance_access && summary.finance && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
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
            <Card className="p-4">
              <div className="text-[12px] uppercase tracking-wide text-[var(--texto-3)]">
                Saldo pendiente por cobrar
              </div>
              <div className="mt-1 font-display text-[24px] num-tabular">
                {formatMoneyFromMinor(summary.finance.pending_balance_minor)}
              </div>
            </Card>
          </div>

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
        <Card className="p-5 space-y-3">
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

        <Card className="p-5 space-y-3">
          <h2 className="text-[16px] font-semibold">
            Productividad por operario (puntos ponderados)
          </h2>
          {summary.productivity.length === 0 ? (
            <p className="text-[13px] text-[var(--texto-3)] py-8 text-center">
              Aún no hay operarios activos cargados.
            </p>
          ) : (
            <div className="space-y-2.5">
              {summary.productivity.map((emp) => (
                <div
                  key={emp.employee_id}
                  className="flex items-center justify-between border-b border-[var(--borde)] pb-2 last:border-b-0 text-[14px]"
                >
                  <div>
                    <div className="font-medium">{emp.employee_name}</div>
                    <div className="text-[12px] text-[var(--texto-3)]">
                      {emp.vehicles_count} vehículos atendidos
                    </div>
                  </div>
                  <Badge variant="info" className="num-tabular">
                    {emp.weighted_points} pts
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
