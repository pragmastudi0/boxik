import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingSkeleton } from "@/shared/components/LoadingSkeleton";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";
import { todayInZone } from "@/shared/lib/workspace-time";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { FormField } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

const WEEKDAY_NAMES = [
  "Domingo",
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
];

// Mismo horario que aplica check_availability cuando el día no está configurado
const DEFAULT_OPENS = "08:00";
const DEFAULT_CLOSES = "19:00";

interface DayHours {
  opens: string;
  closes: string;
  closed: boolean;
}

function formatDateOnly(dateStr: string): string {
  return dateStr.split("-").reverse().join("/");
}

export function AvailabilitySettingsSection({
  wsId,
  timeZone,
}: {
  wsId: string;
  timeZone: string;
}) {
  const isOnline = useOnlineStatus();
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const [newBoxName, setNewBoxName] = useState("");
  const [editingBox, setEditingBox] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [hourDrafts, setHourDrafts] = useState<Record<number, DayHours>>({});
  const [excDate, setExcDate] = useState("");
  const [excClosed, setExcClosed] = useState(true);
  const [excOpens, setExcOpens] = useState(DEFAULT_OPENS);
  const [excCloses, setExcCloses] = useState(DEFAULT_CLOSES);
  const [excReason, setExcReason] = useState("");
  const [busy, setBusy] = useState(false);

  const availQuery = useQuery({
    queryKey: workspaceQueryKey(wsId, "availability-settings"),
    enabled: Boolean(supabase && wsId),
    queryFn: async () => {
      if (!supabase) return null;
      const [locs, boxes, hours, exceptions] = await Promise.all([
        supabase
          .from("locations")
          .select("id")
          .eq("workspace_id", wsId)
          .eq("is_default", true)
          .limit(1),
        supabase
          .from("boxes")
          .select("id, name, sort_order, is_active")
          .eq("workspace_id", wsId)
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true }),
        supabase
          .from("business_hours")
          .select("id, weekday, opens_at, closes_at, is_closed")
          .eq("workspace_id", wsId)
          .order("weekday", { ascending: true }),
        supabase
          .from("schedule_exceptions")
          .select("id, exception_date, is_closed, opens_at, closes_at, reason")
          .eq("workspace_id", wsId)
          .gte("exception_date", todayInZone(timeZone))
          .order("exception_date", { ascending: true }),
      ]);
      if (locs.error) throw locs.error;
      if (boxes.error) throw boxes.error;
      if (hours.error) throw hours.error;
      if (exceptions.error) throw exceptions.error;
      return {
        defaultLocationId: locs.data[0]?.id ?? null,
        boxes: boxes.data,
        hours: hours.data,
        exceptions: exceptions.data,
      };
    },
  });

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
      // La agenda usa boxes y horarios: se refresca todo el espacio
      await queryClient.invalidateQueries({
        queryKey: workspaceQueryKey(wsId),
      });
      toast.success(message);
      return true;
    } finally {
      setBusy(false);
    }
  };

  if (availQuery.isLoading) return <LoadingSkeleton rows={3} />;
  if (availQuery.isError || !availQuery.data || !supabase) {
    return (
      <ErrorState
        description="No pudimos cargar los boxes y horarios."
        onRetry={() => {
          void availQuery.refetch();
        }}
      />
    );
  }

  const { boxes, hours, exceptions, defaultLocationId } = availQuery.data;
  const hoursMap = new Map(hours.map((h) => [h.weekday, h]));

  const handleCreateBox = async () => {
    if (!defaultLocationId || newBoxName.trim().length < 1) return;
    const ok = await run(
      () =>
        supabase.from("boxes").insert({
          workspace_id: wsId,
          location_id: defaultLocationId,
          name: newBoxName.trim(),
          sort_order: boxes.length + 1,
        }),
      "Box agregado.",
    );
    if (ok) setNewBoxName("");
  };

  const updateBox = (
    id: string,
    patch: { name?: string; is_active?: boolean },
    message: string,
  ) =>
    run(
      () =>
        supabase
          .from("boxes")
          .update(patch)
          .eq("id", id)
          .eq("workspace_id", wsId),
      message,
    );

  const handleSaveDay = async (weekday: number, day: DayHours) => {
    if (!day.closed && (!day.opens || !day.closes || day.closes <= day.opens)) {
      toast.error(
        "El horario de cierre tiene que ser posterior al de apertura.",
      );
      return;
    }
    const existing = hoursMap.get(weekday);
    const values = {
      opens_at: day.opens || DEFAULT_OPENS,
      closes_at: day.closes || DEFAULT_CLOSES,
      is_closed: day.closed,
    };
    const ok = await run(
      () =>
        existing
          ? supabase
              .from("business_hours")
              .update(values)
              .eq("id", existing.id)
              .eq("workspace_id", wsId)
          : supabase
              .from("business_hours")
              .insert({ workspace_id: wsId, weekday, ...values }),
      "Horario guardado.",
    );
    if (ok) {
      setHourDrafts((prev) =>
        Object.fromEntries(
          Object.entries(prev).filter(([wd]) => Number(wd) !== weekday),
        ),
      );
    }
  };

  const handleAddException = async () => {
    if (!excDate) {
      toast.error("Elegí la fecha de la excepción.");
      return;
    }
    if (!excClosed && excCloses <= excOpens) {
      toast.error(
        "El horario de cierre tiene que ser posterior al de apertura.",
      );
      return;
    }
    const ok = await run(
      () =>
        supabase.from("schedule_exceptions").insert({
          workspace_id: wsId,
          exception_date: excDate,
          is_closed: excClosed,
          opens_at: excClosed ? null : excOpens,
          closes_at: excClosed ? null : excCloses,
          reason: excReason.trim() || null,
        }),
      "Excepción agregada.",
    );
    if (ok) {
      setExcDate("");
      setExcReason("");
      setExcClosed(true);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Card className="p-5 space-y-4">
        <h2 className="text-[16px] font-semibold">Boxes de trabajo</h2>
        <div className="flex gap-2">
          <Input
            aria-label="Nombre del nuevo box"
            placeholder="Ej. Box 3 · Pulido"
            value={newBoxName}
            onChange={(e) => {
              setNewBoxName(e.target.value);
            }}
          />
          <Button
            type="button"
            disabled={!isOnline || busy || !newBoxName.trim()}
            onClick={() => {
              void handleCreateBox();
            }}
          >
            Agregar
          </Button>
        </div>
        <div className="space-y-2">
          {boxes.map((b) => (
            <div
              key={b.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--borde)] px-3 py-2 text-[14px]"
            >
              {editingBox?.id === b.id ? (
                <Input
                  aria-label={`Nuevo nombre de ${b.name}`}
                  className="flex-1 h-9"
                  value={editingBox.name}
                  onChange={(e) => {
                    setEditingBox({ id: b.id, name: e.target.value });
                  }}
                />
              ) : (
                <span className="font-medium">{b.name}</span>
              )}
              <div className="flex items-center gap-2">
                <Badge variant={b.is_active ? "success" : "neutral"}>
                  {b.is_active ? "Activo" : "Inactivo"}
                </Badge>
                {editingBox?.id === b.id ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={!isOnline || busy || !editingBox.name.trim()}
                    onClick={() => {
                      void updateBox(
                        b.id,
                        { name: editingBox.name.trim() },
                        "Box renombrado.",
                      ).then((ok) => {
                        if (ok) setEditingBox(null);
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
                      setEditingBox({ id: b.id, name: b.name });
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
                    void updateBox(
                      b.id,
                      { is_active: !b.is_active },
                      b.is_active ? "Box desactivado." : "Box activado.",
                    );
                  }}
                >
                  {b.is_active ? "Desactivar" : "Activar"}
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-5 space-y-3">
        <h2 className="text-[16px] font-semibold">Horarios semanales</h2>
        <div className="space-y-2">
          {WEEKDAY_NAMES.map((label, wd) => {
            const saved = hoursMap.get(wd);
            const day: DayHours = hourDrafts[wd] ?? {
              opens: (saved?.opens_at ?? DEFAULT_OPENS).slice(0, 5),
              closes: (saved?.closes_at ?? DEFAULT_CLOSES).slice(0, 5),
              closed: saved ? saved.is_closed : wd === 0,
            };
            const setDay = (patch: Partial<DayHours>) => {
              setHourDrafts((prev) => ({
                ...prev,
                [wd]: { ...day, ...patch },
              }));
            };
            return (
              <div
                key={label}
                className="flex flex-wrap items-center gap-2 rounded-[8px] border border-[var(--borde)] px-3 py-2 text-[13px]"
              >
                <span className="font-medium w-20">{label}</span>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={!day.closed}
                    onChange={(e) => {
                      setDay({ closed: !e.target.checked });
                    }}
                  />
                  Abierto
                </label>
                <Input
                  type="time"
                  aria-label={`Apertura del ${label}`}
                  className="w-auto h-8"
                  disabled={day.closed}
                  value={day.opens}
                  onChange={(e) => {
                    setDay({ opens: e.target.value });
                  }}
                />
                <Input
                  type="time"
                  aria-label={`Cierre del ${label}`}
                  className="w-auto h-8"
                  disabled={day.closed}
                  value={day.closes}
                  onChange={(e) => {
                    setDay({ closes: e.target.value });
                  }}
                />
                {hourDrafts[wd] && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={!isOnline || busy}
                    onClick={() => {
                      void handleSaveDay(wd, day);
                    }}
                  >
                    Guardar
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <Card className="p-5 space-y-3 lg:col-span-2">
        <div>
          <h2 className="text-[16px] font-semibold">
            Feriados y horarios especiales
          </h2>
          <p className="text-[13px] text-[var(--texto-3)]">
            Reemplazan el horario semanal en la fecha indicada.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <FormField label="Fecha" htmlFor="exc-date">
            <Input
              id="exc-date"
              type="date"
              value={excDate}
              onChange={(e) => {
                setExcDate(e.target.value);
              }}
            />
          </FormField>
          <FormField label="Atención" htmlFor="exc-closed">
            <select
              id="exc-closed"
              value={excClosed ? "closed" : "open"}
              onChange={(e) => {
                setExcClosed(e.target.value === "closed");
              }}
              className="h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]"
            >
              <option value="closed">Cerrado</option>
              <option value="open">Horario especial</option>
            </select>
          </FormField>
          {!excClosed && (
            <>
              <FormField label="Abre" htmlFor="exc-opens">
                <Input
                  id="exc-opens"
                  type="time"
                  value={excOpens}
                  onChange={(e) => {
                    setExcOpens(e.target.value);
                  }}
                />
              </FormField>
              <FormField label="Cierra" htmlFor="exc-closes">
                <Input
                  id="exc-closes"
                  type="time"
                  value={excCloses}
                  onChange={(e) => {
                    setExcCloses(e.target.value);
                  }}
                />
              </FormField>
            </>
          )}
          <FormField label="Motivo" htmlFor="exc-reason" optional>
            <Input
              id="exc-reason"
              placeholder="Ej. Navidad"
              value={excReason}
              onChange={(e) => {
                setExcReason(e.target.value);
              }}
            />
          </FormField>
          <Button
            type="button"
            variant="secondary"
            disabled={!isOnline || busy}
            onClick={() => {
              void handleAddException();
            }}
          >
            Agregar fecha
          </Button>
        </div>
        {exceptions.length === 0 ? (
          <p className="text-[13px] text-[var(--texto-3)]">
            No hay fechas especiales cargadas.
          </p>
        ) : (
          <div className="space-y-2">
            {exceptions.map((ex) => (
              <div
                key={ex.id}
                className="flex items-center justify-between gap-2 rounded-[8px] border border-[var(--borde)] px-3 py-2 text-[13px]"
              >
                <span>
                  <span className="font-medium num-tabular">
                    {formatDateOnly(ex.exception_date)}
                  </span>{" "}
                  ·{" "}
                  {ex.is_closed
                    ? "Cerrado"
                    : `${(ex.opens_at ?? "").slice(0, 5)} a ${(ex.closes_at ?? "").slice(0, 5)}`}
                  {ex.reason ? ` · ${ex.reason}` : ""}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  disabled={!isOnline || busy}
                  onClick={() => {
                    void run(
                      () =>
                        supabase
                          .from("schedule_exceptions")
                          .delete()
                          .eq("id", ex.id)
                          .eq("workspace_id", wsId),
                      "Fecha quitada.",
                    );
                  }}
                >
                  Quitar
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
