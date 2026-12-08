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
  invalid_role_for_workspace: "Ese rol no pertenece a este espacio.",
  member_invalid_for_workspace:
    "Esa cuenta no está activa en este espacio o ya no existe.",
  employee_invalid_for_invitation:
    "Esa persona ya tiene una cuenta vinculada o no pertenece a este espacio.",
  employee_invitation_pending:
    "Esa persona ya tiene una invitación pendiente. Revocala para enviar otra.",
  invitation_already_used: "Esta invitación ya fue utilizada anteriormente.",
  invitation_revoked: "Esta invitación fue revocada por el administrador.",
  invitation_expired:
    "Esta invitación venció. Pedí al administrador que envíe una nueva.",
  invitation_email_mismatch:
    "El correo de tu sesión actual no coincide con el correo invitado.",
  email_not_confirmed:
    "Confirmá tu dirección de correo electrónico antes de aceptar la invitación.",
  invalid_invitation_token: "El enlace de invitación no es válido.",
  onboarding_invalid_tour: "Esa guía no corresponde a este espacio.",
  onboarding_invalid_status: "No pudimos guardar el avance de la guía.",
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
  vehicle_plate_already_registered:
    "Esa patente ya está registrada en tu espacio. Buscala y usá el vehículo existente.",
  vehicle_plate_invalid:
    "Revisá la patente: no coincide con el formato elegido.",
  vehicle_type_invalid: "Elegí un tipo de vehículo válido.",
  vehicle_brand_model_required:
    "Ingresá la marca y el modelo del vehículo nuevo.",
  customer_name_invalid:
    "Ingresá nombre y apellido del cliente nuevo (mín. 2 caracteres).",
  customer_phone_invalid:
    "El teléfono del cliente nuevo no es válido. Incluí el código de área.",
  intake_customer_required: "Elegí un cliente existente o registrá uno nuevo.",
  intake_vehicle_required: "Elegí un vehículo existente o registrá uno nuevo.",
  idempotency_key_required:
    "No pudimos identificar la operación. Cerrá el formulario y volvé a intentarlo.",
  idempotency_key_conflict:
    "Esta operación ya fue usada por otra persona. Cerrá el formulario y volvé a intentarlo.",
  "permission_denied: customers.write":
    "Tu rol no permite registrar clientes nuevos. Elegí un cliente existente.",
  "permission_denied: vehicles.write":
    "Tu rol no permite registrar vehículos nuevos. Elegí un vehículo existente.",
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
  refund_exceeds_original_payment:
    "La devolución supera lo que queda por devolver de ese cobro.",
  payment_has_refunds:
    "Ese cobro ya tiene devoluciones. Anulá primero la devolución.",
  appointment_cannot_reschedule_in_status:
    "Este turno ya no se puede reprogramar en su estado actual.",
  appointment_cannot_edit_in_status:
    "Este turno ya no se puede modificar en su estado actual.",
  at_least_one_service_required:
    "El turno tiene que conservar al menos un servicio.",
  service_has_assignments:
    "Ese servicio tiene personal asignado y no se puede quitar.",
  followup_closed: "Este seguimiento ya está cerrado.",
  plan_member_limit_reached:
    "Tu plan alcanzó el máximo de integrantes activos. Consultá con PRAGMA.",
  plan_box_limit_reached:
    "Tu plan alcanzó el máximo de boxes activos. Consultá con PRAGMA.",
  plan_not_found_or_inactive: "El plan elegido no existe o está inactivo.",
  invalid_plan_feature:
    "Hay un límite inválido en el plan. Usá números desde 1 o dejalo vacío.",
  void_reason_required: "Indicá un motivo para anular el movimiento.",
  already_voided: "Este movimiento ya fue anulado anteriormente.",
  off_hours_permission_required:
    "Ese horario está fuera de la atención del lavadero. Solo un usuario autorizado puede reservarlo como excepción.",
  off_hours_reason_required:
    "Ese horario está fuera de la atención. Ingresá el motivo de la excepción (al menos 3 caracteres).",
  payment_exceeds_balance:
    "El importe supera el saldo pendiente del turno. Actualizá la vista y cobrá hasta el saldo.",
  total_below_paid:
    "El total no puede quedar por debajo de lo ya cobrado. Devolvé o anulá la diferencia primero.",
  refund_reason_required:
    "Ese cobro es de una caja cerrada: indicá el motivo de la devolución.",
  refund_target_required: "Elegí el cobro original que vas a devolver.",
  cash_session_closed_use_correction:
    "Ese registro es de una caja cerrada y no se anula. Usá “Corregir registro” o, si devolviste dinero, una devolución.",
  correction_source_not_found: "No encontramos el registro a corregir.",
  invalid_correction_source: "Ese registro no se puede corregir.",
  correction_reason_required:
    "Indicá el motivo de la corrección (al menos 3 caracteres).",
  invalid_correction_amount: "El importe a corregir debe ser mayor a cero.",
  correction_requires_closed_session:
    "La caja de ese registro sigue abierta: anulalo en lugar de corregirlo.",
  correction_exceeds_available:
    "El importe supera lo que queda por corregir o devolver de ese registro.",
  owner_required: "Solo un Propietario activo puede realizar esta acción.",
  retention_days_out_of_range: "La retención debe estar entre 180 y 3650 días.",
  hold_reason_required:
    "Indicá el motivo de la retención (al menos 3 caracteres).",
  audit_hold_not_found: "Esa retención ya fue liberada.",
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
