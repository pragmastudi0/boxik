import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CreateAppointmentModal } from "../CreateAppointmentModal";

type RpcResult = { data: unknown; error: unknown };

const rpc =
  vi.fn<(name: string, args: Record<string, unknown>) => Promise<RpcResult>>();
let permissions = new Set<string>();

vi.mock("@/shared/lib/supabase", () => ({
  getSupabaseClient: () => ({ rpc }),
}));
vi.mock("@/features/workspaces/useWorkspace", () => ({
  usePermission: (code: string) => permissions.has(code),
}));
vi.mock("@/shared/hooks/useOnlineStatus", () => ({
  useOnlineStatus: () => true,
}));
vi.mock("@/features/agenda/AvailabilityPicker", () => ({
  AvailabilityPicker: () => null,
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const vehicle = (id: string, plate: string, exact = false) => ({
  id,
  plate_normalized: plate,
  plate_format: "mercosur_car",
  vehicle_type: "car",
  brand: "Fiat",
  model: "Cronos",
  color: null,
  plate_exact: exact,
});

// Datos que devolvería boxik.search_intake para cada término
function searchFor(term: string): unknown[] {
  const t = term.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (t === "AB123CD") {
    return [
      {
        customer_id: "c-ana",
        full_name: "Ana Recurrente",
        phone_e164: "+5491155443322",
        match: "plate_exact",
        vehicles: [vehicle("v-ana", "AB123CD", true)],
      },
    ];
  }
  if (t === "1155443322") {
    return [
      {
        customer_id: "c-ana",
        full_name: "Ana Recurrente",
        phone_e164: "+5491155443322",
        match: "phone",
        vehicles: [vehicle("v-ana", "AB123CD")],
      },
      {
        customer_id: "c-otra",
        full_name: "Ana Homónima",
        phone_e164: "+5491155443322",
        match: "phone",
        vehicles: [],
      },
    ];
  }
  if (t === "ANA") {
    return [
      {
        customer_id: "c-ana",
        full_name: "Ana Recurrente",
        phone_e164: null,
        match: "name",
        vehicles: [vehicle("v-ana", "AB123CD")],
      },
    ];
  }
  if (t === "AC999ZZ") {
    return [
      {
        customer_id: "c-tercero",
        full_name: "Tercero Titular",
        phone_e164: null,
        match: "plate_exact",
        vehicles: [vehicle("v-tercero", "AC999ZZ", true)],
      },
    ];
  }
  return [];
}

function setup({ perms }: { perms?: string[] } = {}) {
  permissions = new Set(
    perms ?? [
      "appointments.create",
      "appointments.receive",
      "customers.write",
      "vehicles.write",
    ],
  );
  const onCreated = vi.fn(() => Promise.resolve());
  const onOpenChange = vi.fn();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <CreateAppointmentModal
        open
        onOpenChange={onOpenChange}
        wsId="ws-a"
        timeZone="America/Argentina/Buenos_Aires"
        defaultDateStr="2027-03-02"
        boxes={[{ id: "box-1", name: "Box 1" }]}
        services={[
          {
            id: "svc-1",
            name: "Lavado",
            price_minor: 100000,
            estimated_minutes: 30,
          },
        ]}
        onCreated={onCreated}
      />
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), onCreated, onOpenChange };
}

function createCalls() {
  return rpc.mock.calls.filter(([n]) => n === "create_appointment_with_intake");
}

beforeEach(() => {
  rpc.mockReset();
  rpc.mockImplementation((name, args) => {
    if (name === "search_intake") {
      return Promise.resolve({
        data: searchFor(String(args.p_term)),
        error: null,
      });
    }
    if (name === "create_appointment_with_intake") {
      return Promise.resolve({
        data: { appointment_id: "a1", replayed: false },
        error: null,
      });
    }
    return Promise.resolve({ data: null, error: null });
  });
});

describe("Nuevo turno con alta rápida", () => {
  it("A: la patente exacta completa cliente y vehículo, y reserva sin altas", async () => {
    const { user, onCreated } = setup();
    await user.type(screen.getByLabelText(/Cliente y vehículo/), "ab 123 cd");

    const selected = await screen.findByTestId("intake-selected");
    expect(selected).toHaveTextContent("Ana Recurrente");
    expect(selected).toHaveTextContent("Encontrado por patente");
    expect(
      within(selected).getByRole("radio", { name: /AB 123 CD/ }),
    ).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("button", { name: "Confirmar turno" }));
    await waitFor(() => {
      expect(createCalls()).toHaveLength(1);
    });
    const args = createCalls()[0]?.[1];
    expect(args).toMatchObject({
      p_workspace_id: "ws-a",
      p_customer_id: "c-ana",
      p_vehicle_id: "v-ana",
      p_new_customer: undefined,
      p_new_vehicle: undefined,
      p_service_ids: ["svc-1"],
    });
    expect(String(args?.p_idempotency_key)).toMatch(/^[0-9a-f-]{36}$/);
    expect(onCreated).toHaveBeenCalled();
  });

  it("D: un teléfono con varios clientes los muestra y no elige por la persona", async () => {
    const { user } = setup();
    await user.type(
      screen.getByLabelText(/Cliente y vehículo/),
      "11 5544 3322",
    );
    expect(
      await screen.findByText(
        /2 clientes encontrados: elegí el que corresponde/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Ana Homónima")).toBeInTheDocument();
    expect(screen.queryByTestId("intake-selected")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Confirmar turno" }));
    expect(createCalls()).toHaveLength(0);

    // Elegir a la homónima: no tiene vehículos, se registra uno para ella
    await user.click(screen.getByRole("button", { name: /Ana Homónima/ }));
    expect(screen.getByText("Vehículo nuevo")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Registrar vehículo y turno" }),
    ).toBeInTheDocument();
  });

  it("B: cliente existente con un vehículo nuevo, sin duplicar el cliente", async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText(/Cliente y vehículo/), "ana");
    await user.click(
      await screen.findByRole("button", { name: /Ana Recurrente/ }),
    );
    await user.click(
      screen.getByRole("radio", { name: "Registrar otro vehículo" }),
    );

    await user.type(screen.getByLabelText(/Número de patente/), "AE 456 FG");
    await user.type(screen.getByLabelText(/^Marca/), "Toyota");
    await user.type(screen.getByLabelText(/^Modelo/), "Etios");
    await user.click(
      screen.getByRole("button", { name: "Registrar vehículo y turno" }),
    );

    await waitFor(() => {
      expect(createCalls()).toHaveLength(1);
    });
    expect(createCalls()[0]?.[1]).toMatchObject({
      p_customer_id: "c-ana",
      p_new_customer: undefined,
      p_vehicle_id: undefined,
      p_new_vehicle: {
        plate_raw: "AE 456 FG",
        plate_format: "mercosur_car",
        brand: "Toyota",
        model: "Etios",
      },
    });
  });

  it("C: sin coincidencias registra cliente, vehículo y turno en una sola operación", async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText(/Cliente y vehículo/), "AD 111 AA");
    await user.click(
      await screen.findByRole("button", {
        name: "Registrar nuevo cliente y vehículo",
      }),
    );
    // La patente buscada queda precargada
    expect(screen.getByLabelText(/Número de patente/)).toHaveValue("AD 111 AA");
    await user.type(screen.getByLabelText(/Nombre y apellido/), "Nora Nueva");
    await user.type(screen.getByLabelText(/^Teléfono/), "11 6677 8899");
    await user.type(screen.getByLabelText(/^Marca/), "Renault");
    await user.type(screen.getByLabelText(/^Modelo/), "Kwid");

    const submit = screen.getByRole("button", {
      name: "Registrar cliente, vehículo y turno",
    });
    await user.click(submit);
    await waitFor(() => {
      expect(createCalls()).toHaveLength(1);
    });
    expect(createCalls()[0]?.[1]).toMatchObject({
      p_customer_id: undefined,
      p_new_customer: {
        full_name: "Nora Nueva",
        phone_e164: "+541166778899",
      },
      p_vehicle_id: undefined,
      p_new_vehicle: { plate_format: "mercosur_car", brand: "Renault" },
    });
  });

  it("vehículo sin patente: no pide número", async () => {
    const { user } = setup();
    await user.type(
      screen.getByLabelText(/Cliente y vehículo/),
      "Zulma Trailer",
    );
    await user.click(
      await screen.findByRole("button", {
        name: "Registrar nuevo cliente y vehículo",
      }),
    );
    expect(screen.getByLabelText(/Nombre y apellido/)).toHaveValue(
      "Zulma Trailer",
    );
    await user.selectOptions(screen.getByLabelText(/^Patente/), "unplated");
    expect(screen.getByLabelText(/Número de patente/)).toBeDisabled();
    await user.type(screen.getByLabelText(/^Marca/), "Zanella");
    await user.type(screen.getByLabelText(/^Modelo/), "Carro");
    await user.click(
      screen.getByRole("button", {
        name: "Registrar cliente, vehículo y turno",
      }),
    );
    await waitFor(() => {
      expect(createCalls()).toHaveLength(1);
    });
    expect(createCalls()[0]?.[1]).toMatchObject({
      p_new_vehicle: { plate_format: "unplated", plate_raw: null },
    });
  });

  it("E: una patente de otro titular avisa, no duplica y bloquea la confirmación", async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText(/Cliente y vehículo/), "ana");
    await user.click(
      await screen.findByRole("button", { name: /Ana Recurrente/ }),
    );
    await user.click(
      screen.getByRole("radio", { name: "Registrar otro vehículo" }),
    );
    await user.type(screen.getByLabelText(/Número de patente/), "AC999ZZ");
    await user.type(screen.getByLabelText(/^Marca/), "VW");
    await user.type(screen.getByLabelText(/^Modelo/), "Gol");

    const warning = await screen.findByTestId("intake-plate-conflict");
    expect(warning).toHaveTextContent("Tercero Titular");
    await user.click(
      screen.getByRole("button", { name: "Registrar vehículo y turno" }),
    );
    expect(createCalls()).toHaveLength(0);

    // Usar el titular registrado: no se transfiere nada
    await user.click(
      within(warning).getByRole("button", {
        name: "Usar el titular registrado",
      }),
    );
    expect(screen.getByTestId("intake-selected")).toHaveTextContent(
      "Tercero Titular",
    );
    expect(rpc.mock.calls.some(([n]) => n === "transfer_vehicle_owner")).toBe(
      false,
    );
  });

  it("sin permiso de alta no ofrece registrar clientes ni vehículos", async () => {
    const { user } = setup({ perms: ["appointments.create"] });
    await user.type(screen.getByLabelText(/Cliente y vehículo/), "AD 111 AA");
    expect(
      await screen.findByText(
        /Tu rol no permite registrar clientes o vehículos/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "Registrar nuevo cliente y vehículo",
      }),
    ).not.toBeInTheDocument();
  });

  it("cancelar no escribe nada", async () => {
    const { user, onOpenChange } = setup();
    await user.type(screen.getByLabelText(/Cliente y vehículo/), "AD 111 AA");
    await user.click(
      await screen.findByRole("button", {
        name: "Registrar nuevo cliente y vehículo",
      }),
    );
    await user.type(screen.getByLabelText(/Nombre y apellido/), "Nadie");
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(rpc.mock.calls.every(([n]) => n === "search_intake")).toBe(true);
  });

  it("un error de la reserva conserva lo cargado y reintenta con la misma clave", async () => {
    rpc.mockImplementation((name, args) => {
      if (name === "search_intake") {
        return Promise.resolve({
          data: searchFor(String(args.p_term)),
          error: null,
        });
      }
      return Promise.resolve({
        data: null,
        error: { code: "23P01", message: "conflicting key value" },
      });
    });
    const { user, onOpenChange } = setup();
    await user.type(screen.getByLabelText(/Cliente y vehículo/), "AD 111 AA");
    await user.click(
      await screen.findByRole("button", {
        name: "Registrar nuevo cliente y vehículo",
      }),
    );
    await user.type(screen.getByLabelText(/Nombre y apellido/), "Nora Nueva");
    await user.type(screen.getByLabelText(/^Marca/), "Renault");
    await user.type(screen.getByLabelText(/^Modelo/), "Kwid");
    const submit = screen.getByRole("button", {
      name: "Registrar cliente, vehículo y turno",
    });
    await user.click(submit);
    await waitFor(() => {
      expect(createCalls()).toHaveLength(1);
    });
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(screen.getByLabelText(/Nombre y apellido/)).toHaveValue(
      "Nora Nueva",
    );

    await user.click(submit);
    await waitFor(() => {
      expect(createCalls()).toHaveLength(2);
    });
    expect(createCalls()[1]?.[1].p_idempotency_key).toBe(
      createCalls()[0]?.[1].p_idempotency_key,
    );
  });

  it("recepción: el botón lo dice", async () => {
    const { user } = setup();
    await user.click(screen.getByLabelText(/Recepción directa/));
    await user.type(screen.getByLabelText(/Cliente y vehículo/), "AB123CD");
    await screen.findByTestId("intake-selected");
    expect(
      screen.getByRole("button", { name: "Confirmar recepción" }),
    ).toBeInTheDocument();
  });
});
