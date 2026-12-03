import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";

type CatalogTable =
  "payment_methods" | "expense_categories" | "income_categories";

interface CatalogRow {
  id: string;
  name: string;
  is_active: boolean;
  affects_cash_drawer?: boolean;
}

/** "Tarjeta Naranja" → "tarjeta_naranja" (formato exigido por la base). */
function toMethodCode(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
}

function CatalogCard({
  title,
  description,
  table,
  rows,
  wsId,
  onChanged,
}: {
  title: string;
  description: string;
  table: CatalogTable;
  rows: CatalogRow[];
  wsId: string;
  onChanged: () => Promise<void>;
}) {
  const supabase = getSupabaseClient();
  const isOnline = useOnlineStatus();
  const [newName, setNewName] = useState("");
  const [newIsCash, setNewIsCash] = useState(false);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  const run = async (
    action: () => PromiseLike<{ error: unknown }>,
    message: string,
  ): Promise<boolean> => {
    setBusy(true);
    try {
      const { error } = await action();
      if (error) {
        toast.error(mapDatabaseErrorMessage(error));
        return false;
      }
      toast.success(message);
      await onChanged();
      return true;
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = async () => {
    const name = newName.trim();
    if (!supabase || name.length < 2) {
      toast.error("Ingresá un nombre de al menos 2 letras.");
      return;
    }
    const ok = await run(
      () =>
        table === "payment_methods"
          ? supabase.from("payment_methods").insert({
              workspace_id: wsId,
              code: toMethodCode(name),
              name,
              affects_cash_drawer: newIsCash,
              sort_order: rows.length + 1,
            })
          : supabase.from(table).insert({ workspace_id: wsId, name }),
      "Agregado.",
    );
    if (ok) {
      setNewName("");
      setNewIsCash(false);
    }
  };

  const update = (
    id: string,
    patch: { name?: string; is_active?: boolean },
    message: string,
  ) => {
    if (!supabase) return Promise.resolve(false);
    return run(
      () =>
        supabase
          .from(table)
          .update(patch)
          .eq("workspace_id", wsId)
          .eq("id", id),
      message,
    );
  };

  return (
    <Card className="p-5 space-y-3">
      <div>
        <h3 className="text-[15px] font-semibold">{title}</h3>
        <p className="text-[13px] text-[var(--texto-3)]">{description}</p>
      </div>
      <div className="divide-y divide-[var(--borde)]">
        {rows.map((row) => (
          <div
            key={row.id}
            className="py-2 flex flex-wrap items-center justify-between gap-2 text-[14px]"
          >
            {editing?.id === row.id ? (
              <Input
                aria-label={`Nuevo nombre de ${row.name}`}
                className="flex-1 h-9"
                value={editing.name}
                onChange={(e) => {
                  setEditing({ id: row.id, name: e.target.value });
                }}
              />
            ) : (
              <span className="flex items-center gap-2">
                {row.name}
                {row.affects_cash_drawer && (
                  <Badge variant="info">Efectivo</Badge>
                )}
                {!row.is_active && <Badge variant="neutral">Inactivo</Badge>}
              </span>
            )}
            <span className="flex gap-1.5">
              {editing?.id === row.id ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={!isOnline || busy || editing.name.trim().length < 2}
                  onClick={() => {
                    void update(
                      row.id,
                      { name: editing.name.trim() },
                      "Nombre actualizado.",
                    ).then((ok) => {
                      if (ok) setEditing(null);
                    });
                  }}
                >
                  Guardar
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  onClick={() => {
                    setEditing({ id: row.id, name: row.name });
                  }}
                >
                  Renombrar
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="tertiary"
                disabled={!isOnline || busy}
                onClick={() => {
                  void update(
                    row.id,
                    { is_active: !row.is_active },
                    row.is_active ? "Desactivado." : "Activado.",
                  );
                }}
              >
                {row.is_active ? "Desactivar" : "Activar"}
              </Button>
            </span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label={`Agregar en ${title}`}
          className="flex-1 min-w-[160px] h-9"
          placeholder="Nombre"
          value={newName}
          onChange={(e) => {
            setNewName(e.target.value);
          }}
        />
        {table === "payment_methods" && (
          <label className="flex items-center gap-1.5 text-[13px]">
            <input
              type="checkbox"
              checked={newIsCash}
              onChange={(e) => {
                setNewIsCash(e.target.checked);
              }}
            />
            Mueve efectivo de la caja
          </label>
        )}
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={!isOnline || busy}
          onClick={() => {
            void handleAdd();
          }}
        >
          Agregar
        </Button>
      </div>
    </Card>
  );
}

/** Medios de pago y categorías configurables (FR-FIN-03, FR-FIN-05). */
export function FinanceCatalogs({
  wsId,
  canManageMethods,
  canManageCategories,
}: {
  wsId: string;
  canManageMethods: boolean;
  canManageCategories: boolean;
}) {
  const supabase = getSupabaseClient();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: workspaceQueryKey(wsId, "finance", "catalogs"),
    enabled: Boolean(supabase && wsId),
    queryFn: async () => {
      if (!supabase) return null;
      const [methods, expenses, incomes] = await Promise.all([
        supabase
          .from("payment_methods")
          .select("id, name, is_active, affects_cash_drawer")
          .eq("workspace_id", wsId)
          .order("sort_order", { ascending: true }),
        supabase
          .from("expense_categories")
          .select("id, name, is_active")
          .eq("workspace_id", wsId)
          .order("name", { ascending: true }),
        supabase
          .from("income_categories")
          .select("id, name, is_active")
          .eq("workspace_id", wsId)
          .order("name", { ascending: true }),
      ]);
      if (methods.error) throw methods.error;
      if (expenses.error) throw expenses.error;
      if (incomes.error) throw incomes.error;
      return {
        methods: methods.data,
        expenses: expenses.data,
        incomes: incomes.data,
      };
    },
  });

  const onChanged = async () => {
    await queryClient.invalidateQueries({
      queryKey: workspaceQueryKey(wsId, "finance"),
    });
  };

  if (query.isLoading) return <LoadingSkeleton rows={4} />;
  if (query.isError || !query.data) {
    return (
      <ErrorState
        description="No pudimos cargar los medios de pago y categorías."
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {canManageMethods && (
        <CatalogCard
          title="Medios de pago"
          description="Los inactivos dejan de ofrecerse, pero siguen en el historial."
          table="payment_methods"
          rows={query.data.methods}
          wsId={wsId}
          onChanged={onChanged}
        />
      )}
      {canManageCategories && (
        <CatalogCard
          title="Categorías de egresos"
          description="Insumos, sueldos, servicios y otros gastos."
          table="expense_categories"
          rows={query.data.expenses}
          wsId={wsId}
          onChanged={onChanged}
        />
      )}
      {canManageCategories && (
        <CatalogCard
          title="Categorías de ingresos"
          description="Para cobros que no corresponden a un turno."
          table="income_categories"
          rows={query.data.incomes}
          wsId={wsId}
          onChanged={onChanged}
        />
      )}
    </div>
  );
}
