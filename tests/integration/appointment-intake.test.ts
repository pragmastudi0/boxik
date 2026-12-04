import { describe, expect, it } from "vitest";
import { WS_A_ID, signInAs } from "./helpers/supabase";

const BOX_A1_ID = "50000000-0000-4000-8000-000000000001";
const SVC_A1_ID = "52000000-0000-4000-8000-000000000001";

/** Horario hábil (10:00 en Argentina, nunca domingo) a partir de N días. */
function businessSlot(daysAhead: number): string {
  const day = new Date(Date.now() + daysAhead * 86_400_000);
  if (day.getUTCDay() === 0) day.setUTCDate(day.getUTCDate() + 1);
  day.setUTCHours(13, 0, 0, 0);
  return day.toISOString();
}

function randomPlate(): string {
  const L = "ABCDEFGHJKLMNPRSTUVWXYZ";
  const l = () => L.charAt(Math.floor(Math.random() * L.length));
  const d = () => String(Math.floor(Math.random() * 10));
  return `${l()}${l()}${d()}${d()}${d()}${l()}${l()}`;
}

function tag(): string {
  return Math.random().toString(36).slice(2, 8);
}

type Client = Awaited<ReturnType<typeof signInAs>>["client"];

async function countCustomers(client: Client, name: string): Promise<number> {
  const { count, error } = await client
    .from("customers")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", WS_A_ID)
    .eq("full_name", name);
  if (error) throw error;
  return count ?? 0;
}

async function countPlate(client: Client, plate: string): Promise<number> {
  const { count, error } = await client
    .from("vehicles")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", WS_A_ID)
    .eq("plate_normalized", plate);
  if (error) throw error;
  return count ?? 0;
}

function appointmentIdOf(data: unknown): string | null {
  if (typeof data !== "object" || data === null) return null;
  const id = (data as Record<string, unknown>).appointment_id;
  return typeof id === "string" ? id : null;
}

async function cancel(client: Client, ids: Array<string | null>) {
  for (const id of new Set(ids)) {
    if (!id) continue;
    await client.rpc("cancel_appointment", {
      p_appointment_id: id,
      p_reason: "Limpieza test alta rápida",
    });
  }
}

describe("alta rápida integrada al turno: atomicidad y concurrencia", () => {
  it("doble clic o reintentos con la misma clave: un solo cliente, un solo vehículo y un solo turno", async () => {
    const { client: recepA } = await signInAs("recep.a@test.local");
    const name = `Cliente Doble ${tag()}`;
    const plate = randomPlate();
    const key = crypto.randomUUID();
    const call = () =>
      recepA.rpc("create_appointment_with_intake", {
        p_workspace_id: WS_A_ID,
        p_idempotency_key: key,
        p_new_customer: { full_name: name },
        p_new_vehicle: { plate_raw: plate, brand: "Fiat", model: "Uno" },
        p_scheduled_start: businessSlot(40 + Math.floor(Math.random() * 300)),
        p_service_ids: [SVC_A1_ID],
      });

    const results = await Promise.all([call(), call(), call(), call()]);
    for (const r of results) expect(r.error).toBeNull();
    const ids = results.map((r) => appointmentIdOf(r.data));
    expect(new Set(ids).size).toBe(1);
    expect(await countCustomers(recepA, name)).toBe(1);
    expect(await countPlate(recepA, plate)).toBe(1);

    await cancel(recepA, ids);
  });

  it("la misma patente nueva desde dos pantallas: una entra y la otra no deja cliente", async () => {
    const { client: recepA } = await signInAs("recep.a@test.local");
    const { client: ownerA } = await signInAs("owner.a@test.local");
    const plate = randomPlate();
    const names = [`Patente Uno ${tag()}`, `Patente Dos ${tag()}`];

    const results = await Promise.all(
      [recepA, ownerA].map((client, i) =>
        client.rpc("create_appointment_with_intake", {
          p_workspace_id: WS_A_ID,
          p_idempotency_key: crypto.randomUUID(),
          p_new_customer: { full_name: names[i] },
          p_new_vehicle: { plate_raw: plate, brand: "VW", model: "Gol" },
          p_scheduled_start: businessSlot(40 + Math.floor(Math.random() * 300)),
          p_service_ids: [SVC_A1_ID],
        }),
      ),
    );

    const ok = results.filter((r) => r.error === null);
    const dup = results.filter((r) =>
      r.error?.message.includes("vehicle_plate_already_registered"),
    );
    expect(ok).toHaveLength(1);
    expect(dup).toHaveLength(1);
    expect(await countPlate(recepA, plate)).toBe(1);
    const created = await Promise.all(
      names.map((n) => countCustomers(recepA, n)),
    );
    expect(created.reduce((a, b) => a + b, 0)).toBe(1);

    await cancel(
      recepA,
      results.map((r) => appointmentIdOf(r.data)),
    );
  });

  it("dos altas al mismo box y horario: la que pierde no deja cliente ni vehículo", async () => {
    const { client: recepA } = await signInAs("recep.a@test.local");
    const slot = businessSlot(400 + Math.floor(Math.random() * 1500));
    const entries = [0, 1].map(() => ({
      name: `Choque ${tag()}`,
      plate: randomPlate(),
    }));

    const results = await Promise.all(
      entries.map((e) =>
        recepA.rpc("create_appointment_with_intake", {
          p_workspace_id: WS_A_ID,
          p_idempotency_key: crypto.randomUUID(),
          p_new_customer: { full_name: e.name },
          p_new_vehicle: { plate_raw: e.plate, brand: "Ford", model: "Ka" },
          p_box_id: BOX_A1_ID,
          p_scheduled_start: slot,
          p_service_ids: [SVC_A1_ID],
        }),
      ),
    );

    const winners = results.flatMap((r, i) => (r.error === null ? [i] : []));
    const conflicts = results.filter((r) => r.error?.code === "23P01");
    expect(winners).toHaveLength(1);
    expect(conflicts).toHaveLength(1);

    for (const [i, e] of entries.entries()) {
      const expected = winners.includes(i) ? 1 : 0;
      expect(await countCustomers(recepA, e.name)).toBe(expected);
      expect(await countPlate(recepA, e.plate)).toBe(expected);
    }

    await cancel(
      recepA,
      results.map((r) => appointmentIdOf(r.data)),
    );
  });

  it("el Operador no puede usar la operación ni la búsqueda", async () => {
    const { client: operA } = await signInAs("oper.a@test.local");
    const search = await operA.rpc("search_intake", {
      p_workspace_id: WS_A_ID,
      p_term: "Cliente",
    });
    expect(search.error).toBeNull();
    expect(search.data).toEqual([]);

    const res = await operA.rpc("create_appointment_with_intake", {
      p_workspace_id: WS_A_ID,
      p_idempotency_key: crypto.randomUUID(),
      p_new_customer: { full_name: `Operador ${tag()}` },
      p_new_vehicle: { plate_raw: randomPlate(), brand: "Fiat", model: "Uno" },
      p_scheduled_start: businessSlot(60),
      p_service_ids: [SVC_A1_ID],
    });
    expect(res.error?.code).toBe("42501");
  });
});
