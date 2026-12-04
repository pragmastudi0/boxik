import { useRef, useState } from "react";
import {
  MATCH_LABEL,
  type IntakeCustomer,
  type IntakeVehicle,
  type PlateMode,
} from "@/features/agenda/intake-model";
import type { AppointmentIntake } from "@/features/agenda/useAppointmentIntake";
import { VEHICLE_TYPES } from "@/features/vehicles/vehicle-options";
import { formatPlateForDisplay } from "@/shared/lib/plate";
import { cn } from "@/shared/lib/cn";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { FormField } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

const SELECT_CLASS =
  "w-full h-10 rounded-[8px] border border-[var(--borde-campo)] bg-[var(--superficie)] px-3 text-[14px]";

const PLATE_MODES: Array<{ value: PlateMode; label: string }> = [
  { value: "auto", label: "Argentina (se reconoce sola)" },
  { value: "other_foreign", label: "Extranjera / especial" },
  { value: "unplated", label: "Sin patente" },
];

function vehicleLabel(v: IntakeVehicle): string {
  return `${formatPlateForDisplay(v.plate_normalized, v.plate_format)} · ${v.brand} ${v.model}`;
}

/** Mueve el foco entre las opciones con las flechas, como una lista. */
function moveFocus(e: React.KeyboardEvent<HTMLElement>) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const options = Array.from(
    e.currentTarget.querySelectorAll<HTMLElement>("[data-intake-option]"),
  );
  if (options.length === 0) return;
  e.preventDefault();
  const current = options.indexOf(document.activeElement as HTMLElement);
  const next =
    e.key === "ArrowDown"
      ? Math.min(current + 1, options.length - 1)
      : current - 1;
  if (next < 0) {
    e.currentTarget.querySelector<HTMLInputElement>("#ag-search")?.focus();
    return;
  }
  options[next]?.focus();
}

const OPTION_CLASS =
  "focus-boxik w-full min-h-[44px] text-left rounded-[8px] px-3 py-2 text-[14px] border border-transparent hover:bg-black/[0.04] hover:border-[var(--borde)] cursor-pointer";

function SearchResults({
  intake,
  showErrors,
}: {
  intake: AppointmentIntake;
  showErrors: boolean;
}) {
  const { results, searching, debouncedTerm, minTerm } = intake;
  const typed = intake.term.trim().length >= minTerm;
  const canCreateBoth = intake.canCreateCustomer && intake.canCreateVehicle;

  return (
    <div className="space-y-2">
      <div aria-live="polite" className="text-[12px] text-[var(--texto-3)]">
        {searching
          ? "Buscando…"
          : intake.searchError
            ? "No pudimos buscar. Revisá la conexión e intentá de nuevo."
            : typed && debouncedTerm.length >= minTerm
              ? results.length === 0
                ? "No hay clientes ni vehículos con ese dato."
                : results.length === 1
                  ? "1 cliente encontrado."
                  : `${String(results.length)} clientes encontrados: elegí el que corresponde.`
              : showErrors
                ? "Buscá y elegí el cliente y el vehículo."
                : "Escribí al menos 2 caracteres."}
      </div>

      {results.length > 0 && (
        <ul
          className="space-y-1.5 max-h-64 overflow-y-auto"
          aria-label="Resultados de la búsqueda"
        >
          {results.map((c) => (
            <ResultCustomer key={c.customer_id} customer={c} intake={intake} />
          ))}
        </ul>
      )}

      {typed && !searching && canCreateBoth && (
        <Button
          type="button"
          variant={results.length === 0 ? "primary" : "secondary"}
          size="sm"
          data-intake-option=""
          className="w-full sm:w-auto min-h-[44px] md:min-h-0"
          onClick={intake.startNewCustomerAndVehicle}
        >
          Registrar nuevo cliente y vehículo
        </Button>
      )}
      {typed && !searching && results.length === 0 && !canCreateBoth && (
        <p className="text-[12px] text-[var(--texto-3)]">
          Tu rol no permite registrar clientes o vehículos. Pedí que los den de
          alta antes de reservar.
        </p>
      )}
    </div>
  );
}

function ResultCustomer({
  customer,
  intake,
}: {
  customer: IntakeCustomer;
  intake: AppointmentIntake;
}) {
  return (
    <li className="rounded-[10px] border border-[var(--borde)] p-1.5">
      <button
        type="button"
        data-intake-option=""
        className={OPTION_CLASS}
        onClick={() => {
          intake.chooseCustomer(customer);
        }}
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold">{customer.full_name}</span>
          {customer.phone_e164 && (
            <span className="text-[12px] text-[var(--texto-3)] num-tabular">
              {customer.phone_e164}
            </span>
          )}
          <Badge
            variant={customer.match === "plate_exact" ? "success" : "neutral"}
          >
            {MATCH_LABEL[customer.match]}
          </Badge>
        </span>
      </button>
      {customer.vehicles.length > 0 && (
        <ul className="mt-1 space-y-1 pl-3" aria-label="Vehículos del cliente">
          {customer.vehicles.map((v) => (
            <li key={v.id}>
              <button
                type="button"
                data-intake-option=""
                className={cn(OPTION_CLASS, "py-1.5 text-[13px]")}
                onClick={() => {
                  intake.chooseVehicle(customer, v);
                }}
              >
                <span className="num-tabular font-medium">
                  {vehicleLabel(v)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function NewCustomerFields({
  intake,
  showErrors,
}: {
  intake: AppointmentIntake;
  showErrors: boolean;
}) {
  const d = intake.customerDraft;
  const errors = showErrors ? intake.customerErrors : {};
  return (
    <fieldset className="space-y-3">
      <legend className="text-[13px] font-semibold mb-2">Cliente nuevo</legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <FormField
          label="Nombre y apellido"
          htmlFor="ag-new-name"
          required
          error={errors.fullName}
        >
          <Input
            id="ag-new-name"
            autoComplete="off"
            value={d.fullName}
            onChange={(e) => {
              intake.setCustomerDraft({ ...d, fullName: e.target.value });
            }}
          />
        </FormField>
        <FormField
          label="Teléfono"
          htmlFor="ag-new-phone"
          optional
          error={errors.phone}
          hint="Con código de área, ej. 11 5544 3322"
        >
          <Input
            id="ag-new-phone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={d.phone}
            onChange={(e) => {
              intake.setCustomerDraft({ ...d, phone: e.target.value });
            }}
          />
        </FormField>
      </div>
      {intake.phoneMatches.length > 0 && (
        <Alert variant="warning" className="flex-col items-stretch">
          <span>
            Ese teléfono ya está registrado a nombre de{" "}
            {intake.phoneMatches.map((c) => c.full_name).join(" y ")}. Si es la
            misma persona, usá el cliente existente para no duplicarlo.
          </span>
          <span className="flex flex-wrap gap-2">
            {intake.phoneMatches.map((c) => (
              <Button
                key={c.customer_id}
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  intake.selectPhoneCustomer(c);
                }}
              >
                Usar a {c.full_name}
              </Button>
            ))}
          </span>
        </Alert>
      )}
    </fieldset>
  );
}

function NewVehicleFields({
  intake,
  showErrors,
}: {
  intake: AppointmentIntake;
  showErrors: boolean;
}) {
  const d = intake.vehicleDraft;
  const errors = showErrors ? intake.vehicleErrors : {};
  const unplated = d.plateMode === "unplated";
  return (
    <fieldset className="space-y-3">
      <legend className="text-[13px] font-semibold mb-2">Vehículo nuevo</legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <FormField label="Patente" htmlFor="ag-new-plate-mode">
          <select
            id="ag-new-plate-mode"
            className={SELECT_CLASS}
            value={d.plateMode}
            onChange={(e) => {
              intake.setVehicleDraft({
                ...d,
                plateMode: e.target.value as PlateMode,
              });
            }}
          >
            {PLATE_MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </FormField>
        <FormField
          label="Número de patente"
          htmlFor="ag-new-plate"
          required={!unplated}
          error={unplated ? undefined : errors.plate}
        >
          <Input
            id="ag-new-plate"
            autoComplete="off"
            autoCapitalize="characters"
            disabled={unplated}
            placeholder={unplated ? "Sin patente" : "AB 123 CD"}
            value={unplated ? "" : d.plate}
            onChange={(e) => {
              intake.setVehicleDraft({ ...d, plate: e.target.value });
            }}
          />
        </FormField>
        <FormField
          label="Marca"
          htmlFor="ag-new-brand"
          required
          error={errors.brand}
        >
          <Input
            id="ag-new-brand"
            autoComplete="off"
            value={d.brand}
            onChange={(e) => {
              intake.setVehicleDraft({ ...d, brand: e.target.value });
            }}
          />
        </FormField>
        <FormField
          label="Modelo"
          htmlFor="ag-new-model"
          required
          error={errors.model}
        >
          <Input
            id="ag-new-model"
            autoComplete="off"
            value={d.model}
            onChange={(e) => {
              intake.setVehicleDraft({ ...d, model: e.target.value });
            }}
          />
        </FormField>
        <FormField label="Tipo" htmlFor="ag-new-type">
          <select
            id="ag-new-type"
            className={SELECT_CLASS}
            value={d.vehicleType}
            onChange={(e) => {
              intake.setVehicleDraft({
                ...d,
                vehicleType: e.target.value as typeof d.vehicleType,
              });
            }}
          >
            {VEHICLE_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Color" htmlFor="ag-new-color" optional>
          <Input
            id="ag-new-color"
            autoComplete="off"
            value={d.color}
            onChange={(e) => {
              intake.setVehicleDraft({ ...d, color: e.target.value });
            }}
          />
        </FormField>
      </div>
      <PlateConflict intake={intake} />
    </fieldset>
  );
}

/** Escenario E: la patente ya existe. Nunca se duplica ni se cambia el titular sin pedirlo. */
function PlateConflict({ intake }: { intake: AppointmentIntake }) {
  const [transferring, setTransferring] = useState(false);
  const [reason, setReason] = useState("");
  const conflict = intake.plateConflict;
  if (!conflict) return null;
  const plate = vehicleLabel(conflict.vehicle);
  const target =
    intake.selection?.customer.kind === "existing"
      ? intake.selection.customer.customer
      : null;

  if (conflict.sameCustomer) {
    return (
      <Alert variant="info" className="flex-col items-stretch">
        <span>Este cliente ya tiene registrado {plate}.</span>
        <span>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={intake.keepRegisteredOwner}
          >
            Usar ese vehículo
          </Button>
        </span>
      </Alert>
    );
  }

  return (
    <Alert
      variant="warning"
      className="flex-col items-stretch"
      data-testid="intake-plate-conflict"
    >
      <span>
        La patente {plate} ya está registrada a nombre de{" "}
        <strong>{conflict.owner.full_name}</strong>. No se crea un vehículo
        duplicado ni se cambia su titular automáticamente.
      </span>
      <span className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={intake.keepRegisteredOwner}
        >
          Usar el titular registrado
        </Button>
        {target && intake.canCreateVehicle && !transferring && (
          <Button
            type="button"
            size="sm"
            variant="tertiary"
            onClick={() => {
              setTransferring(true);
            }}
          >
            Transferir titularidad a {target.full_name}
          </Button>
        )}
      </span>
      {target && transferring && (
        <span className="space-y-2">
          <FormField
            label="Motivo del cambio de titular (queda auditado)"
            htmlFor="ag-transfer-reason"
            error={intake.transferError ?? undefined}
          >
            <Input
              id="ag-transfer-reason"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
              }}
            />
          </FormField>
          <span className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={reason.trim().length < 3}
              loading={intake.transferBusy}
              onClick={() => {
                void intake.transferToSelected(reason).then((ok) => {
                  if (ok) setTransferring(false);
                });
              }}
            >
              Confirmar transferencia
            </Button>
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={() => {
                setTransferring(false);
              }}
            >
              Volver
            </Button>
          </span>
          <span className="block text-[12px]">
            La transferencia se registra en el momento, aunque después no
            confirmes el turno.
          </span>
        </span>
      )}
    </Alert>
  );
}

function SelectedSummary({
  intake,
  showErrors,
}: {
  intake: AppointmentIntake;
  showErrors: boolean;
}) {
  const sel = intake.selection;
  if (!sel) return null;
  const customer =
    sel.customer.kind === "existing" ? sel.customer.customer : null;
  const vehicle = sel.vehicle;

  return (
    <div
      className="rounded-[10px] border border-[var(--borde)] bg-[var(--superficie-sutil)] p-3 space-y-3"
      data-testid="intake-selected"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {customer ? (
            <>
              <div className="text-[12px] text-[var(--texto-3)]">Cliente</div>
              <div className="font-semibold truncate">{customer.full_name}</div>
              {customer.phone_e164 && (
                <div className="text-[12px] text-[var(--texto-3)] num-tabular">
                  {customer.phone_e164}
                </div>
              )}
            </>
          ) : (
            <div className="font-semibold">Cliente y vehículo nuevos</div>
          )}
          {intake.autoSelected && (
            <div className="mt-1">
              <Badge variant="success">Encontrado por patente</Badge>
            </div>
          )}
        </div>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={intake.clear}
        >
          Cambiar
        </Button>
      </div>

      {customer && (
        <div
          role="radiogroup"
          aria-label="Vehículo"
          className="flex flex-wrap gap-2"
        >
          {customer.vehicles.map((v) => {
            const active =
              vehicle?.kind === "existing" && vehicle.vehicle.id === v.id;
            return (
              <button
                key={v.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={cn(
                  "focus-boxik min-h-[44px] md:min-h-9 rounded-[8px] border px-3 text-[13px] num-tabular cursor-pointer",
                  active
                    ? "border-[var(--accion)] bg-[var(--naranja-claro)] text-[var(--naranja-profundo)] font-semibold"
                    : "border-[var(--borde-campo)] hover:bg-black/[0.03]",
                )}
                onClick={() => {
                  intake.pickVehicle(v);
                }}
              >
                {vehicleLabel(v)}
              </button>
            );
          })}
          {intake.canCreateVehicle && (
            <button
              type="button"
              role="radio"
              aria-checked={vehicle?.kind === "new"}
              className={cn(
                "focus-boxik min-h-[44px] md:min-h-9 rounded-[8px] border border-dashed px-3 text-[13px] cursor-pointer",
                vehicle?.kind === "new"
                  ? "border-[var(--accion)] bg-[var(--naranja-claro)] text-[var(--naranja-profundo)] font-semibold"
                  : "border-[var(--borde-campo)] hover:bg-black/[0.03]",
              )}
              onClick={intake.pickNewVehicle}
            >
              {customer.vehicles.length === 0
                ? "Registrar vehículo"
                : "Registrar otro vehículo"}
            </button>
          )}
        </div>
      )}
      {customer && !vehicle && showErrors && (
        <p role="alert" className="text-[12px] text-[var(--cancelado)]">
          Elegí el vehículo o registrá uno nuevo.
        </p>
      )}

      {sel.customer.kind === "new" && (
        <NewCustomerFields intake={intake} showErrors={showErrors} />
      )}
      {vehicle?.kind === "new" && (
        <NewVehicleFields intake={intake} showErrors={showErrors} />
      )}
    </div>
  );
}

/** Cliente y vehículo del turno: buscar, elegir o registrar en el momento. */
export function IntakePicker({
  intake,
  showErrors,
  searchRef,
}: {
  intake: AppointmentIntake;
  showErrors: boolean;
  searchRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const fallbackRef = useRef<HTMLInputElement>(null);
  const ref = searchRef ?? fallbackRef;

  if (intake.selection) {
    return (
      <div data-tour="appointment-customer">
        <SelectedSummary intake={intake} showErrors={showErrors} />
      </div>
    );
  }

  return (
    <div
      className="space-y-2"
      data-tour="appointment-customer"
      onKeyDown={moveFocus}
    >
      <div data-tour="appointment-search">
        <FormField
          label="Cliente y vehículo"
          htmlFor="ag-search"
          required
          hint="Buscá por patente, teléfono o nombre."
        >
          <Input
            ref={ref}
            id="ag-search"
            type="search"
            autoComplete="off"
            placeholder="Ej.: AB 123 CD, 11 5544 3322 o Ana Pérez"
            value={intake.term}
            aria-describedby="ag-search-status"
            onChange={(e) => {
              intake.changeTerm(e.target.value);
            }}
            onKeyDown={(e) => {
              // Enter no envía el formulario desde el buscador
              if (e.key === "Enter") e.preventDefault();
            }}
          />
        </FormField>
      </div>
      <div id="ag-search-status">
        <SearchResults intake={intake} showErrors={showErrors} />
      </div>
    </div>
  );
}
