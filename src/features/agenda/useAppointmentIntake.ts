import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import {
  EMPTY_CUSTOMER,
  EMPTY_VEHICLE,
  draftsFromTerm,
  findExactPlate,
  parseIntakeResults,
  validateNewCustomer,
  validateNewVehicle,
  type IntakeCustomer,
  type IntakeVehicle,
  type NewCustomerDraft,
  type NewCustomerPayload,
  type NewVehicleDraft,
  type NewVehiclePayload,
} from "@/features/agenda/intake-model";
import { usePermission } from "@/features/workspaces/useWorkspace";
import { useDebouncedValue } from "@/shared/hooks/useDebouncedValue";
import { mapDatabaseErrorMessage } from "@/shared/lib/errors";
import { workspaceQueryKey } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";

export type CustomerSelection =
  { kind: "existing"; customer: IntakeCustomer } | { kind: "new" };

export type VehicleSelection =
  { kind: "existing"; vehicle: IntakeVehicle } | { kind: "new" };

export interface IntakeSelection {
  customer: CustomerSelection;
  vehicle: VehicleSelection | null;
}

export interface IntakePayload {
  customerId?: string;
  newCustomer?: NewCustomerPayload;
  vehicleId?: string;
  newVehicle?: NewVehiclePayload;
}

const MIN_TERM = 2;

/** Busca dentro del workspace con los permisos de la persona (RLS). Nunca descarga la cartera. */
function useIntakeSearch(wsId: string, term: string, enabled: boolean) {
  const supabase = getSupabaseClient();
  return useQuery({
    queryKey: workspaceQueryKey(wsId, "agenda", "intake-search", term),
    enabled: Boolean(supabase && wsId && enabled && term.length >= MIN_TERM),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    queryFn: async () => {
      if (!supabase) return [];
      const { data, error } = await supabase.rpc("search_intake", {
        p_workspace_id: wsId,
        p_term: term,
      });
      if (error) throw error;
      return parseIntakeResults(data);
    },
  });
}

export function useAppointmentIntake(wsId: string) {
  const supabase = getSupabaseClient();
  const queryClient = useQueryClient();
  const canCreateCustomer = usePermission("customers.write");
  const canCreateVehicle = usePermission("vehicles.write");

  const [term, setTerm] = useState("");
  const [selection, setSelection] = useState<IntakeSelection | null>(null);
  // Término cuya autoselección la persona descartó con "Cambiar"
  const [dismissedTerm, setDismissedTerm] = useState<string | null>(null);
  const [customerDraft, setCustomerDraft] =
    useState<NewCustomerDraft>(EMPTY_CUSTOMER);
  const [vehicleDraft, setVehicleDraft] =
    useState<NewVehicleDraft>(EMPTY_VEHICLE);
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);

  const trimmed = term.trim();
  const debouncedTerm = useDebouncedValue(trimmed, 300);
  const searchActive = selection === null;
  const search = useIntakeSearch(wsId, debouncedTerm, searchActive);
  const results =
    searchActive && debouncedTerm.length >= MIN_TERM ? (search.data ?? []) : [];
  const settled =
    debouncedTerm === trimmed && !search.isFetching && search.isSuccess;

  // Escenario A: patente exacta con un solo titular, mientras la persona no la descarte
  const exact =
    searchActive && settled && dismissedTerm !== debouncedTerm
      ? findExactPlate(results)
      : null;
  const effective: IntakeSelection | null =
    selection ??
    (exact
      ? {
          customer: { kind: "existing", customer: exact.customer },
          vehicle: { kind: "existing", vehicle: exact.vehicle },
        }
      : null);
  const autoSelected = selection === null && exact !== null;

  const customerCheck =
    effective?.customer.kind === "new"
      ? validateNewCustomer(customerDraft)
      : null;
  const vehicleCheck =
    effective?.vehicle?.kind === "new"
      ? validateNewVehicle(vehicleDraft)
      : null;

  // Patente nueva que ya existe en el workspace (escenarios E y duplicados)
  const newPlate =
    vehicleCheck?.ok === true
      ? (vehicleCheck.value.plate_normalized ?? "")
      : "";
  const debouncedPlate = useDebouncedValue(newPlate, 300);
  const plateSearch = useIntakeSearch(
    wsId,
    debouncedPlate,
    debouncedPlate.length >= 4,
  );
  const plateOwner =
    newPlate && debouncedPlate === newPlate && plateSearch.data
      ? findExactPlate(plateSearch.data)
      : null;

  // Teléfono nuevo que ya tiene otro cliente: se avisa y se ofrece usarlo, sin bloquear.
  // Se compara por el número nacional (últimos 10 dígitos): +54 9 11… y +54 11… son el mismo.
  const newPhone =
    customerCheck?.ok === true
      ? (customerCheck.value.phone_e164 ?? "").replace(/\D/g, "").slice(-10)
      : "";
  const debouncedPhone = useDebouncedValue(newPhone, 300);
  const phoneSearch = useIntakeSearch(
    wsId,
    debouncedPhone,
    debouncedPhone.length >= 8,
  );
  const phoneMatches =
    newPhone && debouncedPhone === newPhone
      ? (phoneSearch.data ?? []).filter((c) =>
          (c.phone_e164 ?? "").replace(/\D/g, "").endsWith(newPhone),
        )
      : [];

  const selectedCustomerId =
    effective?.customer.kind === "existing"
      ? effective.customer.customer.customer_id
      : null;
  const plateConflict = plateOwner
    ? {
        owner: plateOwner.customer,
        vehicle: plateOwner.vehicle,
        sameCustomer: plateOwner.customer.customer_id === selectedCustomerId,
      }
    : null;

  let payload: IntakePayload | null = null;
  let blocker: string | null = null;
  if (!effective) {
    blocker = "Buscá y elegí el cliente y el vehículo.";
  } else if (!effective.vehicle) {
    blocker = "Elegí el vehículo o registrá uno nuevo.";
  } else if (customerCheck && !customerCheck.ok) {
    blocker = "Revisá los datos del cliente nuevo.";
  } else if (vehicleCheck && !vehicleCheck.ok) {
    blocker = "Revisá los datos del vehículo nuevo.";
  } else if (plateConflict) {
    blocker = "Esa patente ya está registrada: usá el vehículo existente.";
  } else {
    payload = {
      ...(effective.customer.kind === "existing"
        ? { customerId: effective.customer.customer.customer_id }
        : customerCheck?.ok
          ? { newCustomer: customerCheck.value }
          : {}),
      ...(effective.vehicle.kind === "existing"
        ? { vehicleId: effective.vehicle.vehicle.id }
        : vehicleCheck?.ok
          ? { newVehicle: vehicleCheck.value }
          : {}),
    };
  }

  const chooseCustomer = (customer: IntakeCustomer) => {
    const only = customer.vehicles.length === 1 ? customer.vehicles[0] : null;
    setSelection({
      customer: { kind: "existing", customer },
      // Un solo vehículo: relación inequívoca. Sin vehículos: hay que registrarlo.
      vehicle: only
        ? { kind: "existing", vehicle: only }
        : customer.vehicles.length === 0 && canCreateVehicle
          ? { kind: "new" }
          : null,
    });
    if (customer.vehicles.length === 0) {
      setVehicleDraft(draftsFromTerm(trimmed).vehicle);
    }
  };

  const chooseVehicle = (customer: IntakeCustomer, vehicle: IntakeVehicle) => {
    setSelection({
      customer: { kind: "existing", customer },
      vehicle: { kind: "existing", vehicle },
    });
  };

  const startNewVehicle = (customer: IntakeCustomer) => {
    setSelection({
      customer: { kind: "existing", customer },
      vehicle: { kind: "new" },
    });
    setVehicleDraft(
      effective?.vehicle?.kind === "new"
        ? vehicleDraft
        : draftsFromTerm(trimmed).vehicle,
    );
  };

  const startNewCustomerAndVehicle = () => {
    const drafts = draftsFromTerm(trimmed);
    setCustomerDraft(drafts.customer);
    setVehicleDraft(drafts.vehicle);
    setSelection({ customer: { kind: "new" }, vehicle: { kind: "new" } });
  };

  const pickVehicle = (vehicle: IntakeVehicle) => {
    if (effective?.customer.kind !== "existing") return;
    setSelection({
      customer: effective.customer,
      vehicle: { kind: "existing", vehicle },
    });
  };

  const pickNewVehicle = () => {
    if (effective?.customer.kind !== "existing") return;
    startNewVehicle(effective.customer.customer);
  };

  const clear = () => {
    setSelection(null);
    setDismissedTerm(debouncedTerm);
    setTransferError(null);
  };

  const changeTerm = (next: string) => {
    setTerm(next);
    setDismissedTerm(null);
  };

  /** Escenario E: usar el vehículo con su titular registrado, sin tocar la titularidad. */
  const keepRegisteredOwner = () => {
    if (!plateConflict) return;
    chooseVehicle(plateConflict.owner, plateConflict.vehicle);
  };

  /** Escenario E: cambio de titularidad explícito, con motivo, mediante la RPC existente. */
  const transferToSelected = async (reason: string): Promise<boolean> => {
    if (!supabase || !plateConflict || !selectedCustomerId) return false;
    if (effective?.customer.kind !== "existing") return false;
    const target = effective.customer.customer;
    setTransferBusy(true);
    setTransferError(null);
    try {
      const { error } = await supabase.rpc("transfer_vehicle_owner", {
        p_vehicle_id: plateConflict.vehicle.id,
        p_new_customer_id: selectedCustomerId,
        p_reason: reason.trim(),
      });
      if (error) {
        setTransferError(mapDatabaseErrorMessage(error));
        return false;
      }
      await queryClient.invalidateQueries({
        queryKey: workspaceQueryKey(wsId, "agenda", "intake-search"),
      });
      chooseVehicle(target, { ...plateConflict.vehicle, plate_exact: true });
      return true;
    } finally {
      setTransferBusy(false);
    }
  };

  const selectPhoneCustomer = (customer: IntakeCustomer) => {
    setSelection({
      customer: { kind: "existing", customer },
      vehicle: { kind: "new" },
    });
  };

  return {
    term,
    changeTerm,
    debouncedTerm,
    searching:
      searchActive &&
      trimmed.length >= MIN_TERM &&
      (trimmed !== debouncedTerm || search.isFetching),
    searchError: search.isError,
    results,
    selection: effective,
    autoSelected,
    canCreateCustomer,
    canCreateVehicle,
    customerDraft,
    setCustomerDraft,
    vehicleDraft,
    setVehicleDraft,
    customerErrors:
      customerCheck && !customerCheck.ok ? customerCheck.errors : {},
    vehicleErrors: vehicleCheck && !vehicleCheck.ok ? vehicleCheck.errors : {},
    plateConflict,
    phoneMatches,
    payload,
    blocker,
    chooseCustomer,
    chooseVehicle,
    startNewVehicle,
    startNewCustomerAndVehicle,
    pickVehicle,
    pickNewVehicle,
    clear,
    keepRegisteredOwner,
    transferToSelected,
    transferBusy,
    transferError,
    selectPhoneCustomer,
    minTerm: MIN_TERM,
  };
}

export type AppointmentIntake = ReturnType<typeof useAppointmentIntake>;
