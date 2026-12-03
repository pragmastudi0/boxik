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

/** Horario hábil (10:00 en Argentina, nunca domingo) a partir de N días. */
function businessSlot(daysAhead: number): string {
  const day = new Date(Date.now() + daysAhead * 86_400_000);
  if (day.getUTCDay() === 0) day.setUTCDate(day.getUTCDate() + 1);
  day.setUTCHours(13, 0, 0, 0);
  return day.toISOString();
}

describe("integración operativa, concurrencia y finanzas (Fases 3-7)", () => {
  it("rechaza exactamente 1 de 2 reservas concurrentes sobre mismo box y horario (23P01)", async () => {
    const { client: recepA } = await signInAs("recep.a@test.local");
    const randomDays = 30 + Math.floor(Math.random() * 240);
    const slotIso = businessSlot(randomDays);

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

  it("ocho reservas simultáneas al mismo box: una entra y el resto recibe 23P01, sin deadlocks", async () => {
    const { client: recepA } = await signInAs("recep.a@test.local");
    const slotIso = businessSlot(300 + Math.floor(Math.random() * 2000));

    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        recepA.rpc("create_appointment", {
          p_workspace_id: WS_A_ID,
          p_customer_id: i % 2 ? CUST_A1_ID : CUST_A2_ID,
          p_vehicle_id: i % 2 ? VEH_A1_ID : VEH_A2_ID,
          p_box_id: BOX_A1_ID,
          p_scheduled_start: slotIso,
          p_service_ids: [SVC_A1_ID],
        }),
      ),
    );

    const codes = results.map((r) => r.error?.code ?? "ok").sort();
    expect(codes).toEqual([...Array<string>(7).fill("23P01"), "ok"]);

    const createdId = results.find((r) => r.error === null)?.data;
    if (createdId) {
      await recepA.rpc("cancel_appointment", {
        p_appointment_id: createdId,
        p_reason: "Limpieza test concurrencia",
      });
    }
  });

  it("D-12: cobros simultáneos no superan el saldo y el reintento con igual clave no duplica", async () => {
    const { client: recepA } = await signInAs("recep.a@test.local");
    const { client: finA } = await signInAs("fin.a@test.local");
    const { data: method } = await finA
      .from("payment_methods")
      .select("id")
      .eq("workspace_id", WS_A_ID)
      .eq("code", "qr")
      .single();
    const created = await recepA.rpc("create_appointment", {
      p_workspace_id: WS_A_ID,
      p_customer_id: CUST_A1_ID,
      p_vehicle_id: VEH_A1_ID,
      p_box_id: BOX_A1_ID,
      p_scheduled_start: businessSlot(
        2400 + Math.floor(Math.random() * 20_000),
      ),
      p_service_ids: [SVC_A1_ID],
    });
    expect(created.error).toBeNull();
    const appointmentId = created.data ?? "";
    const { data: appt } = await finA
      .from("appointments")
      .select("total_minor")
      .eq("id", appointmentId)
      .single();
    const total = appt?.total_minor ?? 0;
    expect(total).toBeGreaterThan(0);

    const pay = (client: typeof finA, amount: number, key: string) =>
      client.rpc("register_payment", {
        p_workspace_id: WS_A_ID,
        p_payment_method_id: method?.id ?? "",
        p_amount_minor: amount,
        p_idempotency_key: key,
        p_appointment_id: appointmentId,
      });

    // 6 cobros del 40% desde dos usuarios: solo entran 2
    const part = Math.round(total * 0.4);
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        pay(i % 2 ? recepA : finA, part, `d12-${crypto.randomUUID()}`),
      ),
    );
    expect(results.filter((r) => r.error === null)).toHaveLength(2);
    expect(
      results.filter((r) => r.error?.message === "payment_exceeds_balance"),
    ).toHaveLength(4);

    // Doble clic sobre el saldo exacto: mismo cobro, sin error
    const key = `d12-${crypto.randomUUID()}`;
    const [a, b] = await Promise.all([
      pay(finA, total - 2 * part, key),
      pay(finA, total - 2 * part, key),
    ]);
    expect(a.error).toBeNull();
    expect(b.error).toBeNull();
    expect(a.data).toBe(b.data);

    const { data: balance } = await finA
      .from("appointment_balances")
      .select("net_paid_minor, balance_due_minor, payment_status")
      .eq("appointment_id", appointmentId)
      .single();
    expect(balance).toEqual({
      net_paid_minor: total,
      balance_due_minor: 0,
      payment_status: "paid",
    });

    await recepA.rpc("cancel_appointment", {
      p_appointment_id: appointmentId,
      p_reason: "Limpieza test D-12",
    });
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
