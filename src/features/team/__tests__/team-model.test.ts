import { describe, expect, it } from "vitest";
import {
  buildTeamRows,
  type TeamEmployee,
  type TeamInvitation,
  type TeamMember,
  type TeamRole,
} from "@/features/team/team-model";

const ROLES: TeamRole[] = [
  { id: "r-owner", key: "owner", name: "Propietario", is_system: true },
  { id: "r-recep", key: "receptionist", name: "Recepción", is_system: true },
  { id: "r-oper", key: "operator", name: "Operador", is_system: true },
];

function employee(over: Partial<TeamEmployee>): TeamEmployee {
  return {
    id: "e1",
    member_id: null,
    full_name: "Persona",
    phone_e164: null,
    role_id: "r-oper",
    is_active: true,
    ...over,
  };
}

function member(over: Partial<TeamMember>): TeamMember {
  return {
    member_id: "m1",
    user_id: "u1",
    full_name: "Cuenta",
    email: "cuenta@test.local",
    role_id: "r-recep",
    role_key: "receptionist",
    role_name: "Recepción",
    status: "active",
    ...over,
  };
}

function invitation(over: Partial<TeamInvitation>): TeamInvitation {
  return {
    id: "i1",
    email: "nueva@test.local",
    role_id: "r-oper",
    status: "pending",
    expires_at: "2026-12-31T00:00:00Z",
    employee_id: null,
    ...over,
  };
}

describe("buildTeamRows", () => {
  it("une la ficha con su cuenta en una sola fila y toma el rol de la cuenta", () => {
    const rows = buildTeamRows(
      [
        employee({
          id: "e1",
          member_id: "m1",
          full_name: "Ana",
          role_id: "r-oper",
        }),
      ],
      [member({ member_id: "m1", role_id: "r-recep", role_name: "Recepción" })],
      [],
      ROLES,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: "Ana",
      roleId: "r-recep",
      roleName: "Recepción",
      access: "active",
    });
  });

  it("muestra el puesto de la ficha cuando la persona no tiene cuenta", () => {
    const [row] = buildTeamRows(
      [employee({ role_id: "r-oper" })],
      [],
      [],
      ROLES,
    );
    expect(row).toMatchObject({ roleName: "Operador", access: "none" });
  });

  it("asocia la invitación pendiente a su ficha sin duplicar la persona", () => {
    const rows = buildTeamRows(
      [employee({ id: "e1" })],
      [],
      [invitation({ id: "i1", employee_id: "e1" })],
      ROLES,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.access).toBe("invited");
    expect(rows[0]?.invitation?.id).toBe("i1");
  });

  it("usa la invitación más reciente de cada ficha", () => {
    const [row] = buildTeamRows(
      [employee({ id: "e1" })],
      [],
      [
        invitation({ id: "nueva", employee_id: "e1", status: "expired" }),
        invitation({ id: "vieja", employee_id: "e1", status: "pending" }),
      ],
      ROLES,
    );
    expect(row?.invitation?.id).toBe("nueva");
    expect(row?.access).toBe("expired");
  });

  it("ignora invitaciones revocadas de la ficha", () => {
    const [row] = buildTeamRows(
      [employee({ id: "e1" })],
      [],
      [invitation({ employee_id: "e1", status: "revoked" })],
      ROLES,
    );
    expect(row?.access).toBe("none");
    expect(row?.invitation).toBeNull();
  });

  it("lista cuentas sin ficha e invitaciones sueltas pendientes", () => {
    const rows = buildTeamRows(
      [],
      [member({ member_id: "m2", full_name: "", email: "solo@test.local" })],
      [
        invitation({ id: "i-pend", email: "pend@test.local" }),
        invitation({
          id: "i-venc",
          email: "venc@test.local",
          status: "expired",
        }),
      ],
      ROLES,
    );
    expect(rows.map((r) => r.name)).toEqual([
      "pend@test.local",
      "solo@test.local",
    ]);
    expect(rows.find((r) => r.member)?.employee).toBeNull();
  });

  it("marca como con acceso la ficha vinculada cuando no se ven las cuentas", () => {
    const [row] = buildTeamRows(
      [employee({ member_id: "m-oculto" })],
      [],
      [],
      ROLES,
    );
    expect(row?.access).toBe("linked");
  });

  it("ordena a las personas inactivas al final y el resto por nombre", () => {
    const rows = buildTeamRows(
      [
        employee({ id: "a", full_name: "Zoe" }),
        employee({ id: "b", full_name: "Ana", is_active: false }),
        employee({ id: "c", full_name: "Bruno" }),
      ],
      [],
      [],
      ROLES,
    );
    expect(rows.map((r) => r.name)).toEqual(["Bruno", "Zoe", "Ana"]);
  });
});
