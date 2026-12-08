// Arma una fila por persona a partir de las fichas de personal, las cuentas del espacio y las
// invitaciones. El puesto de cada persona es su rol: el de su cuenta si la tiene, o el de su ficha.

export interface TeamEmployee {
  id: string;
  member_id: string | null;
  full_name: string;
  phone_e164: string | null;
  role_id: string;
  is_active: boolean;
}

export interface TeamMember {
  member_id: string;
  user_id: string;
  full_name: string | null;
  email: string;
  role_id: string;
  role_key: string;
  role_name: string;
  status: string;
}

export interface TeamInvitation {
  id: string;
  email: string;
  role_id: string;
  status: string;
  expires_at: string;
  employee_id: string | null;
}

export interface TeamRole {
  id: string;
  key: string;
  name: string;
  is_system: boolean;
}

/**
 * - active / suspended / revoked: estado de la cuenta vinculada.
 * - linked: tiene cuenta, pero quien mira no puede ver las cuentas (sin `members.read`).
 * - invited / expired: invitación pendiente o vencida, todavía sin cuenta.
 * - none: sin acceso al sistema.
 */
export type TeamAccess =
  | "active"
  | "suspended"
  | "revoked"
  | "linked"
  | "invited"
  | "expired"
  | "none";

export interface TeamRow {
  key: string;
  name: string;
  roleId: string;
  roleKey: string | null;
  roleName: string;
  access: TeamAccess;
  employee: TeamEmployee | null;
  member: TeamMember | null;
  invitation: TeamInvitation | null;
}

export const ACCESS_LABELS: Record<TeamAccess, string> = {
  active: "Con acceso",
  suspended: "Acceso suspendido",
  revoked: "Acceso revocado",
  linked: "Con acceso",
  invited: "Invitación pendiente",
  expired: "Invitación vencida",
  none: "Sin acceso",
};

function memberAccess(member: TeamMember): TeamAccess {
  if (member.status === "active") return "active";
  if (member.status === "suspended") return "suspended";
  return "revoked";
}

function invitationAccess(invitation: TeamInvitation | null): TeamAccess {
  if (invitation?.status === "pending") return "invited";
  if (invitation?.status === "expired") return "expired";
  return "none";
}

/**
 * `invitations` debe venir ordenada de la más reciente a la más antigua: por ficha se toma la
 * primera pendiente o vencida. Las invitaciones sueltas solo se muestran mientras están pendientes.
 */
export function buildTeamRows(
  employees: readonly TeamEmployee[],
  members: readonly TeamMember[],
  invitations: readonly TeamInvitation[],
  roles: readonly TeamRole[],
): TeamRow[] {
  const rolesById = new Map(roles.map((r) => [r.id, r]));
  const membersById = new Map(members.map((m) => [m.member_id, m]));
  const employeeIds = new Set(employees.map((e) => e.id));

  const invitationByEmployee = new Map<string, TeamInvitation>();
  for (const inv of invitations) {
    if (!inv.employee_id || invitationByEmployee.has(inv.employee_id)) continue;
    if (inv.status === "pending" || inv.status === "expired") {
      invitationByEmployee.set(inv.employee_id, inv);
    }
  }

  const rows: TeamRow[] = [];
  const linkedMemberIds = new Set<string>();

  for (const employee of employees) {
    const member = employee.member_id
      ? (membersById.get(employee.member_id) ?? null)
      : null;
    if (member) linkedMemberIds.add(member.member_id);
    const invitation = employee.member_id
      ? null
      : (invitationByEmployee.get(employee.id) ?? null);
    const role = rolesById.get(employee.role_id);

    let access: TeamAccess;
    if (member) access = memberAccess(member);
    else if (employee.member_id) access = "linked";
    else access = invitationAccess(invitation);

    rows.push({
      key: `employee:${employee.id}`,
      name: employee.full_name,
      roleId: member?.role_id ?? employee.role_id,
      roleKey: member?.role_key ?? role?.key ?? null,
      roleName: member?.role_name ?? role?.name ?? "Sin puesto",
      access,
      employee,
      member,
      invitation,
    });
  }

  for (const member of members) {
    if (linkedMemberIds.has(member.member_id)) continue;
    rows.push({
      key: `member:${member.member_id}`,
      name: member.full_name?.trim() || member.email,
      roleId: member.role_id,
      roleKey: member.role_key,
      roleName: member.role_name,
      access: memberAccess(member),
      employee: null,
      member,
      invitation: null,
    });
  }

  for (const inv of invitations) {
    if (inv.status !== "pending") continue;
    if (inv.employee_id && employeeIds.has(inv.employee_id)) continue;
    const role = rolesById.get(inv.role_id);
    rows.push({
      key: `invitation:${inv.id}`,
      name: inv.email,
      roleId: inv.role_id,
      roleKey: role?.key ?? null,
      roleName: role?.name ?? "Rol asignado",
      access: "invited",
      employee: null,
      member: null,
      invitation: inv,
    });
  }

  const isInactive = (row: TeamRow) =>
    row.employee?.is_active === false ||
    row.access === "revoked" ||
    row.access === "suspended";

  return rows.sort((a, b) => {
    const byState = Number(isInactive(a)) - Number(isInactive(b));
    if (byState !== 0) return byState;
    return a.name.localeCompare(b.name, "es", { sensitivity: "base" });
  });
}
