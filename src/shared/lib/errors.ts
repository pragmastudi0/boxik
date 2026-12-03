export interface PostgresErrorLike {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

const DOMAIN_ERROR_MESSAGES: Record<string, string> = {
  last_owner_protected:
    "El espacio debe conservar al menos un Propietario activo.",
  cannot_change_own_role:
    "No podés modificar tu propio rol desde la lista de integrantes.",
  cannot_revoke_self_use_leave:
    "Para salir de un espacio usá la opción abandonar espacio.",
  cannot_modify_superior_member:
    "No podés modificar a un integrante con mayores permisos que los tuyos.",
  cannot_grant_higher_permissions: "No podés otorgar permisos que no poseés.",
  only_owner_can_invite_owner:
    "Solo un Propietario activo puede invitar a otro Propietario.",
  only_owner_can_assign_owner:
    "Solo un Propietario activo puede asignar el rol Propietario.",
  member_already_active:
    "Ese correo ya pertenece a un integrante activo de este espacio.",
  pending_invitation_exists:
    "Ya existe una invitación pendiente vigente para ese correo en este espacio.",
  invitation_already_used: "Esta invitación ya fue utilizada anteriormente.",
  invitation_revoked: "Esta invitación fue revocada por el administrador.",
  invitation_expired:
    "Esta invitación venció. Pedí al administrador que envíe una nueva.",
  invitation_email_mismatch:
    "El correo de tu sesión actual no coincide con el correo invitado.",
  email_not_confirmed:
    "Confirmá tu dirección de correo electrónico antes de aceptar la invitación.",
  invalid_invitation_token: "El enlace de invitación no es válido.",
  workspace_not_active:
    "El espacio se encuentra suspendido o inactivo en este momento.",
  mfa_required:
    "Se requiere verificación MFA TOTP (aal2) para operar la consola de plataforma.",
  platform_admin_required:
    "Esta operación requiere privilegios de SUPERADMIN de plataforma.",
  suspension_reason_required:
    "Indicá un motivo de al menos 5 caracteres para suspender el espacio.",
  last_platform_admin_protected:
    "La plataforma debe conservar al menos un SUPERADMIN activo.",
  owner_required_for_export:
    "Solo un Propietario activo del espacio puede exportar sus datos.",
  customer_not_found: "No encontramos el cliente solicitado.",
  vehicle_not_found: "No encontramos el vehículo solicitado.",
  vehicle_belongs_to_another_customer:
    "El vehículo seleccionado pertenece a otro cliente.",
  service_not_found_or_inactive:
    "Alguno de los servicios elegidos no existe o está inactivo.",
  box_not_found_or_inactive: "El box seleccionado no existe o está inactivo.",
  appointment_not_found: "No encontramos el turno solicitado.",
  appointment_version_conflict:
    "El turno fue modificado por otro usuario. Actualizá la vista antes de guardar.",
  invalid_status_transition:
    "Ese cambio de estado no está permitido desde el estado actual.",
  transition_reason_required:
    "Ingresá un motivo para realizar este cambio de estado.",
  walk_ins_disabled:
    "La recepción directa sin turno está deshabilitada en la configuración del espacio.",
  employee_not_found: "No encontramos el empleado solicitado.",
  employee_inactive: "El empleado seleccionado está inactivo.",
  cash_session_not_found: "No encontramos la sesión de caja.",
  cash_session_not_open: "La sesión de caja ya se encuentra cerrada.",
  no_open_cash_session:
    "Necesitás abrir una sesión de caja antes de operar en efectivo.",
  refund_exceeds_net_paid:
    "La devolución no puede superar el importe neto cobrado en el turno.",
  void_reason_required: "Indicá un motivo para anular el movimiento.",
  already_voided: "Este movimiento ya fue anulado anteriormente.",
  open_followup_already_exists:
    "Este cliente ya tiene un seguimiento CRM abierto.",
};

export function mapDatabaseErrorMessage(err: unknown): string {
  if (!err || typeof err !== "object") {
    return "Ocurrió un error inesperado. Probá de nuevo en unos segundos.";
  }

  const pgErr = err as PostgresErrorLike;
  const code = pgErr.code ?? "";
  const hint = pgErr.hint ?? "";
  const rawMessage = pgErr.message ?? "";

  for (const [key, friendly] of Object.entries(DOMAIN_ERROR_MESSAGES)) {
    if (rawMessage.includes(key)) {
      return friendly;
    }
  }

  if (code === "23505") {
    if (rawMessage.includes("slug")) {
      return "Ya existe un lavadero registrado con ese identificador (slug).";
    }
    return "Ya existe un registro con esos datos en tu espacio.";
  }
  if (code === "23P01") {
    return "Ese box ya tiene un turno ocupado en ese horario. Elegí otro horario o box.";
  }
  if (code === "42501") {
    return "No tenés permiso para realizar esta acción. Consultá con quien administra tu espacio.";
  }
  if (code === "P0002") {
    return "No encontramos el registro solicitado o ya no está disponible.";
  }
  if (code === "P0001") {
    if (hint) return hint;
    return rawMessage || "La operación no cumple las reglas del negocio.";
  }

  return "No pudimos completar la operación. Revisá tu conexión e intentá de nuevo.";
}
