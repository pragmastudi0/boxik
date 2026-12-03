import { describe, expect, it } from "vitest";
import {
  WS_A_ID,
  WS_B_ID,
  WS_C_SUSPENDED_ID,
  signInAs,
} from "./helpers/supabase";

const BOX_A1_ID = "50000000-0000-4000-8000-000000000001";
const SVC_A1_ID = "52000000-0000-4000-8000-000000000001";
const CUST_A1_ID = "53000000-0000-4000-8000-000000000001";
const VEH_A1_ID = "54000000-0000-4000-8000-000000000001";
const CUST_A2_ID = "53000000-0000-4000-8000-000000000002";
const VEH_A2_ID = "54000000-0000-4000-8000-000000000002";

describe("integración operativa, concurrencia y finanzas (Fases 3-7)", () => {
  it("rechaza exactamente 1 de 2 reservas concurrentes sobre mismo box y horario (23P01)", async () => {
    const { client: recepA } = await signInAs("recep.a@test.local");
    const randomDays = 30 + Math.floor(Math.random() * 240);
    const slotIso = new Date(
      Date.now() + randomDays * 24 * 60 * 60 * 1000,
    ).toISOString();

    const results = await Promise.all([
      recepA.rpc("create_appointment", {
        p_workspace_id: WS_A_ID,
        p_customer_id: CUST_A1_ID,
        p_vehicle_id: VEH_A1_ID,
        p_box_id: BOX_A1_ID,
        p_scheduled_start: slotIso,
        p_service_ids: [SVC_A1_ID],
      }),
      recepA.rpc("create_appointment", {
        p_workspace_id: WS_A_ID,
        p_customer_id: CUST_A2_ID,
        p_vehicle_id: VEH_A2_ID,
        p_box_id: BOX_A1_ID,
        p_scheduled_start: slotIso,
        p_service_ids: [SVC_A1_ID],
      }),
    ]);

    const successes = results.filter((r) => r.error === null);
    const conflicts = results.filter((r) => r.error?.code === "23P01");
    expect(successes).toHaveLength(1);
    expect(conflicts).toHaveLength(1);

    const createdId = successes[0]?.data;
    if (createdId) {
      await recepA.rpc("cancel_appointment", {
        p_appointment_id: createdId,
        p_reason: "Limpieza test concurrencia",
      });
    }
  });

  it("idempotencia de cobros: doble llamada con igual idempotency_key devuelve mismo id y no duplica", async () => {
    const { client: finA } = await signInAs("fin.a@test.local");
    const { data: methods } = await finA
      .from("payment_methods")
      .select("id")
      .eq("workspace_id", WS_A_ID)
      .eq("code", "qr")
      .single();

    const qrId = methods?.id ?? "";
    expect(qrId).toBeTruthy();
    const idemKey = `int-idemp-${crypto.randomUUID()}`;

    const [r1, r2] = await Promise.all([
      finA.rpc("register_payment", {
        p_workspace_id: WS_A_ID,
        p_payment_method_id: qrId,
        p_amount_minor: 120000,
        p_idempotency_key: idemKey,
        p_notes: "Prueba idempotencia",
      }),
      finA.rpc("register_payment", {
        p_workspace_id: WS_A_ID,
        p_payment_method_id: qrId,
        p_amount_minor: 120000,
        p_idempotency_key: idemKey,
        p_notes: "Prueba idempotencia",
      }),
    ]);

    expect(r1.error).toBeNull();
    expect(r2.error).toBeNull();
    expect(r1.data).toBeTruthy();
    expect(r1.data).toBe(r2.data);

    const { data: rows } = await finA
      .from("payments")
      .select("id")
      .eq("workspace_id", WS_A_ID)
      .eq("idempotency_key", idemKey);
    expect(rows ?? []).toHaveLength(1);
  });

  it("ciclo completo de caja en Org B: apertura, cobro efectivo + QR, egreso, retiro interno y arqueo exacto", async () => {
    const { client: ownerB } = await signInAs("owner.b@test.local");
    const [{ data: reg }, { data: pms }, { data: cats }] = await Promise.all([
      ownerB
        .from("cash_registers")
        .select("id")
        .eq("workspace_id", WS_B_ID)
        .limit(1)
        .single(),
      ownerB
        .from("payment_methods")
        .select("id, code")
        .eq("workspace_id", WS_B_ID),
      ownerB
        .from("expense_categories")
        .select("id")
        .eq("workspace_id", WS_B_ID)
        .limit(1)
        .single(),
    ]);

    const cashPm = (pms ?? []).find((m) => m.code === "cash")?.id ?? "";
    const qrPm = (pms ?? []).find((m) => m.code === "qr")?.id ?? "";
    expect(reg?.id).toBeTruthy();
    expect(cashPm).toBeTruthy();
    expect(qrPm).toBeTruthy();
    expect(cats?.id).toBeTruthy();

    const { data: sessionId, error: openErr } = await ownerB.rpc(
      "open_cash_session",
      {
        p_workspace_id: WS_B_ID,
        p_cash_register_id: reg?.id ?? "",
        p_opening_float_minor: 1_000_000,
      },
    );
    expect(openErr).toBeNull();
    expect(sessionId).toBeTruthy();

    const { error: p1Err } = await ownerB.rpc("register_payment", {
      p_workspace_id: WS_B_ID,
      p_payment_method_id: cashPm,
      p_amount_minor: 2_500_000,
      p_idempotency_key: `b-cash-${crypto.randomUUID()}`,
    });
    expect(p1Err).toBeNull();

    const { error: p2Err } = await ownerB.rpc("register_payment", {
      p_workspace_id: WS_B_ID,
      p_payment_method_id: qrPm,
      p_amount_minor: 1_000_000,
      p_idempotency_key: `b-qr-${crypto.randomUUID()}`,
    });
    expect(p2Err).toBeNull();

    const { error: eErr } = await ownerB.rpc("register_expense", {
      p_workspace_id: WS_B_ID,
      p_expense_category_id: cats?.id ?? "",
      p_payment_method_id: cashPm,
      p_amount_minor: 300_000,
      p_description: "Paños microfibra",
      p_idempotency_key: `b-exp-${crypto.randomUUID()}`,
    });
    expect(eErr).toBeNull();

    const { error: mErr } = await ownerB.rpc("register_cash_movement", {
      p_workspace_id: WS_B_ID,
      p_cash_session_id: sessionId ?? "",
      p_movement_type: "withdrawal",
      p_amount_minor: 200_000,
      p_reason: "Retiro parcial",
      p_idempotency_key: `b-mov-${crypto.randomUUID()}`,
    });
    expect(mErr).toBeNull();

    // Esperado = 1_000_000 + 2_500_000 - 300_000 - 200_000 = 3_000_000 centavos
    const { data: closeRes, error: closeErr } = await ownerB.rpc(
      "close_cash_session",
      {
        p_cash_session_id: sessionId ?? "",
        p_counted_cash_minor: 3_000_000,
      },
    );
    expect(closeErr).toBeNull();
    const summary = closeRes as {
      expected_cash_minor: number;
      difference_minor: number;
    };
    expect(summary.expected_cash_minor).toBe(3_000_000);
    expect(summary.difference_minor).toBe(0);
  });

  it("D-08 Operador obtiene solo trabajos asignados sin PII comercial y no puede cobrar", async () => {
    const { client: operA } = await signInAs("oper.a@test.local");
    const { data: jobs, error } = await operA.rpc("get_my_assigned_jobs", {
      p_workspace_id: WS_A_ID,
      p_include_completed: false,
    });
    expect(error).toBeNull();
    expect((jobs ?? []).length).toBeGreaterThanOrEqual(1);
    const first = (jobs ?? [])[0];
    expect(first).toBeDefined();
    expect("phone_e164" in (first as Record<string, unknown>)).toBe(false);
    expect("email" in (first as Record<string, unknown>)).toBe(false);

    const { data: custDirect } = await operA.from("customers").select("id");
    expect(custDirect ?? []).toHaveLength(0);

    const { error: finErr } = await operA.rpc("dashboard_summary", {
      p_workspace_id: WS_A_ID,
      p_period: "day",
    });
    expect(finErr?.code).toBe("42501");
  });

  it("D-06 Owner suspendido exporta payload operativo completo sin reactivar el espacio", async () => {
    const { client: ownerSusp } = await signInAs("owner.suspended@test.local");
    const { data, error } = await ownerSusp.rpc(
      "export_suspended_workspace_data",
      { p_workspace_id: WS_C_SUSPENDED_ID },
    );
    expect(error).toBeNull();
    const payload = data as Record<string, unknown>;
    expect(payload.export_scope).toBe("full_workspace_data");
    expect(Array.isArray(payload.customers)).toBe(true);
    expect(Array.isArray(payload.appointments)).toBe(true);
    expect(Array.isArray(payload.payments)).toBe(true);
  });
});
