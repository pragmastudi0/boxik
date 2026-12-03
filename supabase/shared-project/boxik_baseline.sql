-- GENERADO con scripts/build-shared-baseline.mjs: no editar a mano.
-- Instalación inicial de Boxik en un proyecto Supabase COMPARTIDO con otras aplicaciones.
-- Equivale a las migraciones hasta 20261203000013, pero crea todo directamente en boxik y
-- boxik_private: no toca public ni sus permisos por defecto. Una sola transacción.
begin;

do $$
begin
  if exists (select 1 from pg_namespace where nspname in ('boxik', 'boxik_private')) then
    raise exception 'Boxik ya está instalado en esta base';
  end if;
end;
$$;

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;
create extension if not exists btree_gist with schema extensions;
create extension if not exists pg_trgm with schema extensions;

--
-- PostgreSQL database dump
--

-- Dumped from database version 17.6
-- Dumped by pg_dump version 17.6

SET LOCAL statement_timeout = 0;
SET LOCAL lock_timeout = 0;
SET LOCAL idle_in_transaction_session_timeout = 0;
SET LOCAL client_encoding = 'UTF8';
SET LOCAL standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', true);
SET LOCAL check_function_bodies = false;
SET LOCAL xmloption = content;
SET LOCAL client_min_messages = warning;
SET LOCAL row_security = off;

CREATE SCHEMA boxik;

CREATE SCHEMA boxik_private;

CREATE FUNCTION boxik.accept_invitation(p_token text) RETURNS TABLE(workspace_id uuid, workspace_slug text, workspace_name text, role_id uuid, role_name text, member_id uuid)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid;
  v_user_email text;
  v_email_confirmed_at timestamptz;
  v_hash bytea;
  v_inv boxik.workspace_invitations;
  v_ws boxik.workspaces;
  v_org_status text;
  v_role_name text;
  v_member_id uuid;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  select u.email, u.email_confirmed_at
    into v_user_email, v_email_confirmed_at
  from auth.users u
  where u.id = v_uid;

  if not found then
    raise exception 'user_not_found' using errcode = '42501';
  end if;

  if v_email_confirmed_at is null then
    raise exception 'email_not_confirmed' using errcode = '42501';
  end if;

  if length(trim(coalesce(p_token, ''))) < 16 then
    raise exception 'invalid_invitation_token' using errcode = 'P0002';
  end if;

  v_hash := extensions.digest(convert_to(trim(p_token), 'utf8'), 'sha256');

  select * into v_inv
  from boxik.workspace_invitations wi
  where wi.token_hash = v_hash
  for update;

  if not found then
    raise exception 'invalid_invitation_token' using errcode = 'P0002';
  end if;

  if v_inv.status = 'accepted' then
    raise exception 'invitation_already_used' using errcode = 'P0001';
  end if;

  if v_inv.status = 'revoked' then
    raise exception 'invitation_revoked' using errcode = 'P0001';
  end if;

  if v_inv.status = 'expired' or v_inv.expires_at <= now() then
    raise exception 'invitation_expired' using errcode = 'P0001';
  end if;

  if lower(coalesce(v_user_email, '')) <> lower(v_inv.email::text) then
    raise exception 'invitation_email_mismatch' using errcode = '42501';
  end if;

  select w.*, o.status
    into v_ws.id, v_ws.organization_id, v_ws.name, v_ws.slug, v_ws.status,
         v_ws.timezone, v_ws.country_code, v_ws.currency_code, v_ws.brand_color,
         v_ws.logo_path, v_ws.contact_phone_e164, v_ws.contact_email, v_ws.address,
         v_ws.suspended_at, v_ws.suspended_reason, v_ws.created_at, v_ws.updated_at,
         v_org_status
  from boxik.workspaces w
  join boxik.organizations o on o.id = w.organization_id
  where w.id = v_inv.workspace_id;

  if v_ws.status <> 'active' or v_org_status <> 'active' then
    raise exception 'workspace_not_active' using errcode = 'P0001';
  end if;

  select r.name into v_role_name from boxik.roles r where r.id = v_inv.role_id;

  insert into boxik.workspace_members (
    workspace_id,
    user_id,
    role_id,
    status,
    invited_by,
    joined_at,
    revoked_at,
    revoked_by
  ) values (
    v_inv.workspace_id,
    v_uid,
    v_inv.role_id,
    'active',
    v_inv.invited_by,
    now(),
    null,
    null
  )
  on conflict on constraint workspace_members_workspace_id_user_id_key do update
    set role_id = excluded.role_id,
        status = 'active',
        invited_by = excluded.invited_by,
        revoked_at = null,
        revoked_by = null,
        updated_at = now()
  returning id into v_member_id;

  update boxik.workspace_invitations
     set status = 'accepted',
         accepted_by = v_uid,
         accepted_at = now()
   where id = v_inv.id;

  perform boxik_private.write_audit_log(
    v_inv.workspace_id,
    v_uid,
    false,
    'invitation.accepted',
    'workspace_members',
    v_member_id::text,
    null,
    jsonb_build_object(
      'invitation_id', v_inv.id,
      'role_id', v_inv.role_id,
      'role_name', v_role_name
    )
  );

  return query
  select
    v_ws.id,
    v_ws.slug,
    v_ws.name,
    v_inv.role_id,
    v_role_name,
    v_member_id;
end;
$$;

SET LOCAL default_tablespace = '';

SET LOCAL default_table_access_method = heap;

CREATE TABLE boxik.customers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    full_name text NOT NULL,
    phone_raw text,
    phone_e164 text,
    email extensions.citext,
    notes text,
    archived_at timestamp with time zone,
    anonymized_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT customers_full_name_check CHECK (((length(TRIM(BOTH FROM full_name)) >= 2) AND (length(TRIM(BOTH FROM full_name)) <= 140))),
    CONSTRAINT customers_phone_e164_check CHECK (((phone_e164 IS NULL) OR (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'::text)))
);

ALTER TABLE ONLY boxik.customers FORCE ROW LEVEL SECURITY;

CREATE FUNCTION boxik.anonymize_customer(p_customer_id uuid) RETURNS boxik.customers
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_row boxik.customers;
  v_mark constant text := '[anonimizado]';
  v_first boolean;
  v_appts uuid[];
  v_vehicles uuid[];
  v_followups uuid[];
  v_payments uuid[];
  v_n integer;
  v_total integer := 0;
  v_audit integer := 0;
begin
  select * into v_row from boxik.customers where id = p_customer_id for update;
  if not found then
    raise exception 'customer_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_row.workspace_id, 'customers.anonymize');
  if not boxik_private.actor_has_owner_role(v_row.workspace_id) then
    raise exception 'owner_required' using errcode = '42501';
  end if;

  v_first := v_row.anonymized_at is null;

  -- Es idempotente: repetirla completa lo que haya quedado o se haya cargado después.
  update boxik.customers
     set full_name = 'Cliente anonimizado',
         phone_raw = null,
         phone_e164 = null,
         email = null,
         notes = null,
         anonymized_at = coalesce(anonymized_at, now()),
         archived_at = coalesce(archived_at, now())
   where id = p_customer_id
     and (v_first or phone_raw is not null or phone_e164 is not null or email is not null
          or notes is not null or full_name <> 'Cliente anonimizado')
   returning * into v_row;
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;
  if v_n = 0 then
    select * into v_row from boxik.customers where id = p_customer_id;
  end if;

  -- Solo los vehículos cuyo titular actual es este cliente. Los transferidos son de un tercero.
  select coalesce(array_agg(v.id), '{}') into v_vehicles
  from boxik.vehicles v where v.workspace_id = v_row.workspace_id and v.customer_id = v_row.id;
  select coalesce(array_agg(a.id), '{}') into v_appts
  from boxik.appointments a where a.workspace_id = v_row.workspace_id and a.customer_id = v_row.id;
  select coalesce(array_agg(f.id), '{}') into v_followups
  from boxik.customer_followups f where f.workspace_id = v_row.workspace_id and f.customer_id = v_row.id;
  select coalesce(array_agg(p.id), '{}') into v_payments
  from boxik.payments p
  where p.workspace_id = v_row.workspace_id
    and (p.appointment_id = any (v_appts) or (p.appointment_id is null and p.customer_id = v_row.id));

  update boxik.vehicles
     set plate_format = 'unplated', plate_raw = null, plate_normalized = null, notes = null,
         archived_at = coalesce(archived_at, now())
   where workspace_id = v_row.workspace_id and id = any (v_vehicles)
     and (plate_format <> 'unplated' or notes is not null or archived_at is null);
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  update boxik.appointments
     set notes = null,
         cancellation_reason = case when cancellation_reason is not null then v_mark end,
         off_hours_reason = case when off_hours_reason is not null then v_mark end
   where workspace_id = v_row.workspace_id and id = any (v_appts)
     and (notes is not null or cancellation_reason <> v_mark or off_hours_reason <> v_mark);
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  -- Un cliente anonimizado no se puede contactar: se cierra el seguimiento abierto
  update boxik.customer_followups
     set reason = case when reason is not null then v_mark end,
         next_action_at = null,
         status = case when closed_at is null then 'dismissed' else status end,
         closed_at = coalesce(closed_at, now())
   where workspace_id = v_row.workspace_id and id = any (v_followups)
     and (reason <> v_mark or next_action_at is not null or closed_at is null);
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  perform set_config('boxik.privileged_op', 'redaction', true);

  update boxik.followup_activities
     set body = v_mark
   where workspace_id = v_row.workspace_id and followup_id = any (v_followups) and body <> v_mark;
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  update boxik.appointment_status_events
     set reason = v_mark
   where workspace_id = v_row.workspace_id and appointment_id = any (v_appts)
     and reason is not null
     and reason not in (v_mark, 'Reserva creada', 'Recepción directa sin turno previo');
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  update boxik.payments
     set notes = case when notes is not null then v_mark end,
         void_reason = case when void_reason is not null then v_mark end
   where workspace_id = v_row.workspace_id and id = any (v_payments)
     and (notes <> v_mark or void_reason <> v_mark);
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  -- El evento original conserva actor, acción, entidad, fecha e importes; queda la marca de redacción
  update boxik.audit_logs al
     set before = boxik_private.redact_audit_json(al.before),
         after = boxik_private.redact_audit_json(al.after),
         metadata = boxik_private.redact_audit_json(al.metadata)
           || jsonb_build_object('redacted_at', now(), 'redaction', 'customer_anonymized')
   where al.workspace_id = v_row.workspace_id
     and (
       (al.entity_type = 'customers' and al.entity_id = v_row.id::text)
       or (al.entity_type = 'vehicles' and al.entity_id = any (v_vehicles::text[])
           and (al.action <> 'vehicle.owner_transferred'
                or v_row.id::text in (al.before ->> 'customer_id', al.after ->> 'customer_id')))
       or (al.entity_type = 'vehicles' and al.action = 'vehicle.owner_transferred'
           and v_row.id::text in (al.before ->> 'customer_id', al.after ->> 'customer_id'))
       or (al.entity_type = 'appointments' and al.entity_id = any (v_appts::text[]))
       or (al.entity_type = 'customer_followups' and al.entity_id = any (v_followups::text[]))
       or (al.entity_type = 'payments' and al.entity_id = any (v_payments::text[]))
     )
     and (
       boxik_private.redact_audit_json(al.before) is distinct from al.before
       or boxik_private.redact_audit_json(al.after) is distinct from al.after
       or boxik_private.redact_audit_json(al.metadata) is distinct from al.metadata
     );
  get diagnostics v_audit = row_count;

  perform set_config('boxik.privileged_op', '', true);

  if v_first or v_total + v_audit > 0 then
    perform boxik_private.write_audit_log(
      v_row.workspace_id, v_uid, false, 'customer.anonymized', 'customers', v_row.id::text, null,
      jsonb_build_object(
        'anonymized_at', v_row.anonymized_at, 'law', '25326', 'repeated', not v_first,
        'records_changed', v_total, 'audit_entries_redacted', v_audit
      )
    );
  end if;

  return v_row;
end;
$$;

CREATE FUNCTION boxik.archive_customer(p_customer_id uuid) RETURNS boxik.customers
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_row boxik.customers;
begin
  select * into v_row from boxik.customers where id = p_customer_id for update;
  if not found then
    raise exception 'customer_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_row.workspace_id, 'customers.archive');

  if v_row.archived_at is not null then
    return v_row;
  end if;

  update boxik.customers
     set archived_at = now()
   where id = p_customer_id
   returning * into v_row;

  perform boxik_private.write_audit_log(
    v_row.workspace_id,
    v_uid,
    false,
    'customer.archived',
    'customers',
    v_row.id::text,
    null,
    jsonb_build_object('archived_at', v_row.archived_at)
  );

  return v_row;
end;
$$;

CREATE FUNCTION boxik_private.validate_plate(p_normalized text, p_format text) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $_$
  select case p_format
    when 'unplated' then p_normalized is null
    when 'mercosur_car' then p_normalized ~ '^[A-Z]{2}[0-9]{3}[A-Z]{2}$'
    when 'mercosur_moto' then p_normalized ~ '^[A-Z][0-9]{3}[A-Z]{3}$'
    when 'old_1995' then p_normalized ~ '^[A-Z]{3}[0-9]{3}$'
    when 'other_foreign' then p_normalized ~ '^[A-Z0-9]{4,12}$'
    else false
  end
$_$;

CREATE TABLE boxik.vehicles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    plate_raw text,
    plate_normalized text,
    plate_format text DEFAULT 'mercosur_car'::text NOT NULL,
    vehicle_type text DEFAULT 'car'::text NOT NULL,
    brand text NOT NULL,
    model text NOT NULL,
    color text,
    year smallint,
    notes text,
    archived_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT vehicles_brand_check CHECK (((length(TRIM(BOTH FROM brand)) >= 1) AND (length(TRIM(BOTH FROM brand)) <= 80))),
    CONSTRAINT vehicles_check CHECK (boxik_private.validate_plate(plate_normalized, plate_format)),
    CONSTRAINT vehicles_model_check CHECK (((length(TRIM(BOTH FROM model)) >= 1) AND (length(TRIM(BOTH FROM model)) <= 80))),
    CONSTRAINT vehicles_plate_format_check CHECK ((plate_format = ANY (ARRAY['unplated'::text, 'mercosur_car'::text, 'mercosur_moto'::text, 'old_1995'::text, 'other_foreign'::text]))),
    CONSTRAINT vehicles_vehicle_type_check CHECK ((vehicle_type = ANY (ARRAY['car'::text, 'suv'::text, 'pickup'::text, 'van'::text, 'motorcycle'::text, 'truck'::text, 'other'::text]))),
    CONSTRAINT vehicles_year_check CHECK (((year IS NULL) OR ((year >= 1900) AND (year <= 2100))))
);

ALTER TABLE ONLY boxik.vehicles FORCE ROW LEVEL SECURITY;

CREATE FUNCTION boxik.archive_vehicle(p_vehicle_id uuid) RETURNS boxik.vehicles
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_row boxik.vehicles;
begin
  select * into v_row from boxik.vehicles where id = p_vehicle_id for update;
  if not found then
    raise exception 'vehicle_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_row.workspace_id, 'vehicles.archive');

  if v_row.archived_at is not null then
    return v_row;
  end if;

  update boxik.vehicles
     set archived_at = now()
   where id = p_vehicle_id
   returning * into v_row;

  perform boxik_private.write_audit_log(
    v_row.workspace_id,
    v_uid,
    false,
    'vehicle.archived',
    'vehicles',
    v_row.id::text,
    null,
    jsonb_build_object('plate_normalized', v_row.plate_normalized)
  );

  return v_row;
end;
$$;

CREATE FUNCTION boxik.assign_employee(p_appointment_id uuid, p_employee_id uuid, p_role text DEFAULT 'worker'::text, p_appointment_service_id uuid DEFAULT NULL::uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_appt boxik.appointments;
  v_emp boxik.employees;
  v_assignment_id uuid;
begin
  select * into v_appt from boxik.appointments where id = p_appointment_id;
  if not found then
    raise exception 'appointment_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_appt.workspace_id, 'assignments.manage');

  select * into v_emp from boxik.employees
  where id = p_employee_id and workspace_id = v_appt.workspace_id;
  if not found then
    raise exception 'employee_not_found' using errcode = 'P0002';
  end if;
  if not v_emp.is_active then
    raise exception 'employee_inactive' using errcode = 'P0001';
  end if;

  if p_role not in ('receiver', 'worker', 'deliverer') then
    raise exception 'invalid_assignment_role' using errcode = '22023';
  end if;

  if p_appointment_service_id is not null then
    if not exists (
      select 1 from boxik.appointment_services aps
      where aps.id = p_appointment_service_id
        and aps.appointment_id = v_appt.id
        and aps.workspace_id = v_appt.workspace_id
    ) then
      raise exception 'appointment_service_not_found' using errcode = 'P0002';
    end if;
  end if;

  -- Si es receiver o deliverer, desasignar el anterior activo si hubiera
  if p_role in ('receiver', 'deliverer') then
    update boxik.appointment_assignments
       set unassigned_at = now()
     where workspace_id = v_appt.workspace_id
       and appointment_id = v_appt.id
       and assignment_role = p_role
       and unassigned_at is null;
  end if;

  insert into boxik.appointment_assignments (
    workspace_id,
    appointment_id,
    appointment_service_id,
    employee_id,
    assignment_role,
    assigned_by
  ) values (
    v_appt.workspace_id,
    v_appt.id,
    p_appointment_service_id,
    v_emp.id,
    p_role,
    v_uid
  )
  returning id into v_assignment_id;

  perform boxik_private.write_audit_log(
    v_appt.workspace_id,
    v_uid,
    false,
    'appointment.employee_assigned',
    'appointment_assignments',
    v_assignment_id::text,
    null,
    jsonb_build_object(
      'appointment_id', v_appt.id,
      'employee_id', v_emp.id,
      'employee_name', v_emp.full_name,
      'role', p_role
    )
  );

  return v_assignment_id;
end;
$$;

CREATE FUNCTION boxik.cancel_appointment(p_appointment_id uuid, p_reason text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  return boxik.transition_appointment(p_appointment_id, 'cancelled', p_reason);
end;
$$;

CREATE TABLE boxik.workspace_members (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role_id uuid NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    invited_by uuid,
    joined_at timestamp with time zone DEFAULT now() NOT NULL,
    revoked_at timestamp with time zone,
    revoked_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT workspace_members_status_check CHECK ((status = ANY (ARRAY['active'::text, 'suspended'::text, 'revoked'::text])))
);

ALTER TABLE ONLY boxik.workspace_members FORCE ROW LEVEL SECURITY;

CREATE FUNCTION boxik.change_member_role(p_member_id uuid, p_new_role_id uuid) RETURNS boxik.workspace_members
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid;
  v_ws_id uuid;
  v_target boxik.workspace_members;
  v_old_role_key text;
  v_old_role_is_system boolean;
  v_new_role_key text;
  v_new_role_is_system boolean;
  v_new_role_ws uuid;
  v_active_owners integer;
begin
  v_uid := (select auth.uid());

  select wm.workspace_id into v_ws_id
  from boxik.workspace_members wm
  where wm.id = p_member_id;

  if not found then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_ws_id, 'members.manage');

  -- Serializa primero sobre la fila de Owners activos del workspace
  v_active_owners := boxik_private.lock_active_owners(v_ws_id);

  select * into v_target
  from boxik.workspace_members
  where id = p_member_id
  for update;

  if v_target.user_id = v_uid then
    raise exception 'cannot_change_own_role' using errcode = '42501';
  end if;

  select r.key, r.is_system
    into v_old_role_key, v_old_role_is_system
  from boxik.roles r
  where r.id = v_target.role_id;

  select r.key, r.is_system, r.workspace_id
    into v_new_role_key, v_new_role_is_system, v_new_role_ws
  from boxik.roles r
  where r.id = p_new_role_id;

  if not found then
    raise exception 'role_not_found' using errcode = 'P0002';
  end if;

  if v_new_role_ws is not null and v_new_role_ws <> v_target.workspace_id then
    raise exception 'cross_workspace_role_forbidden' using errcode = '42501';
  end if;

  if not boxik_private.actor_dominates_member(v_target.workspace_id, v_target.id) then
    raise exception 'cannot_modify_superior_member' using errcode = '42501';
  end if;

  if (v_new_role_is_system and v_new_role_key = 'owner')
     and not boxik_private.actor_has_owner_role(v_target.workspace_id) then
    raise exception 'only_owner_can_assign_owner' using errcode = '42501';
  end if;

  if not boxik_private.role_permissions_subset_of_actor(v_target.workspace_id, p_new_role_id) then
    raise exception 'cannot_grant_higher_permissions' using errcode = '42501';
  end if;

  if v_target.status = 'active'
     and v_old_role_is_system and v_old_role_key = 'owner'
     and not (v_new_role_is_system and v_new_role_key = 'owner') then
    v_active_owners := boxik_private.lock_active_owners(v_target.workspace_id);
    if v_active_owners <= 1 then
      raise exception 'last_owner_protected' using errcode = 'P0001';
    end if;
  end if;

  update boxik.workspace_members
     set role_id = p_new_role_id
   where id = p_member_id
   returning * into v_target;

  perform boxik_private.write_audit_log(
    v_target.workspace_id,
    v_uid,
    false,
    'member.role_changed',
    'workspace_members',
    v_target.id::text,
    jsonb_build_object('role_key', v_old_role_key),
    jsonb_build_object('role_key', v_new_role_key, 'role_id', p_new_role_id)
  );

  return v_target;
end;
$$;

CREATE FUNCTION boxik.check_availability(p_workspace_id uuid, p_date date, p_duration_minutes integer DEFAULT 30) RETURNS TABLE(box_id uuid, box_name text, slot_start timestamp with time zone, slot_end timestamp with time zone, is_available boolean)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_tz text;
  v_slot_mins integer;
  v_opens time;
  v_closes time;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_dur interval;
begin
  perform boxik_private.assert_permission(p_workspace_id, 'agenda.read');

  select w.timezone, ws.slot_minutes
    into v_tz, v_slot_mins
  from boxik.workspaces w
  join boxik.workspace_settings ws on ws.workspace_id = w.id
  where w.id = p_workspace_id;

  v_tz := coalesce(v_tz, 'America/Argentina/Buenos_Aires');
  v_slot_mins := coalesce(v_slot_mins, 15);
  v_dur := make_interval(mins => greatest(5, coalesce(p_duration_minutes, 30)));

  select bw.opens_at, bw.closes_at into v_opens, v_closes
  from boxik_private.business_window(p_workspace_id, p_date) bw;

  if v_opens is null or v_closes is null then
    return;
  end if;

  v_day_start := (p_date::timestamp + v_opens) at time zone v_tz;
  v_day_end := (p_date::timestamp + v_closes) at time zone v_tz;

  return query
  with active_boxes as (
    select b.id, b.name, b.sort_order
    from boxik.boxes b
    where b.workspace_id = p_workspace_id
      and b.is_active = true
  ),
  slots as (
    select
      gs as s_start,
      gs + v_dur as s_end
    from generate_series(
      v_day_start,
      v_day_end - v_dur,
      make_interval(mins => v_slot_mins)
    ) as gs
  )
  select
    ab.id as box_id,
    ab.name as box_name,
    sl.s_start as slot_start,
    sl.s_end as slot_end,
    not exists (
      select 1
      from boxik.appointments a
      where a.workspace_id = p_workspace_id
        and a.box_id = ab.id
        and a.status in ('reserved', 'received', 'in_progress')
        and tstzrange(a.scheduled_start, a.scheduled_end, '[)') && tstzrange(sl.s_start, sl.s_end, '[)')
    ) as is_available
  from active_boxes ab
  cross join slots sl
  order by sl.s_start asc, ab.sort_order asc, ab.name asc;
end;
$$;

CREATE FUNCTION boxik.close_cash_session(p_cash_session_id uuid, p_counted_cash_minor bigint, p_notes text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_session boxik.cash_sessions;
  v_cash_payments bigint := 0;
  v_cash_refunds bigint := 0;
  v_cash_expenses bigint := 0;
  v_deposits bigint := 0;
  v_withdrawals bigint := 0;
  v_expected_cash bigint := 0;
  v_difference bigint := 0;
begin
  select * into v_session
  from boxik.cash_sessions
  where id = p_cash_session_id
  for update;

  if not found then
    raise exception 'cash_session_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_session.workspace_id, 'cash.operate');

  if v_session.status <> 'open' then
    raise exception 'cash_session_not_open' using errcode = 'P0001';
  end if;

  if p_counted_cash_minor is null or p_counted_cash_minor < 0 then
    raise exception 'invalid_counted_cash' using errcode = '22023';
  end if;

  select
    coalesce(sum(p.amount_minor) filter (where p.kind = 'payment'), 0),
    coalesce(sum(p.amount_minor) filter (where p.kind = 'refund'), 0)
    into v_cash_payments, v_cash_refunds
  from boxik.payments p
  join boxik.payment_methods pm on pm.id = p.payment_method_id and pm.workspace_id = p.workspace_id
  where p.workspace_id = v_session.workspace_id
    and p.cash_session_id = v_session.id
    and p.status = 'confirmed'
    and pm.affects_cash_drawer = true;

  select coalesce(sum(e.amount_minor), 0)
    into v_cash_expenses
  from boxik.expenses e
  join boxik.payment_methods pm on pm.id = e.payment_method_id and pm.workspace_id = e.workspace_id
  where e.workspace_id = v_session.workspace_id
    and e.cash_session_id = v_session.id
    and e.status = 'confirmed'
    and pm.affects_cash_drawer = true;

  select
    coalesce(sum(cm.amount_minor) filter (where cm.movement_type in ('deposit', 'adjustment_in')), 0),
    coalesce(sum(cm.amount_minor) filter (where cm.movement_type in ('withdrawal', 'adjustment_out')), 0)
    into v_deposits, v_withdrawals
  from boxik.cash_movements cm
  where cm.workspace_id = v_session.workspace_id
    and cm.cash_session_id = v_session.id
    and cm.status = 'confirmed';

  v_expected_cash := v_session.opening_float_minor + v_cash_payments - v_cash_refunds - v_cash_expenses + v_deposits - v_withdrawals;
  v_difference := p_counted_cash_minor - v_expected_cash;

  update boxik.cash_sessions
     set status = 'closed',
         expected_cash_minor = v_expected_cash,
         counted_cash_minor = p_counted_cash_minor,
         difference_minor = v_difference,
         notes = coalesce(nullif(trim(coalesce(p_notes, '')), ''), notes),
         closed_by = v_uid,
         closed_at = now()
   where id = v_session.id
   returning * into v_session;

  perform boxik_private.write_audit_log(
    v_session.workspace_id,
    v_uid,
    false,
    'cash_session.closed',
    'cash_sessions',
    v_session.id::text,
    jsonb_build_object('status', 'open'),
    jsonb_build_object(
      'status', 'closed',
      'expected_cash_minor', v_expected_cash,
      'counted_cash_minor', p_counted_cash_minor,
      'difference_minor', v_difference
    )
  );

  return jsonb_build_object(
    'session_id', v_session.id,
    'opening_float_minor', v_session.opening_float_minor,
    'cash_payments_minor', v_cash_payments,
    'cash_refunds_minor', v_cash_refunds,
    'cash_expenses_minor', v_cash_expenses,
    'deposits_minor', v_deposits,
    'withdrawals_minor', v_withdrawals,
    'expected_cash_minor', v_expected_cash,
    'counted_cash_minor', p_counted_cash_minor,
    'difference_minor', v_difference
  );
end;
$$;

CREATE FUNCTION boxik.create_appointment(p_workspace_id uuid, p_customer_id uuid, p_vehicle_id uuid, p_box_id uuid, p_scheduled_start timestamp with time zone, p_service_ids uuid[], p_discounts_minor bigint[] DEFAULT NULL::bigint[], p_is_walk_in boolean DEFAULT false, p_notes text DEFAULT NULL::text, p_off_hours_reason text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_vehicle boxik.vehicles;
  v_customer_ok boolean;
  v_box_ok boolean;
  v_allow_walk_ins boolean;
  v_total_minutes integer := 0;
  v_total_minor bigint := 0;
  v_appt_id uuid;
  v_initial_status text;
  v_svc boxik.services;
  v_idx integer;
  v_discount bigint;
  v_off_hours_reason text;
begin
  perform boxik_private.assert_permission(p_workspace_id, 'appointments.create');

  if coalesce(array_length(p_service_ids, 1), 0) = 0 then
    raise exception 'at_least_one_service_required' using errcode = '22023';
  end if;

  if p_is_walk_in then
    select ws.allow_walk_ins into v_allow_walk_ins
    from boxik.workspace_settings ws
    where ws.workspace_id = p_workspace_id;
    if coalesce(v_allow_walk_ins, true) = false then
      raise exception 'walk_ins_disabled' using errcode = 'P0001';
    end if;
    perform boxik_private.assert_permission(p_workspace_id, 'appointments.receive');
  end if;

  select exists (
    select 1 from boxik.customers c
    where c.id = p_customer_id
      and c.workspace_id = p_workspace_id
      and c.archived_at is null
      and c.anonymized_at is null
  ) into v_customer_ok;

  if not v_customer_ok then
    raise exception 'customer_not_found_or_archived' using errcode = 'P0002';
  end if;

  select * into v_vehicle
  from boxik.vehicles v
  where v.id = p_vehicle_id
    and v.workspace_id = p_workspace_id
    and v.archived_at is null;

  if not found then
    raise exception 'vehicle_not_found_or_archived' using errcode = 'P0002';
  end if;

  if v_vehicle.customer_id <> p_customer_id then
    raise exception 'vehicle_belongs_to_another_customer' using errcode = 'P0001';
  end if;

  if p_box_id is not null then
    select exists (
      select 1 from boxik.boxes b
      where b.id = p_box_id
        and b.workspace_id = p_workspace_id
        and b.is_active = true
    ) into v_box_ok;

    if not v_box_ok then
      raise exception 'box_not_found_or_inactive' using errcode = 'P0002';
    end if;
  end if;

  -- Calcular totales y validar servicios
  for v_idx in 1..array_length(p_service_ids, 1) loop
    select * into v_svc
    from boxik.services s
    where s.id = p_service_ids[v_idx]
      and s.workspace_id = p_workspace_id
      and s.is_active = true;

    if not found then
      raise exception 'service_not_found_or_inactive' using errcode = 'P0002';
    end if;

    v_discount := case
      when p_discounts_minor is not null and v_idx <= array_length(p_discounts_minor, 1)
        then coalesce(p_discounts_minor[v_idx], 0)
      else 0
    end;

    if v_discount < 0 or v_discount > v_svc.price_minor then
      raise exception 'invalid_service_discount' using errcode = '22023';
    end if;

    v_total_minutes := v_total_minutes + v_svc.estimated_minutes;
    v_total_minor := v_total_minor + (v_svc.price_minor - v_discount);
  end loop;

  v_off_hours_reason := boxik_private.authorize_off_hours(
    p_workspace_id,
    p_scheduled_start,
    p_scheduled_start + make_interval(mins => v_total_minutes),
    p_off_hours_reason
  );

  v_initial_status := case when p_is_walk_in then 'received' else 'reserved' end;

  insert into boxik.appointments (
    workspace_id,
    customer_id,
    vehicle_id,
    box_id,
    status,
    is_walk_in,
    scheduled_start,
    scheduled_end,
    received_at,
    notes,
    total_minor,
    created_by,
    is_off_hours,
    off_hours_reason,
    off_hours_authorized_by
  ) values (
    p_workspace_id,
    p_customer_id,
    p_vehicle_id,
    p_box_id,
    v_initial_status,
    p_is_walk_in,
    p_scheduled_start,
    p_scheduled_start + make_interval(mins => v_total_minutes),
    case when p_is_walk_in then now() else null end,
    nullif(trim(coalesce(p_notes, '')), ''),
    v_total_minor,
    v_uid,
    v_off_hours_reason is not null,
    v_off_hours_reason,
    case when v_off_hours_reason is not null then v_uid end
  )
  returning id into v_appt_id;

  for v_idx in 1..array_length(p_service_ids, 1) loop
    select * into v_svc
    from boxik.services s
    where s.id = p_service_ids[v_idx]
      and s.workspace_id = p_workspace_id;

    v_discount := case
      when p_discounts_minor is not null and v_idx <= array_length(p_discounts_minor, 1)
        then coalesce(p_discounts_minor[v_idx], 0)
      else 0
    end;

    insert into boxik.appointment_services (
      workspace_id,
      appointment_id,
      service_id,
      service_name_snapshot,
      unit_price_minor,
      discount_minor,
      estimated_minutes_snapshot,
      complexity_points_snapshot
    ) values (
      p_workspace_id,
      v_appt_id,
      v_svc.id,
      v_svc.name,
      v_svc.price_minor,
      v_discount,
      v_svc.estimated_minutes,
      v_svc.complexity_points
    );
  end loop;

  insert into boxik.appointment_status_events (
    workspace_id,
    appointment_id,
    from_status,
    to_status,
    reason,
    actor_user_id
  ) values (
    p_workspace_id,
    v_appt_id,
    null,
    v_initial_status,
    case when p_is_walk_in then 'Recepción directa sin turno previo' else 'Reserva creada' end,
    v_uid
  );

  perform boxik_private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'appointment.created',
    'appointments',
    v_appt_id::text,
    null,
    jsonb_build_object(
      'status', v_initial_status,
      'is_walk_in', p_is_walk_in,
      'box_id', p_box_id,
      'scheduled_start', p_scheduled_start,
      'total_minor', v_total_minor
    )
  );

  if v_off_hours_reason is not null then
    perform boxik_private.record_off_hours(v_appt_id, v_off_hours_reason, 'create');
  end if;

  return v_appt_id;
end;
$$;

CREATE TABLE boxik.roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid,
    key text NOT NULL,
    name text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    is_system boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT roles_check CHECK ((((is_system = true) AND (workspace_id IS NULL)) OR ((is_system = false) AND (workspace_id IS NOT NULL)))),
    CONSTRAINT roles_key_check CHECK ((key ~ '^[a-z0-9_]{2,48}$'::text)),
    CONSTRAINT roles_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 2) AND (length(TRIM(BOTH FROM name)) <= 80)))
);

ALTER TABLE ONLY boxik.roles FORCE ROW LEVEL SECURITY;

CREATE FUNCTION boxik.create_custom_role(p_workspace_id uuid, p_key text, p_name text, p_description text, p_permission_codes text[]) RETURNS boxik.roles
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid;
  v_role boxik.roles;
  v_code text;
begin
  v_uid := (select auth.uid());
  perform boxik_private.assert_permission(p_workspace_id, 'roles.manage');

  if coalesce(array_length(p_permission_codes, 1), 0) = 0 then
    raise exception 'at_least_one_permission_required' using errcode = '22023';
  end if;

  -- Validar que todo permiso pertenezca al catálogo y el actor lo posea
  foreach v_code in array p_permission_codes loop
    if not exists (select 1 from boxik.permissions p where p.code = v_code) then
      raise exception 'unknown_permission: %', v_code using errcode = '22023';
    end if;
    if not boxik_private.has_permission(p_workspace_id, v_code) then
      raise exception 'cannot_grant_higher_permissions: %', v_code using errcode = '42501';
    end if;
  end loop;

  insert into boxik.roles (workspace_id, key, name, description, is_system)
  values (p_workspace_id, lower(trim(p_key)), trim(p_name), coalesce(trim(p_description), ''), false)
  returning * into v_role;

  insert into boxik.role_permissions (role_id, permission_code)
  select v_role.id, distinct_code
  from unnest(p_permission_codes) as distinct_code
  on conflict do nothing;

  perform boxik_private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'role.created',
    'roles',
    v_role.id::text,
    null,
    jsonb_build_object('key', v_role.key, 'name', v_role.name, 'permissions', p_permission_codes)
  );

  return v_role;
end;
$$;

CREATE FUNCTION boxik.create_invitation(p_workspace_id uuid, p_email text, p_role_id uuid, p_expires_in_days integer DEFAULT 7) RETURNS TABLE(invitation_id uuid, workspace_id uuid, workspace_name text, role_id uuid, role_name text, email text, token text, expires_at timestamp with time zone)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid;
  v_target_role_is_owner boolean;
  v_rec record;
begin
  v_uid := (select auth.uid());
  perform boxik_private.assert_permission(p_workspace_id, 'members.invite');

  select (r.is_system and r.key = 'owner')
    into v_target_role_is_owner
  from boxik.roles r
  where r.id = p_role_id
    and (r.workspace_id is null or r.workspace_id = p_workspace_id);

  if not found then
    raise exception 'invalid_role_for_workspace' using errcode = '42501';
  end if;

  if v_target_role_is_owner and not boxik_private.actor_has_owner_role(p_workspace_id) then
    raise exception 'only_owner_can_invite_owner' using errcode = '42501';
  end if;

  if not boxik_private.role_permissions_subset_of_actor(p_workspace_id, p_role_id) then
    raise exception 'cannot_grant_higher_permissions' using errcode = '42501';
  end if;

  select * into v_rec
  from boxik_private.insert_invitation_internal(
    p_workspace_id,
    p_email,
    p_role_id,
    p_expires_in_days,
    v_uid
  );

  perform boxik_private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'invitation.created',
    'workspace_invitations',
    v_rec.invitation_id::text,
    null,
    jsonb_build_object(
      'role_id', v_rec.role_id,
      'role_name', v_rec.role_name,
      'email', v_rec.email,
      'expires_at', v_rec.expires_at
    )
  );

  return query
  select
    v_rec.invitation_id,
    v_rec.workspace_id,
    v_rec.workspace_name,
    v_rec.role_id,
    v_rec.role_name,
    v_rec.email,
    v_rec.token,
    v_rec.expires_at;
end;
$$;

CREATE FUNCTION boxik.create_organization_with_workspace(p_org_display_name text, p_workspace_name text, p_workspace_slug text, p_owner_email text DEFAULT NULL::text, p_idempotency_key text DEFAULT NULL::text, p_timezone text DEFAULT 'America/Argentina/Buenos_Aires'::text, p_country_code text DEFAULT 'AR'::text, p_currency_code text DEFAULT 'ARS'::text) RETURNS TABLE(organization_id uuid, workspace_id uuid, workspace_slug text, workspace_name text, invitation_id uuid, invite_email text, invite_token text, invite_expires_at timestamp with time zone)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $_$
declare
  v_uid uuid;
  v_clean_slug text;
  v_clean_key text;
  v_org_id uuid;
  v_ws_id uuid;
  v_ws_name text;
  v_existing_slug text;
  v_plan_id uuid;
  v_owner_role_id uuid := '10000000-0000-4000-8000-000000000001'::uuid;
  v_inv record;
begin
  v_uid := (select auth.uid());
  perform boxik_private.assert_platform_admin();

  v_clean_slug := lower(trim(coalesce(p_workspace_slug, '')));
  if v_clean_slug !~ '^[a-z0-9-]{3,48}$' then
    raise exception 'invalid_workspace_slug' using errcode = '22023';
  end if;

  v_clean_key := nullif(trim(coalesce(p_idempotency_key, '')), '');

  if v_clean_key is not null then
    select o.id, w.id, w.slug, w.name
      into v_org_id, v_ws_id, v_existing_slug, v_ws_name
    from boxik.organizations o
    join boxik.workspaces w on w.organization_id = o.id
    where o.idempotency_key = v_clean_key
    order by w.created_at asc
    limit 1;

    if found then
      return query
      select
        v_org_id,
        v_ws_id,
        v_existing_slug,
        v_ws_name,
        null::uuid,
        null::text,
        null::text,
        null::timestamptz;
      return;
    end if;
  end if;

  select p.id into v_plan_id
  from boxik.plans p
  where p.code = 'base'
  limit 1;

  if not found then
    raise exception 'base_plan_missing' using errcode = 'P0002';
  end if;

  insert into boxik.organizations (
    display_name,
    country_code,
    status,
    idempotency_key,
    created_by
  ) values (
    trim(p_org_display_name),
    upper(trim(coalesce(p_country_code, 'AR'))),
    'active',
    v_clean_key,
    v_uid
  )
  returning id into v_org_id;

  insert into boxik.organization_subscriptions (
    organization_id,
    plan_id,
    status
  ) values (
    v_org_id,
    v_plan_id,
    'active'
  );

  insert into boxik.workspaces (
    organization_id,
    name,
    slug,
    status,
    timezone,
    country_code,
    currency_code
  ) values (
    v_org_id,
    trim(p_workspace_name),
    v_clean_slug,
    'active',
    coalesce(nullif(trim(p_timezone), ''), 'America/Argentina/Buenos_Aires'),
    upper(trim(coalesce(p_country_code, 'AR'))),
    upper(trim(coalesce(p_currency_code, 'ARS')))
  )
  returning id, name into v_ws_id, v_ws_name;

  insert into boxik.workspace_settings (workspace_id)
  values (v_ws_id);

  perform boxik_private.write_audit_log(
    null,
    v_uid,
    true,
    'platform.workspace_created',
    'workspaces',
    v_ws_id::text,
    null,
    jsonb_build_object(
      'organization_id', v_org_id,
      'organization_name', trim(p_org_display_name),
      'workspace_slug', v_clean_slug,
      'workspace_name', v_ws_name
    )
  );

  if nullif(trim(coalesce(p_owner_email, '')), '') is not null then
    select * into v_inv
    from boxik_private.insert_invitation_internal(
      v_ws_id,
      p_owner_email,
      v_owner_role_id,
      7,
      v_uid
    );

    perform boxik_private.write_audit_log(
      null,
      v_uid,
      true,
      'platform.owner_invited',
      'workspace_invitations',
      v_inv.invitation_id::text,
      null,
      jsonb_build_object(
        'workspace_id', v_ws_id,
        'email', v_inv.email,
        'expires_at', v_inv.expires_at
      )
    );

    return query
    select
      v_org_id,
      v_ws_id,
      v_clean_slug,
      v_ws_name,
      v_inv.invitation_id,
      v_inv.email,
      v_inv.token,
      v_inv.expires_at;
    return;
  end if;

  return query
  select
    v_org_id,
    v_ws_id,
    v_clean_slug,
    v_ws_name,
    null::uuid,
    null::text,
    null::text,
    null::timestamptz;
end;
$_$;

CREATE FUNCTION boxik.crm_loyalty_metrics(p_workspace_id uuid, p_from date, p_to date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_tz text;
  v_start timestamptz;
  v_end timestamptz;
  v_new bigint;
  v_returning bigint;
  v_recovered bigint;
  v_avg_days numeric;
  v_return_rate numeric;
begin
  perform boxik_private.assert_permission(p_workspace_id, 'crm.read');

  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'invalid_date_range' using errcode = '22023';
  end if;

  select coalesce(w.timezone, 'America/Argentina/Buenos_Aires') into v_tz
  from boxik.workspaces w where w.id = p_workspace_id;
  v_start := p_from::timestamp at time zone v_tz;
  v_end := (p_to + 1)::timestamp at time zone v_tz;

  with visits as (
    select
      a.customer_id,
      coalesce(a.received_at, a.scheduled_start) as visited_at,
      lag(coalesce(a.received_at, a.scheduled_start)) over w as previous_at
    from boxik.appointments a
    where a.workspace_id = p_workspace_id
      and a.status in ('received', 'in_progress', 'ready', 'delivered')
    window w as (partition by a.customer_id order by coalesce(a.received_at, a.scheduled_start), a.id)
  ),
  in_period as (
    select customer_id, bool_or(previous_at is null) as is_new
    from visits
    where visited_at >= v_start and visited_at < v_end
    group by customer_id
  ),
  per_customer as (
    select customer_id, count(*) as visit_count
    from visits
    group by customer_id
  )
  select
    (select count(*) from in_period where is_new),
    (select count(*) from in_period where not is_new),
    (select round(avg(extract(epoch from (visited_at - previous_at)) / 86400)::numeric, 1)
       from visits where previous_at is not null),
    (select round(100.0 * count(*) filter (where visit_count > 1) / nullif(count(*), 0), 1)
       from per_customer)
    into v_new, v_returning, v_avg_days, v_return_rate;

  select count(*) into v_recovered
  from boxik.customer_followups cf
  where cf.workspace_id = p_workspace_id
    and cf.status = 'converted'
    and cf.closed_at >= v_start
    and cf.closed_at < v_end;

  return jsonb_build_object(
    'new_customers', v_new,
    'returning_customers', v_returning,
    'recovered_customers', v_recovered,
    'avg_days_between_visits', v_avg_days,
    'return_rate_pct', v_return_rate
  );
end;
$$;

CREATE FUNCTION boxik.crm_segmented_customers(p_workspace_id uuid) RETURNS TABLE(customer_id uuid, full_name text, phone_e164 text, segment text, days_since_last_visit integer, total_visits bigint, total_paid_minor bigint, last_visit_at timestamp with time zone, primary_vehicle_plate text, primary_vehicle_model text, open_followup_id uuid, open_followup_status text, next_action_at timestamp with time zone, last_contact_at timestamp with time zone, frequent_services text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_recent_days integer;
  v_recover_days integer;
  v_inactive_days integer;
begin
  perform boxik_private.assert_permission(p_workspace_id, 'crm.read');

  select ws.crm_recent_max_days, ws.crm_recover_max_days, ws.crm_inactive_max_days
    into v_recent_days, v_recover_days, v_inactive_days
  from boxik.workspace_settings ws
  where ws.workspace_id = p_workspace_id;

  v_recent_days := coalesce(v_recent_days, 30);
  v_recover_days := coalesce(v_recover_days, 60);
  v_inactive_days := coalesce(v_inactive_days, 90);

  return query
  with base as (
    select
      c.id,
      c.full_name,
      c.phone_e164,
      coalesce(cs.total_visits, 0)::bigint as visits,
      coalesce(cs.total_paid_minor, 0)::bigint as paid,
      cs.last_visit_at as last_visit,
      greatest(0, extract(day from (now() - cs.last_visit_at))::integer) as days_since
    from boxik.customers c
    left join boxik.customer_stats cs
      on cs.workspace_id = c.workspace_id and cs.customer_id = c.id
    where c.workspace_id = p_workspace_id
      and c.archived_at is null
      and c.anonymized_at is null
  )
  select
    b.id,
    b.full_name,
    b.phone_e164,
    case
      when b.last_visit is null then 'new'
      when b.days_since <= v_recent_days and b.visits >= 5 then 'vip'
      when b.days_since <= v_recent_days then 'frequent'
      when b.days_since <= v_recover_days then 'at_risk'
      when b.days_since <= v_inactive_days then 'inactive'
      else 'dormant'
    end,
    case when b.last_visit is null then null::integer else b.days_since end,
    b.visits,
    b.paid,
    b.last_visit,
    pv.plate,
    pv.model_label,
    cf.id,
    cf.status,
    cf.next_action_at,
    lc.last_contact,
    fs.names
  from base b
  left join lateral (
    select
      coalesce(v.plate_normalized, 'SIN PATENTE') as plate,
      trim(v.brand || ' ' || v.model) as model_label
    from boxik.vehicles v
    where v.workspace_id = p_workspace_id
      and v.customer_id = b.id
      and v.archived_at is null
    order by v.created_at asc
    limit 1
  ) pv on true
  left join boxik.customer_followups cf
    on cf.workspace_id = p_workspace_id
   and cf.customer_id = b.id
   and cf.status in ('pending', 'contacted', 'responded')
  left join lateral (
    select max(fa.created_at) as last_contact
    from boxik.customer_followups f
    join boxik.followup_activities fa
      on fa.workspace_id = f.workspace_id and fa.followup_id = f.id
    where f.workspace_id = p_workspace_id
      and f.customer_id = b.id
      and fa.activity_type in ('whatsapp_link_generated', 'call')
  ) lc on true
  left join lateral (
    select string_agg(t.service_name, ', ' order by t.uses desc, t.service_name) as names
    from (
      select aps.service_name_snapshot as service_name, count(*) as uses
      from boxik.appointments a
      join boxik.appointment_services aps
        on aps.workspace_id = a.workspace_id and aps.appointment_id = a.id
      where a.workspace_id = p_workspace_id
        and a.customer_id = b.id
        and a.status in ('received', 'in_progress', 'ready', 'delivered')
      group by aps.service_name_snapshot
      order by uses desc, service_name
      limit 2
    ) t
  ) fs on true
  order by (b.last_visit is null) desc, b.days_since desc, b.full_name asc, b.id;
end;
$$;

CREATE FUNCTION boxik.dashboard_summary(p_workspace_id uuid, p_period text DEFAULT 'day'::text, p_ref_date date DEFAULT CURRENT_DATE) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_tz text;
  v_start timestamptz;
  v_end timestamptz;
  v_has_finance boolean;
  v_by_status jsonb;
  v_total_appts bigint := 0;
  v_delivered bigint := 0;
  v_active bigint := 0;
  v_cancelled bigint := 0;
  v_avg_mins numeric := 0;
  v_productivity jsonb;
  v_new_cust bigint := 0;
  v_ret_cust bigint := 0;
  v_gross bigint := 0;
  v_refunds bigint := 0;
  v_corrections bigint := 0;
  v_net_rev bigint := 0;
  v_expenses bigint := 0;
  v_avg_ticket bigint := 0;
  v_balances jsonb;
  v_by_method jsonb;
  v_finance jsonb := null;
begin
  perform boxik_private.assert_permission(p_workspace_id, 'dashboard.read');
  v_has_finance := boxik_private.has_permission(p_workspace_id, 'dashboard.finance');

  select coalesce(timezone, 'America/Argentina/Buenos_Aires') into v_tz
  from boxik.workspaces where id = p_workspace_id;

  if p_period = 'week' then
    v_start := (date_trunc('week', p_ref_date::timestamp) at time zone v_tz);
    v_end := v_start + interval '7 days';
  elsif p_period = 'month' then
    v_start := (date_trunc('month', p_ref_date::timestamp) at time zone v_tz);
    v_end := ((date_trunc('month', p_ref_date::timestamp) + interval '1 month') at time zone v_tz);
  else
    v_start := (p_ref_date::timestamp at time zone v_tz);
    v_end := v_start + interval '1 day';
  end if;

  select
    count(*),
    count(*) filter (where a.status = 'delivered'),
    count(*) filter (where a.status in ('reserved', 'received', 'in_progress', 'ready')),
    count(*) filter (where a.status in ('cancelled', 'no_show')),
    jsonb_build_object(
      'reserved',    count(*) filter (where a.status = 'reserved'),
      'received',    count(*) filter (where a.status = 'received'),
      'in_progress', count(*) filter (where a.status = 'in_progress'),
      'ready',       count(*) filter (where a.status = 'ready'),
      'delivered',   count(*) filter (where a.status = 'delivered'),
      'cancelled',   count(*) filter (where a.status = 'cancelled'),
      'no_show',     count(*) filter (where a.status = 'no_show')
    )
    into v_total_appts, v_delivered, v_active, v_cancelled, v_by_status
  from boxik.appointments a
  where a.workspace_id = p_workspace_id
    and a.scheduled_start >= v_start
    and a.scheduled_start < v_end;

  select coalesce(round(avg(sub.mins), 0), 0)
    into v_avg_mins
  from (
    select sum(aps.estimated_minutes_snapshot)::numeric as mins
    from boxik.appointments a
    join boxik.appointment_services aps
      on aps.appointment_id = a.id and aps.workspace_id = a.workspace_id
    where a.workspace_id = p_workspace_id
      and a.scheduled_start >= v_start
      and a.scheduled_start < v_end
      and a.status not in ('cancelled', 'no_show')
    group by a.id
  ) sub;

  with completed_appts as (
    select
      a.id as appointment_id,
      coalesce(sum(aps.complexity_points_snapshot), 0) as appt_points
    from boxik.appointments a
    join boxik.appointment_services aps
      on aps.appointment_id = a.id and aps.workspace_id = a.workspace_id
    where a.workspace_id = p_workspace_id
      and a.status in ('ready', 'delivered')
      and coalesce(a.delivered_at, a.ready_at, a.scheduled_end) >= v_start
      and coalesce(a.delivered_at, a.ready_at, a.scheduled_end) < v_end
    group by a.id
  ),
  workers_per_appt as (
    select
      aa.appointment_id,
      aa.employee_id,
      count(*) over (partition by aa.appointment_id) as worker_count
    from boxik.appointment_assignments aa
    join completed_appts ca on ca.appointment_id = aa.appointment_id
    where aa.workspace_id = p_workspace_id
      and aa.assignment_role = 'worker'
      and aa.unassigned_at is null
    group by aa.appointment_id, aa.employee_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'employee_id', e.id,
    'employee_name', e.full_name,
    'vehicles_count', coalesce(t.vehicles_count, 0),
    'weighted_points', coalesce(t.weighted_points, 0)
  ) order by coalesce(t.weighted_points, 0) desc, e.full_name asc), '[]'::jsonb)
    into v_productivity
  from boxik.employees e
  left join (
    select
      wpa.employee_id,
      count(distinct wpa.appointment_id)::bigint as vehicles_count,
      round(sum(ca.appt_points / greatest(wpa.worker_count, 1)), 2) as weighted_points
    from workers_per_appt wpa
    join completed_appts ca on ca.appointment_id = wpa.appointment_id
    group by wpa.employee_id
  ) t on t.employee_id = e.id
  where e.workspace_id = p_workspace_id
    and e.is_active = true;

  with period_customers as (
    select distinct a.customer_id
    from boxik.appointments a
    where a.workspace_id = p_workspace_id
      and a.scheduled_start >= v_start
      and a.scheduled_start < v_end
      and a.status not in ('cancelled', 'no_show')
  ),
  first_visits as (
    select
      a.customer_id,
      min(a.scheduled_start) as first_visit
    from boxik.appointments a
    where a.workspace_id = p_workspace_id
      and a.status not in ('cancelled', 'no_show')
    group by a.customer_id
  )
  select
    count(*) filter (where fv.first_visit >= v_start and fv.first_visit < v_end),
    count(*) filter (where fv.first_visit < v_start)
    into v_new_cust, v_ret_cust
  from period_customers pc
  join first_visits fv on fv.customer_id = pc.customer_id;

  -- D-08 / RBAC estricto: solo incluir bloque financiero cuando el actor tiene dashboard.finance
  if v_has_finance then
    select
      coalesce(sum(p.amount_minor) filter (where p.kind = 'payment'), 0),
      coalesce(sum(p.amount_minor) filter (where p.kind = 'refund' and not p.is_correction), 0),
      coalesce(sum(p.amount_minor) filter (where p.is_correction), 0)
      into v_gross, v_refunds, v_corrections
    from boxik.payments p
    where p.workspace_id = p_workspace_id
      and p.status = 'confirmed'
      and p.occurred_at >= v_start
      and p.occurred_at < v_end;

    v_net_rev := v_gross - v_refunds - v_corrections;

    select coalesce(sum(case when e.correction_of_expense_id is null then e.amount_minor else -e.amount_minor end), 0)
      into v_expenses
    from boxik.expenses e
    where e.workspace_id = p_workspace_id
      and e.status = 'confirmed'
      and e.occurred_at >= v_start
      and e.occurred_at < v_end;

    select coalesce(round(avg(a.total_minor)), 0)::bigint
      into v_avg_ticket
    from boxik.appointments a
    where a.workspace_id = p_workspace_id
      and a.scheduled_start >= v_start
      and a.scheduled_start < v_end
      and a.status = 'delivered';

    -- Cada turno cae en un solo grupo. Entregados, en curso y vencidos son saldos a hoy;
    -- las reservas son las del período que todavía no terminaron.
    select jsonb_build_object(
      'pending_balance_minor', coalesce(sum(ab.balance_due_minor) filter (where a.status = 'delivered'), 0),
      'in_progress_balance_minor', coalesce(sum(ab.balance_due_minor)
        filter (where a.status in ('received', 'in_progress', 'ready')), 0),
      'reservations', jsonb_build_object(
        'count', count(*) filter (where b.upcoming),
        'total_minor', coalesce(sum(ab.total_minor) filter (where b.upcoming), 0),
        'advance_paid_minor', coalesce(sum(ab.net_paid_minor) filter (where b.upcoming), 0),
        'remaining_minor', coalesce(sum(ab.balance_due_minor) filter (where b.upcoming), 0)
      ),
      'overdue_reservations', jsonb_build_object(
        'count', count(*) filter (where b.overdue),
        'total_minor', coalesce(sum(ab.total_minor) filter (where b.overdue), 0),
        'advance_paid_minor', coalesce(sum(ab.net_paid_minor) filter (where b.overdue), 0),
        'remaining_minor', coalesce(sum(ab.balance_due_minor) filter (where b.overdue), 0)
      )
    )
      into v_balances
    from boxik.appointment_balances ab
    join boxik.appointments a on a.id = ab.appointment_id and a.workspace_id = ab.workspace_id
    cross join lateral (
      select
        a.status = 'reserved' and a.scheduled_end <= now() as overdue,
        a.status = 'reserved' and a.scheduled_end > now()
          and a.scheduled_start >= v_start and a.scheduled_start < v_end as upcoming
    ) b
    where ab.workspace_id = p_workspace_id
      and a.status not in ('cancelled', 'no_show');

    select coalesce(jsonb_agg(jsonb_build_object(
      'method_name', pm.name,
      'net_minor', coalesce(t.net_minor, 0)
    ) order by pm.sort_order asc), '[]'::jsonb)
      into v_by_method
    from boxik.payment_methods pm
    left join (
      select
        p.payment_method_id,
        sum(case when p.kind = 'payment' then p.amount_minor else -p.amount_minor end) as net_minor
      from boxik.payments p
      where p.workspace_id = p_workspace_id
        and p.status = 'confirmed'
        and p.occurred_at >= v_start
        and p.occurred_at < v_end
      group by p.payment_method_id
    ) t on t.payment_method_id = pm.id
    where pm.workspace_id = p_workspace_id;

    v_finance := jsonb_build_object(
      'gross_revenue_minor', v_gross,
      'refunds_minor', v_refunds,
      'corrections_minor', v_corrections,
      'net_revenue_minor', v_net_rev,
      'expenses_minor', v_expenses,
      'net_result_minor', v_net_rev - v_expenses,
      'avg_ticket_minor', v_avg_ticket,
      'by_payment_method', v_by_method
    ) || v_balances;
  end if;

  return jsonb_build_object(
    'period', p_period,
    'timezone', v_tz,
    'range_start', v_start,
    'range_end', v_end,
    'has_finance_access', v_has_finance,
    'operations', jsonb_build_object(
      'total_appointments', v_total_appts,
      'delivered_count', v_delivered,
      'active_count', v_active,
      'cancelled_count', v_cancelled,
      'avg_estimated_minutes', v_avg_mins,
      'by_status', v_by_status
    ),
    'productivity', v_productivity,
    'customers', jsonb_build_object(
      'new_customers', coalesce(v_new_cust, 0),
      'returning_customers', coalesce(v_ret_cust, 0)
    ),
    'finance', v_finance
  );
end;
$$;

CREATE FUNCTION boxik.export_suspended_workspace_data(p_workspace_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid;
  v_ws boxik.workspaces;
  v_settings boxik.workspace_settings;
  v_is_owner boolean;
  v_members jsonb;
  v_roles jsonb;
  v_customers jsonb;
  v_vehicles jsonb;
  v_services jsonb;
  v_employees jsonb;
  v_appointments jsonb;
  v_payments jsonb;
  v_expenses jsonb;
  v_audit jsonb;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  select exists (
    select 1
    from boxik.workspace_members wm
    join boxik.roles r on r.id = wm.role_id
    where wm.workspace_id = p_workspace_id
      and wm.user_id = v_uid
      and wm.status = 'active'
      and r.is_system = true
      and r.key = 'owner'
  ) into v_is_owner;

  if not v_is_owner then
    raise exception 'owner_required_for_export' using errcode = '42501';
  end if;

  select * into v_ws
  from boxik.workspaces
  where id = p_workspace_id;

  if not found then
    raise exception 'workspace_not_found' using errcode = 'P0002';
  end if;

  select * into v_settings
  from boxik.workspace_settings
  where workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'member_id', wm.id,
    'full_name', up.full_name,
    'email', up.email::text,
    'role_key', r.key,
    'role_name', r.name,
    'status', wm.status,
    'joined_at', wm.joined_at
  ) order by wm.joined_at), '[]'::jsonb)
    into v_members
  from boxik.workspace_members wm
  join boxik.roles r on r.id = wm.role_id
  left join boxik.user_profiles up on up.id = wm.user_id
  where wm.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'role_id', r.id,
    'key', r.key,
    'name', r.name,
    'is_system', r.is_system
  ) order by r.name), '[]'::jsonb)
    into v_roles
  from boxik.roles r
  where r.workspace_id = p_workspace_id or r.workspace_id is null;

  select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at), '[]'::jsonb)
    into v_customers
  from boxik.customers c
  where c.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(to_jsonb(v) order by v.created_at), '[]'::jsonb)
    into v_vehicles
  from boxik.vehicles v
  where v.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(to_jsonb(s) order by s.name), '[]'::jsonb)
    into v_services
  from boxik.services s
  where s.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(to_jsonb(e) order by e.full_name), '[]'::jsonb)
    into v_employees
  from boxik.employees e
  where e.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(to_jsonb(a) order by a.scheduled_start desc), '[]'::jsonb)
    into v_appointments
  from boxik.appointments a
  where a.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(to_jsonb(p) order by p.occurred_at desc), '[]'::jsonb)
    into v_payments
  from boxik.payments p
  where p.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(to_jsonb(ex) order by ex.occurred_at desc), '[]'::jsonb)
    into v_expenses
  from boxik.expenses ex
  where ex.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', al.id,
    'action', al.action,
    'entity_type', al.entity_type,
    'entity_id', al.entity_id,
    'created_at', al.created_at
  ) order by al.created_at desc), '[]'::jsonb)
    into v_audit
  from (
    select id, action, entity_type, entity_id, created_at
    from boxik.audit_logs
    where workspace_id = p_workspace_id
    order by created_at desc
    limit 200
  ) al;

  perform boxik_private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'workspace.owner_export',
    'workspaces',
    p_workspace_id::text,
    null,
    jsonb_build_object('workspace_status', v_ws.status, 'scope', 'full_workspace_data')
  );

  return jsonb_build_object(
    'exported_at', now(),
    'export_scope', 'full_workspace_data',
    'workspace', jsonb_build_object(
      'id', v_ws.id,
      'name', v_ws.name,
      'slug', v_ws.slug,
      'status', v_ws.status,
      'timezone', v_ws.timezone,
      'country_code', v_ws.country_code,
      'currency_code', v_ws.currency_code,
      'contact_phone_e164', v_ws.contact_phone_e164,
      'contact_email', v_ws.contact_email::text,
      'address', v_ws.address,
      'suspended_at', v_ws.suspended_at,
      'suspended_reason', v_ws.suspended_reason
    ),
    'settings', to_jsonb(v_settings),
    'members', v_members,
    'roles', v_roles,
    'customers', v_customers,
    'vehicles', v_vehicles,
    'services', v_services,
    'employees', v_employees,
    'appointments', v_appointments,
    'payments', v_payments,
    'expenses', v_expenses,
    'recent_audit_events', v_audit
  );
end;
$$;

CREATE FUNCTION boxik.finance_inconsistencies(p_workspace_id uuid) RETURNS TABLE(issue text, record_id uuid, amount_minor bigint, occurred_at timestamp with time zone, suggestion text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  perform boxik_private.assert_permission(p_workspace_id, 'finance.reports');
  return query
  select 'overpaid_appointment'::text, ab.appointment_id, ab.net_paid_minor - ab.total_minor, a.scheduled_start,
         'refund_or_correct_excess'::text
  from boxik.appointment_balances ab
  join boxik.appointments a on a.id = ab.appointment_id and a.workspace_id = ab.workspace_id
  where ab.workspace_id = p_workspace_id and ab.net_paid_minor > ab.total_minor
  union all
  select 'voided_after_close'::text, x.id, x.amount, x.voided_at, 'review_closed_session'::text
  from (
    select p.workspace_id, p.id, p.amount_minor as amount, p.voided_at, p.cash_session_id from boxik.payments p where p.status = 'voided'
    union all
    select e.workspace_id, e.id, e.amount_minor, e.voided_at, e.cash_session_id from boxik.expenses e where e.status = 'voided'
    union all
    select m.workspace_id, m.id, m.amount_minor, m.voided_at, m.cash_session_id from boxik.cash_movements m where m.status = 'voided'
  ) x
  join boxik.cash_sessions cs on cs.id = x.cash_session_id and cs.workspace_id = x.workspace_id
  where x.workspace_id = p_workspace_id and cs.status = 'closed' and x.voided_at > cs.closed_at
  order by 4 desc;
end;
$$;

CREATE FUNCTION boxik.finance_report(p_workspace_id uuid, p_period text DEFAULT 'day'::text, p_ref_date date DEFAULT CURRENT_DATE) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_tz text;
  v_start timestamptz;
  v_end timestamptz;
  v_gross_revenue bigint := 0;
  v_refunds bigint := 0;
  v_corrections bigint := 0;
  v_net_revenue bigint := 0;
  v_expenses bigint := 0;
  v_by_method jsonb;
  v_by_expense_cat jsonb;
  v_cash_deposits bigint := 0;
  v_cash_withdrawals bigint := 0;
begin
  perform boxik_private.assert_permission(p_workspace_id, 'finance.reports');

  select coalesce(timezone, 'America/Argentina/Buenos_Aires') into v_tz
  from boxik.workspaces where id = p_workspace_id;

  if p_period = 'week' then
    v_start := (date_trunc('week', p_ref_date::timestamp) at time zone v_tz);
    v_end := v_start + interval '7 days';
  elsif p_period = 'month' then
    v_start := (date_trunc('month', p_ref_date::timestamp) at time zone v_tz);
    v_end := ((date_trunc('month', p_ref_date::timestamp) + interval '1 month') at time zone v_tz);
  else
    v_start := (p_ref_date::timestamp at time zone v_tz);
    v_end := v_start + interval '1 day';
  end if;

  select
    coalesce(sum(p.amount_minor) filter (where p.kind = 'payment'), 0),
    coalesce(sum(p.amount_minor) filter (where p.kind = 'refund' and not p.is_correction), 0),
    coalesce(sum(p.amount_minor) filter (where p.is_correction), 0)
    into v_gross_revenue, v_refunds, v_corrections
  from boxik.payments p
  where p.workspace_id = p_workspace_id
    and p.status = 'confirmed'
    and p.occurred_at >= v_start
    and p.occurred_at < v_end;

  v_net_revenue := v_gross_revenue - v_refunds - v_corrections;

  select coalesce(sum(case when e.correction_of_expense_id is null then e.amount_minor else -e.amount_minor end), 0)
    into v_expenses
  from boxik.expenses e
  where e.workspace_id = p_workspace_id
    and e.status = 'confirmed'
    and e.occurred_at >= v_start
    and e.occurred_at < v_end;

  select coalesce(jsonb_agg(jsonb_build_object(
    'method_id', pm.id,
    'method_name', pm.name,
    'net_minor', coalesce(t.net_minor, 0)
  ) order by pm.sort_order asc), '[]'::jsonb)
    into v_by_method
  from boxik.payment_methods pm
  left join (
    select
      p.payment_method_id,
      sum(case when p.kind = 'payment' then p.amount_minor else -p.amount_minor end) as net_minor
    from boxik.payments p
    where p.workspace_id = p_workspace_id
      and p.status = 'confirmed'
      and p.occurred_at >= v_start
      and p.occurred_at < v_end
    group by p.payment_method_id
  ) t on t.payment_method_id = pm.id
  where pm.workspace_id = p_workspace_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'category_id', ec.id,
    'category_name', ec.name,
    'total_minor', coalesce(t.total_minor, 0)
  ) order by coalesce(t.total_minor, 0) desc, ec.name asc), '[]'::jsonb)
    into v_by_expense_cat
  from boxik.expense_categories ec
  left join (
    select e.expense_category_id, sum(case when e.correction_of_expense_id is null then e.amount_minor else -e.amount_minor end) as total_minor
    from boxik.expenses e
    where e.workspace_id = p_workspace_id
      and e.status = 'confirmed'
      and e.occurred_at >= v_start
      and e.occurred_at < v_end
    group by e.expense_category_id
  ) t on t.expense_category_id = ec.id
  where ec.workspace_id = p_workspace_id;

  select
    coalesce(sum(case when cm.correction_of_movement_id is null then cm.amount_minor else -cm.amount_minor end)
      filter (where cm.movement_type in ('deposit', 'adjustment_in')), 0),
    coalesce(sum(case when cm.correction_of_movement_id is null then cm.amount_minor else -cm.amount_minor end)
      filter (where cm.movement_type in ('withdrawal', 'adjustment_out')), 0)
    into v_cash_deposits, v_cash_withdrawals
  from boxik.cash_movements cm
  where cm.workspace_id = p_workspace_id
    and cm.status = 'confirmed'
    and cm.occurred_at >= v_start
    and cm.occurred_at < v_end;

  return jsonb_build_object(
    'period', p_period,
    'range_start', v_start,
    'range_end', v_end,
    'gross_revenue_minor', v_gross_revenue,
    'refunds_minor', v_refunds,
    'corrections_minor', v_corrections,
    'net_revenue_minor', v_net_revenue,
    'expenses_minor', v_expenses,
    'net_result_minor', v_net_revenue - v_expenses,
    'by_payment_method', v_by_method,
    'by_expense_category', v_by_expense_cat,
    'cash_movements_summary', jsonb_build_object(
      'deposits_minor', v_cash_deposits,
      'withdrawals_minor', v_cash_withdrawals
    )
  );
end;
$$;

CREATE FUNCTION boxik.get_invitation_preview(p_token text) RETURNS TABLE(invitation_id uuid, workspace_name text, workspace_slug text, role_name text, masked_email text, status text, expires_at timestamp with time zone, is_valid boolean)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_hash bytea;
  v_clean_token text;
begin
  v_clean_token := trim(coalesce(p_token, ''));
  if length(v_clean_token) < 16 then
    return;
  end if;

  v_hash := extensions.digest(convert_to(v_clean_token, 'utf8'), 'sha256');

  return query
  select
    wi.id as invitation_id,
    w.name as workspace_name,
    w.slug as workspace_slug,
    r.name as role_name,
    concat(
      left(split_part(wi.email::text, '@', 1), 2),
      '***@',
      split_part(wi.email::text, '@', 2)
    ) as masked_email,
    case
      when wi.status = 'pending' and wi.expires_at <= now() then 'expired'
      when w.status <> 'active' then 'workspace_inactive'
      else wi.status
    end as status,
    wi.expires_at,
    (wi.status = 'pending' and wi.expires_at > now() and w.status = 'active') as is_valid
  from boxik.workspace_invitations wi
  join boxik.workspaces w on w.id = wi.workspace_id
  join boxik.roles r on r.id = wi.role_id
  where wi.token_hash = v_hash;
end;
$$;

CREATE FUNCTION boxik.get_my_assigned_jobs(p_workspace_id uuid, p_include_completed boolean DEFAULT false) RETURNS TABLE(assignment_id uuid, appointment_id uuid, assignment_role text, status text, scheduled_start timestamp with time zone, scheduled_end timestamp with time zone, box_name text, vehicle_plate text, vehicle_brand text, vehicle_model text, vehicle_color text, vehicle_type text, vehicle_notes text, customer_first_name text, services jsonb, notes text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
begin
  if not (
    boxik_private.has_permission(p_workspace_id, 'jobs.read_assigned')
    or boxik_private.has_permission(p_workspace_id, 'agenda.read')
  ) then
    raise exception 'permission_denied: jobs.read_assigned' using errcode = '42501';
  end if;

  return query
  select
    aa.id as assignment_id,
    a.id as appointment_id,
    aa.assignment_role,
    a.status,
    a.scheduled_start,
    a.scheduled_end,
    b.name as box_name,
    coalesce(v.plate_normalized, 'SIN PATENTE') as vehicle_plate,
    v.brand as vehicle_brand,
    v.model as vehicle_model,
    v.color as vehicle_color,
    v.vehicle_type,
    v.notes as vehicle_notes,
    split_part(trim(c.full_name), ' ', 1) as customer_first_name,
    coalesce(
      (
        select jsonb_agg(jsonb_build_object(
          'id', aps.id,
          'name', aps.service_name_snapshot,
          'estimated_minutes', aps.estimated_minutes_snapshot
        ) order by aps.created_at asc)
        from boxik.appointment_services aps
        where aps.appointment_id = a.id
          and aps.workspace_id = a.workspace_id
      ),
      '[]'::jsonb
    ) as services,
    a.notes
  from boxik.appointment_assignments aa
  join boxik.employees e on e.id = aa.employee_id and e.workspace_id = aa.workspace_id
  join boxik.workspace_members wm on wm.id = e.member_id and wm.workspace_id = e.workspace_id
  join boxik.appointments a on a.id = aa.appointment_id and a.workspace_id = aa.workspace_id
  join boxik.vehicles v on v.id = a.vehicle_id and v.workspace_id = a.workspace_id
  join boxik.customers c on c.id = a.customer_id and c.workspace_id = a.workspace_id
  left join boxik.boxes b on b.id = a.box_id and b.workspace_id = a.workspace_id
  where aa.workspace_id = p_workspace_id
    and wm.user_id = v_uid
    and wm.status = 'active'
    and e.is_active = true
    and aa.unassigned_at is null
    and (
      p_include_completed
      or a.status in ('reserved', 'received', 'in_progress', 'ready')
    )
  order by a.scheduled_start asc;
end;
$$;

CREATE FUNCTION boxik.get_my_permissions(p_workspace_id uuid) RETURNS TABLE(permission_code text, scope text, module_code text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select
    p.code as permission_code,
    p.scope,
    p.module_code
  from boxik.workspace_members wm
  join boxik.workspaces w on w.id = wm.workspace_id
  join boxik.organizations o on o.id = w.organization_id
  join boxik.role_permissions rp on rp.role_id = wm.role_id
  join boxik.permissions p on p.code = rp.permission_code
  where wm.workspace_id = p_workspace_id
    and wm.user_id = (select auth.uid())
    and wm.status = 'active'
    and w.status = 'active'
    and o.status = 'active'
    and boxik_private.feature_enabled(w.id, p.module_code)
  order by p.code asc;
$$;

CREATE FUNCTION boxik.get_my_platform_status() RETURNS TABLE(is_platform_admin boolean, current_aal text, requires_mfa boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select
    boxik_private.is_platform_admin_record() as is_platform_admin,
    coalesce((select auth.jwt() ->> 'aal'), 'aal1') as current_aal,
    boxik_private.is_platform_admin_record()
      and coalesce((select auth.jwt() ->> 'aal'), 'aal1') <> 'aal2' as requires_mfa;
$$;

CREATE FUNCTION boxik.get_my_workspaces() RETURNS TABLE(workspace_id uuid, organization_id uuid, organization_name text, name text, slug text, status text, timezone text, currency_code text, brand_color text, suspended_reason text, role_id uuid, role_key text, role_name text, is_owner boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select
    w.id as workspace_id,
    o.id as organization_id,
    o.display_name as organization_name,
    w.name,
    w.slug,
    case
      when o.status = 'suspended' then 'suspended'
      when o.status = 'archived' then 'archived'
      else w.status
    end as status,
    w.timezone,
    w.currency_code,
    w.brand_color,
    w.suspended_reason,
    r.id as role_id,
    r.key as role_key,
    r.name as role_name,
    (r.is_system and r.key = 'owner') as is_owner
  from boxik.workspace_members wm
  join boxik.workspaces w on w.id = wm.workspace_id
  join boxik.organizations o on o.id = w.organization_id
  join boxik.roles r on r.id = wm.role_id
  where wm.user_id = (select auth.uid())
    and wm.status = 'active'
    and w.status in ('active', 'suspended')
    and o.status in ('active', 'suspended')
  order by w.name asc;
$$;

CREATE FUNCTION boxik.get_workspace_status(p_workspace_id uuid) RETURNS TABLE(id uuid, name text, slug text, status text, suspended_at timestamp with time zone, suspended_reason text, is_owner boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select
    w.id,
    w.name,
    w.slug,
    w.status,
    w.suspended_at,
    w.suspended_reason,
    (r.is_system and r.key = 'owner') as is_owner
  from boxik.workspace_members wm
  join boxik.workspaces w on w.id = wm.workspace_id
  join boxik.roles r on r.id = wm.role_id
  where wm.workspace_id = p_workspace_id
    and wm.user_id = (select auth.uid())
    and wm.status = 'active';
$$;

CREATE TABLE boxik.platform_admins (
    user_id uuid NOT NULL,
    granted_by uuid,
    granted_at timestamp with time zone DEFAULT now() NOT NULL,
    revoked_at timestamp with time zone,
    note text
);

ALTER TABLE ONLY boxik.platform_admins FORCE ROW LEVEL SECURITY;

CREATE FUNCTION boxik.grant_platform_admin(p_user_id uuid, p_note text DEFAULT NULL::text) RETURNS boxik.platform_admins
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid;
  v_row boxik.platform_admins;
begin
  v_uid := (select auth.uid());
  perform boxik_private.assert_platform_admin();

  insert into boxik.platform_admins (user_id, granted_by, granted_at, revoked_at, note)
  values (p_user_id, v_uid, now(), null, nullif(trim(coalesce(p_note, '')), ''))
  on conflict (user_id) do update
    set granted_by = excluded.granted_by,
        granted_at = now(),
        revoked_at = null,
        note = coalesce(excluded.note, boxik.platform_admins.note)
  returning * into v_row;

  perform boxik_private.write_audit_log(
    null,
    v_uid,
    true,
    'platform.admin_granted',
    'platform_admins',
    p_user_id::text,
    null,
    jsonb_build_object('user_id', p_user_id)
  );

  return v_row;
end;
$$;

CREATE FUNCTION boxik.leave_workspace(p_workspace_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid;
  v_member boxik.workspace_members;
  v_role_key text;
  v_role_is_system boolean;
  v_active_owners integer;
begin
  v_uid := (select auth.uid());
  perform boxik_private.assert_permission(p_workspace_id, 'workspace.read');

  select * into v_member
  from boxik.workspace_members wm
  where wm.workspace_id = p_workspace_id
    and wm.user_id = v_uid
    and wm.status = 'active'
  for update;

  if not found then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;

  select r.key, r.is_system
    into v_role_key, v_role_is_system
  from boxik.roles r
  where r.id = v_member.role_id;

  if v_role_is_system and v_role_key = 'owner' then
    v_active_owners := boxik_private.lock_active_owners(p_workspace_id);
    if v_active_owners <= 1 then
      raise exception 'last_owner_protected' using errcode = 'P0001';
    end if;
  end if;

  update boxik.workspace_members
     set status = 'revoked',
         revoked_at = now(),
         revoked_by = v_uid
   where id = v_member.id;

  perform boxik_private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'member.left',
    'workspace_members',
    v_member.id::text,
    jsonb_build_object('role_key', v_role_key),
    jsonb_build_object('status', 'revoked')
  );
end;
$$;

CREATE TABLE boxik.employees (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    member_id uuid,
    full_name text NOT NULL,
    phone_e164 text,
    "position" text,
    is_active boolean DEFAULT true NOT NULL,
    hired_at date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT employees_full_name_check CHECK (((length(TRIM(BOTH FROM full_name)) >= 2) AND (length(TRIM(BOTH FROM full_name)) <= 120))),
    CONSTRAINT employees_phone_e164_check CHECK (((phone_e164 IS NULL) OR (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'::text)))
);

ALTER TABLE ONLY boxik.employees FORCE ROW LEVEL SECURITY;

CREATE FUNCTION boxik.link_employee_to_member(p_employee_id uuid, p_member_id uuid DEFAULT NULL::uuid) RETURNS boxik.employees
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_row boxik.employees;
  v_member_ws uuid;
begin
  select * into v_row from boxik.employees where id = p_employee_id for update;
  if not found then
    raise exception 'employee_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_row.workspace_id, 'employees.manage');

  if p_member_id is not null then
    select workspace_id into v_member_ws
    from boxik.workspace_members
    where id = p_member_id and status = 'active';
    if not found or v_member_ws <> v_row.workspace_id then
      raise exception 'member_invalid_for_workspace' using errcode = 'P0001';
    end if;
  end if;

  update boxik.employees
     set member_id = p_member_id
   where id = p_employee_id
   returning * into v_row;

  perform boxik_private.write_audit_log(
    v_row.workspace_id,
    v_uid,
    false,
    'employee.member_linked',
    'employees',
    v_row.id::text,
    null,
    jsonb_build_object('member_id', p_member_id)
  );

  return v_row;
end;
$$;

CREATE FUNCTION boxik.list_workspace_members(p_workspace_id uuid) RETURNS TABLE(member_id uuid, workspace_id uuid, user_id uuid, email text, full_name text, phone_e164 text, role_id uuid, role_key text, role_name text, is_system_role boolean, status text, joined_at timestamp with time zone, revoked_at timestamp with time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  perform boxik_private.assert_permission(p_workspace_id, 'members.read');

  return query
  select
    wm.id as member_id,
    wm.workspace_id,
    wm.user_id,
    coalesce(up.email::text, '') as email,
    coalesce(up.full_name, '') as full_name,
    up.phone_e164,
    r.id as role_id,
    r.key as role_key,
    r.name as role_name,
    r.is_system as is_system_role,
    wm.status,
    wm.joined_at,
    wm.revoked_at
  from boxik.workspace_members wm
  join boxik.roles r on r.id = wm.role_id
  left join boxik.user_profiles up on up.id = wm.user_id
  where wm.workspace_id = p_workspace_id
  order by
    case wm.status when 'active' then 0 when 'suspended' then 1 else 2 end,
    (r.is_system and r.key = 'owner') desc,
    wm.joined_at asc;
end;
$$;

CREATE FUNCTION boxik.log_followup_activity(p_followup_id uuid, p_activity_type text, p_body text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_cf boxik.customer_followups;
  v_act_id uuid;
begin
  select * into v_cf from boxik.customer_followups where id = p_followup_id;
  if not found then
    raise exception 'followup_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_cf.workspace_id, 'crm.manage');
  if p_activity_type = 'whatsapp_link_generated' then
    perform boxik_private.assert_permission(v_cf.workspace_id, 'whatsapp.use');
  end if;

  insert into boxik.followup_activities (
    workspace_id,
    followup_id,
    activity_type,
    body,
    actor_user_id
  ) values (
    v_cf.workspace_id,
    v_cf.id,
    p_activity_type,
    trim(p_body),
    v_uid
  )
  returning id into v_act_id;

  return v_act_id;
end;
$$;

CREATE FUNCTION boxik.open_cash_session(p_workspace_id uuid, p_cash_register_id uuid, p_opening_float_minor bigint, p_notes text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_session_id uuid;
begin
  perform boxik_private.assert_permission(p_workspace_id, 'cash.operate');

  if p_opening_float_minor is null or p_opening_float_minor < 0 then
    raise exception 'invalid_opening_float' using errcode = '22023';
  end if;

  if not exists (
    select 1 from boxik.cash_registers cr
    where cr.id = p_cash_register_id
      and cr.workspace_id = p_workspace_id
      and cr.is_active = true
  ) then
    raise exception 'cash_register_not_found' using errcode = 'P0002';
  end if;

  insert into boxik.cash_sessions (
    workspace_id,
    cash_register_id,
    status,
    opening_float_minor,
    notes,
    opened_by
  ) values (
    p_workspace_id,
    p_cash_register_id,
    'open',
    p_opening_float_minor,
    nullif(trim(coalesce(p_notes, '')), ''),
    v_uid
  )
  returning id into v_session_id;

  perform boxik_private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'cash_session.opened',
    'cash_sessions',
    v_session_id::text,
    null,
    jsonb_build_object('opening_float_minor', p_opening_float_minor, 'cash_register_id', p_cash_register_id)
  );

  return v_session_id;
end;
$$;

CREATE FUNCTION boxik.open_followup(p_workspace_id uuid, p_customer_id uuid, p_reason text DEFAULT NULL::text, p_next_action_at timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_followup_id uuid;
begin
  perform boxik_private.assert_permission(p_workspace_id, 'crm.manage');

  if not exists (
    select 1 from boxik.customers c
    where c.id = p_customer_id
      and c.workspace_id = p_workspace_id
      and c.archived_at is null
      and c.anonymized_at is null
  ) then
    raise exception 'customer_not_found_or_archived' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from boxik.customer_followups cf
    where cf.workspace_id = p_workspace_id
      and cf.customer_id = p_customer_id
      and cf.status in ('pending', 'contacted', 'responded')
  ) then
    raise exception 'open_followup_already_exists' using errcode = '23505';
  end if;

  insert into boxik.customer_followups (
    workspace_id,
    customer_id,
    status,
    reason,
    next_action_at,
    opened_by
  ) values (
    p_workspace_id,
    p_customer_id,
    'pending',
    nullif(trim(coalesce(p_reason, '')), ''),
    p_next_action_at,
    v_uid
  )
  returning id into v_followup_id;

  insert into boxik.followup_activities (
    workspace_id,
    followup_id,
    activity_type,
    body,
    actor_user_id
  ) values (
    p_workspace_id,
    v_followup_id,
    'status_change',
    coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Seguimiento abierto'),
    v_uid
  );

  perform boxik_private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'crm.followup_opened',
    'customer_followups',
    v_followup_id::text,
    null,
    jsonb_build_object('customer_id', p_customer_id)
  );

  return v_followup_id;
end;
$$;

CREATE FUNCTION boxik.platform_assign_plan(p_organization_id uuid, p_plan_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_previous uuid;
begin
  perform boxik_private.assert_platform_admin();

  perform 1 from boxik.organizations o where o.id = p_organization_id for update;
  if not found then
    raise exception 'organization_not_found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from boxik.plans p where p.id = p_plan_id and p.is_active) then
    raise exception 'plan_not_found_or_inactive' using errcode = 'P0002';
  end if;

  select os.plan_id into v_previous
  from boxik.organization_subscriptions os
  where os.organization_id = p_organization_id
    and os.status in ('active', 'trialing');

  update boxik.organization_subscriptions
     set status = 'cancelled', ends_at = now()
   where organization_id = p_organization_id
     and status in ('active', 'trialing');

  insert into boxik.organization_subscriptions (organization_id, plan_id, status)
  values (p_organization_id, p_plan_id, 'active');

  perform boxik_private.write_audit_log(
    null, v_uid, true, 'platform.plan_assigned', 'organizations', p_organization_id::text,
    jsonb_build_object('plan_id', v_previous),
    jsonb_build_object('plan_id', p_plan_id)
  );
end;
$$;

CREATE FUNCTION boxik.platform_audit_retention_preview() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_cfg jsonb;
  v_cutoff timestamptz;
begin
  perform boxik_private.assert_platform_admin();
  select ps.value into v_cfg from boxik.platform_settings ps where ps.key = 'audit_retention';
  v_cutoff := now() - make_interval(days => (v_cfg ->> 'retention_days')::integer);

  return jsonb_build_object(
    'purge_enabled', coalesce((v_cfg ->> 'purge_enabled')::boolean, false),
    'retention_days', (v_cfg ->> 'retention_days')::integer,
    'cutoff', v_cutoff,
    'eligible_count', (select count(*) from boxik_private.audit_purge_candidates(v_cutoff)),
    'eligible_by_workspace', (
      select coalesce(jsonb_object_agg(x.workspace_id, x.n), '{}'::jsonb)
      from (select c.workspace_id, count(*) as n from boxik_private.audit_purge_candidates(v_cutoff) c group by 1) x
    ),
    'excluded_expired', (
      select jsonb_build_object(
        'financial', count(*) filter (where ap.category = 'financial'),
        'protected', count(*) filter (where ap.category = 'protected'),
        'unclassified', count(*) filter (where ap.category is null),
        'on_hold', count(*) filter (where ap.category = 'operational' and exists (
          select 1 from boxik_private.audit_legal_holds h
          where h.released_at is null and (h.workspace_id is null or h.workspace_id = al.workspace_id)
        ))
      )
      from boxik.audit_logs al
      left join boxik_private.audit_action_policies ap on ap.action = al.action
      where al.created_at < v_cutoff
    ),
    'active_holds', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', h.id, 'workspace_id', h.workspace_id, 'reason', h.reason, 'created_at', h.created_at
      ) order by h.created_at desc), '[]'::jsonb)
      from boxik_private.audit_legal_holds h where h.released_at is null
    ),
    'recent_runs', (
      select coalesce(jsonb_agg(to_jsonb(r) order by r.id desc), '[]'::jsonb)
      from (
        select id, started_at, finished_at, source, status, detail, deleted_count, remaining_count
        from boxik_private.audit_retention_runs order by id desc limit 10
      ) r
    )
  );
end;
$$;

CREATE FUNCTION boxik.platform_invite_owner(p_workspace_id uuid, p_email text, p_expires_in_days integer DEFAULT 7) RETURNS TABLE(invitation_id uuid, workspace_id uuid, workspace_name text, role_id uuid, role_name text, email text, token text, expires_at timestamp with time zone)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid;
  v_owner_role_id uuid := '10000000-0000-4000-8000-000000000001'::uuid;
  v_rec record;
begin
  v_uid := (select auth.uid());
  perform boxik_private.assert_platform_admin();

  select * into v_rec
  from boxik_private.insert_invitation_internal(
    p_workspace_id,
    p_email,
    v_owner_role_id,
    p_expires_in_days,
    v_uid
  );

  perform boxik_private.write_audit_log(
    null,
    v_uid,
    true,
    'platform.owner_invited',
    'workspace_invitations',
    v_rec.invitation_id::text,
    null,
    jsonb_build_object(
      'workspace_id', v_rec.workspace_id,
      'email', v_rec.email,
      'expires_at', v_rec.expires_at
    )
  );

  return query
  select
    v_rec.invitation_id,
    v_rec.workspace_id,
    v_rec.workspace_name,
    v_rec.role_id,
    v_rec.role_name,
    v_rec.email,
    v_rec.token,
    v_rec.expires_at;
end;
$$;

CREATE FUNCTION boxik.platform_list_workspaces() RETURNS TABLE(workspace_id uuid, organization_id uuid, organization_name text, organization_status text, name text, slug text, status text, timezone text, currency_code text, active_members_count bigint, pending_invitations_count bigint, created_at timestamp with time zone, suspended_at timestamp with time zone, suspended_reason text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  perform boxik_private.assert_platform_admin();

  return query
  select
    w.id as workspace_id,
    o.id as organization_id,
    o.display_name as organization_name,
    o.status as organization_status,
    w.name,
    w.slug,
    w.status,
    w.timezone,
    w.currency_code,
    (
      select count(*)
      from boxik.workspace_members wm
      where wm.workspace_id = w.id and wm.status = 'active'
    ) as active_members_count,
    (
      select count(*)
      from boxik.workspace_invitations wi
      where wi.workspace_id = w.id
        and wi.status = 'pending'
        and wi.expires_at > now()
    ) as pending_invitations_count,
    w.created_at,
    w.suspended_at,
    w.suspended_reason
  from boxik.workspaces w
  join boxik.organizations o on o.id = w.organization_id
  order by w.created_at desc;
end;
$$;

CREATE FUNCTION boxik.platform_metrics() RETURNS TABLE(total_organizations bigint, total_workspaces bigint, active_workspaces bigint, suspended_workspaces bigint, total_active_members bigint, pending_invitations bigint, audit_retention_days integer)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  perform boxik_private.assert_platform_admin();

  return query
  select
    (select count(*) from boxik.organizations),
    (select count(*) from boxik.workspaces),
    (select count(*) from boxik.workspaces where status = 'active'),
    (select count(*) from boxik.workspaces where status = 'suspended'),
    (select count(*) from boxik.workspace_members where status = 'active'),
    (select count(*) from boxik.workspace_invitations where status = 'pending' and expires_at > now()),
    coalesce(
      (
        select (ps.value ->> 'retention_days')::integer
        from boxik.platform_settings ps
        where ps.key = 'audit_retention'
      ),
      365
    );
end;
$$;

CREATE FUNCTION boxik.platform_operational_summary() RETURNS TABLE(total_appointments_30d bigint, delivered_appointments_30d bigint, active_workspaces_with_activity_30d bigint)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  perform boxik_private.assert_platform_admin();

  return query
  select
    (select count(*) from boxik.appointments a where a.created_at >= now() - interval '30 days'),
    (select count(*) from boxik.appointments a where a.status = 'delivered' and a.delivered_at >= now() - interval '30 days'),
    (select count(distinct a.workspace_id) from boxik.appointments a where a.created_at >= now() - interval '30 days');
end;
$$;

CREATE FUNCTION boxik.platform_release_audit_hold(p_hold_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
begin
  perform boxik_private.assert_platform_admin();
  update boxik_private.audit_legal_holds set released_at = now(), released_by = v_uid
   where id = p_hold_id and released_at is null;
  if not found then
    raise exception 'audit_hold_not_found' using errcode = 'P0002';
  end if;
  perform boxik_private.write_audit_log(
    null, v_uid, true, 'platform.audit_hold_released', 'audit_legal_holds', p_hold_id::text, null, null
  );
end;
$$;

CREATE FUNCTION boxik.platform_run_audit_retention(p_batch_size integer DEFAULT 1000) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_result jsonb;
begin
  perform boxik_private.assert_platform_admin();
  v_result := boxik_private.run_audit_retention('manual', p_batch_size);
  perform boxik_private.write_audit_log(
    null, (select auth.uid()), true, 'platform.audit_retention_run', 'audit_logs', v_result ->> 'run_id', null, v_result
  );
  return v_result;
end;
$$;

CREATE FUNCTION boxik.platform_save_plan(p_code text, p_name text, p_features jsonb, p_is_active boolean DEFAULT true) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $_$
declare
  v_uid uuid := (select auth.uid());
  v_plan_id uuid;
  v_unknown text;
begin
  perform boxik_private.assert_platform_admin();

  if coalesce(p_code, '') !~ '^[a-z0-9_-]{2,32}$' or length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'invalid_plan' using errcode = '22023';
  end if;
  if jsonb_typeof(p_features) is distinct from 'array' then
    raise exception 'invalid_plan' using errcode = '22023';
  end if;

  select f.code into v_unknown
  from jsonb_to_recordset(p_features) as f(code text, enabled boolean, limit_value integer)
  where f.limit_value < 1
     or not exists (select 1 from boxik.features ft where ft.code = f.code)
  limit 1;
  if found then
    raise exception 'invalid_plan_feature: %', v_unknown using errcode = '22023';
  end if;

  insert into boxik.plans (code, name, is_active)
  values (p_code, trim(p_name), coalesce(p_is_active, true))
  on conflict (code) do update
    set name = excluded.name, is_active = excluded.is_active
  returning id into v_plan_id;

  insert into boxik.plan_features (plan_id, feature_code, enabled, limit_value)
  select
    v_plan_id,
    f.code,
    f.code = 'core' or coalesce(f.enabled, false),
    case when ft.kind = 'limit' then f.limit_value end
  from jsonb_to_recordset(p_features) as f(code text, enabled boolean, limit_value integer)
  join boxik.features ft on ft.code = f.code
  on conflict (plan_id, feature_code) do update
    set enabled = excluded.enabled, limit_value = excluded.limit_value;

  perform boxik_private.write_audit_log(
    null, v_uid, true, 'platform.plan_saved', 'plans', v_plan_id::text, null,
    jsonb_build_object('code', p_code, 'name', trim(p_name), 'features', p_features)
  );
  return v_plan_id;
end;
$_$;

CREATE FUNCTION boxik.platform_set_audit_hold(p_workspace_id uuid, p_reason text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  perform boxik_private.assert_platform_admin();
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'hold_reason_required' using errcode = '22023';
  end if;
  insert into boxik_private.audit_legal_holds (workspace_id, reason, created_by)
  values (p_workspace_id, trim(p_reason), v_uid) returning id into v_id;
  perform boxik_private.write_audit_log(
    null, v_uid, true, 'platform.audit_hold_set', 'audit_legal_holds', v_id::text, null,
    jsonb_build_object('workspace_id', p_workspace_id, 'reason', trim(p_reason))
  );
  return v_id;
end;
$$;

CREATE FUNCTION boxik.platform_set_audit_purge_enabled(p_enabled boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_old jsonb;
  v_new jsonb;
begin
  perform boxik_private.assert_platform_admin();
  select ps.value into v_old from boxik.platform_settings ps where ps.key = 'audit_retention' for update;
  v_new := v_old || jsonb_build_object('purge_enabled', coalesce(p_enabled, false));
  update boxik.platform_settings set value = v_new, updated_by = v_uid, updated_at = now()
   where key = 'audit_retention';
  perform boxik_private.write_audit_log(
    null, v_uid, true, 'platform.audit_purge_toggled', 'platform_settings', 'audit_retention', v_old, v_new
  );
  return v_new;
end;
$$;

CREATE FUNCTION boxik.platform_update_audit_retention(p_retention_days integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid;
  v_days integer;
  v_new jsonb;
begin
  v_uid := (select auth.uid());
  perform boxik_private.assert_platform_admin();

  if p_retention_days is null or p_retention_days < 180 or p_retention_days > 3650 then
    raise exception 'retention_days_out_of_range' using errcode = '22023';
  end if;

  v_days := p_retention_days;
  v_new := coalesce(
    (select ps.value from boxik.platform_settings ps where ps.key = 'audit_retention' for update),
    '{"purge_enabled": false}'::jsonb
  ) || jsonb_build_object('retention_days', v_days, 'pii_redaction', true, 'configurable', true);

  insert into boxik.platform_settings (key, value, updated_by)
  values ('audit_retention', v_new, v_uid)
  on conflict (key) do update
    set value = excluded.value,
        updated_by = excluded.updated_by,
        updated_at = now();

  perform boxik_private.write_audit_log(
    null,
    v_uid,
    true,
    'platform.audit_retention_updated',
    'platform_settings',
    'audit_retention',
    null,
    v_new
  );

  return v_new;
end;
$$;

CREATE FUNCTION boxik.productivity_by_employee(p_workspace_id uuid, p_from timestamp with time zone, p_to timestamp with time zone) RETURNS TABLE(employee_id uuid, employee_name text, employee_position text, vehicles_count bigint, services_count bigint, estimated_minutes_total bigint, weighted_complexity_points numeric)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if not (
    boxik_private.has_permission(p_workspace_id, 'productivity.read')
    or boxik_private.has_permission(p_workspace_id, 'dashboard.read')
  ) then
    raise exception 'permission_denied: productivity.read' using errcode = '42501';
  end if;

  return query
  with completed_appts as (
    select
      a.id as appointment_id,
      coalesce(sum(aps.complexity_points_snapshot), 0) as appt_points,
      coalesce(sum(aps.estimated_minutes_snapshot), 0) as appt_minutes,
      count(aps.id) as appt_services_count
    from boxik.appointments a
    join boxik.appointment_services aps
      on aps.appointment_id = a.id and aps.workspace_id = a.workspace_id
    where a.workspace_id = p_workspace_id
      and a.status in ('ready', 'delivered')
      and coalesce(a.delivered_at, a.ready_at, a.scheduled_end) >= p_from
      and coalesce(a.delivered_at, a.ready_at, a.scheduled_end) < p_to
    group by a.id
  ),
  workers_per_appt as (
    select
      aa.appointment_id,
      aa.employee_id,
      count(*) over (partition by aa.appointment_id) as worker_count
    from boxik.appointment_assignments aa
    join completed_appts ca on ca.appointment_id = aa.appointment_id
    where aa.workspace_id = p_workspace_id
      and aa.assignment_role = 'worker'
      and aa.unassigned_at is null
    group by aa.appointment_id, aa.employee_id
  )
  select
    e.id as employee_id,
    e.full_name as employee_name,
    e.position as employee_position,
    count(distinct wpa.appointment_id)::bigint as vehicles_count,
    coalesce(sum(ca.appt_services_count), 0)::bigint as services_count,
    coalesce(round(sum(ca.appt_minutes::numeric / greatest(wpa.worker_count, 1))), 0)::bigint as estimated_minutes_total,
    coalesce(round(sum(ca.appt_points / greatest(wpa.worker_count, 1)), 2), 0)::numeric as weighted_complexity_points
  from boxik.employees e
  left join workers_per_appt wpa on wpa.employee_id = e.id
  left join completed_appts ca on ca.appointment_id = wpa.appointment_id
  where e.workspace_id = p_workspace_id
    and e.is_active = true
  group by e.id, e.full_name, e.position
  order by weighted_complexity_points desc, vehicles_count desc, e.full_name asc;
end;
$$;

CREATE FUNCTION boxik.reactivate_member(p_member_id uuid) RETURNS boxik.workspace_members
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid;
  v_target boxik.workspace_members;
  v_prev_status text;
begin
  v_uid := (select auth.uid());

  select * into v_target
  from boxik.workspace_members
  where id = p_member_id
  for update;

  if not found then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_target.workspace_id, 'members.manage');

  if not boxik_private.actor_dominates_member(v_target.workspace_id, v_target.id) then
    raise exception 'cannot_modify_superior_member' using errcode = '42501';
  end if;

  v_prev_status := v_target.status;
  if v_prev_status = 'active' then
    return v_target;
  end if;

  update boxik.workspace_members
     set status = 'active',
         revoked_at = null,
         revoked_by = null
   where id = p_member_id
   returning * into v_target;

  perform boxik_private.write_audit_log(
    v_target.workspace_id,
    v_uid,
    false,
    'member.reactivated',
    'workspace_members',
    v_target.id::text,
    jsonb_build_object('status', v_prev_status),
    jsonb_build_object('status', 'active')
  );

  return v_target;
end;
$$;

CREATE TABLE boxik.workspaces (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    timezone text DEFAULT 'America/Argentina/Buenos_Aires'::text NOT NULL,
    country_code text DEFAULT 'AR'::text NOT NULL,
    currency_code text DEFAULT 'ARS'::text NOT NULL,
    brand_color text DEFAULT '#FF5A1F'::text NOT NULL,
    logo_path text,
    contact_phone_e164 text,
    contact_email extensions.citext,
    address text,
    suspended_at timestamp with time zone,
    suspended_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT workspaces_brand_color_check CHECK ((brand_color ~ '^#[0-9A-Fa-f]{6}$'::text)),
    CONSTRAINT workspaces_contact_phone_e164_check CHECK (((contact_phone_e164 IS NULL) OR (contact_phone_e164 ~ '^\+[1-9][0-9]{6,14}$'::text))),
    CONSTRAINT workspaces_country_code_check CHECK ((country_code ~ '^[A-Z]{2}$'::text)),
    CONSTRAINT workspaces_currency_code_check CHECK ((currency_code ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT workspaces_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 2) AND (length(TRIM(BOTH FROM name)) <= 120))),
    CONSTRAINT workspaces_slug_check CHECK ((slug ~ '^[a-z0-9-]{3,48}$'::text)),
    CONSTRAINT workspaces_status_check CHECK ((status = ANY (ARRAY['active'::text, 'suspended'::text, 'archived'::text])))
);

ALTER TABLE ONLY boxik.workspaces FORCE ROW LEVEL SECURITY;

CREATE FUNCTION boxik.reactivate_workspace(p_workspace_id uuid) RETURNS boxik.workspaces
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid;
  v_ws boxik.workspaces;
  v_prev_status text;
begin
  v_uid := (select auth.uid());
  perform boxik_private.assert_platform_admin();

  select * into v_ws
  from boxik.workspaces
  where id = p_workspace_id
  for update;

  if not found then
    raise exception 'workspace_not_found' using errcode = 'P0002';
  end if;

  v_prev_status := v_ws.status;

  update boxik.workspaces
     set status = 'active',
         suspended_at = null,
         suspended_reason = null
   where id = p_workspace_id
   returning * into v_ws;

  perform boxik_private.write_audit_log(
    null,
    v_uid,
    true,
    'platform.workspace_reactivated',
    'workspaces',
    v_ws.id::text,
    jsonb_build_object('status', v_prev_status),
    jsonb_build_object('status', 'active')
  );

  return v_ws;
end;
$$;

CREATE FUNCTION boxik.register_cash_movement(p_workspace_id uuid, p_cash_session_id uuid, p_movement_type text, p_amount_minor bigint, p_reason text, p_idempotency_key text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_clean_key text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_existing_id uuid;
  v_session_status text;
  v_mov_id uuid;
begin
  perform boxik_private.assert_permission(p_workspace_id, 'cash.operate');

  if v_clean_key is null then
    raise exception 'idempotency_key_required' using errcode = '22023';
  end if;

  select id into v_existing_id
  from boxik.cash_movements
  where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
  if found then
    return v_existing_id;
  end if;

  select cs.status into v_session_status
  from boxik.cash_sessions cs
  where cs.id = p_cash_session_id and cs.workspace_id = p_workspace_id
  for share;

  if not found then
    raise exception 'cash_session_not_found' using errcode = 'P0002';
  end if;
  if v_session_status <> 'open' then
    raise exception 'cash_session_not_open' using errcode = 'P0001';
  end if;

  insert into boxik.cash_movements (
    workspace_id,
    cash_session_id,
    movement_type,
    amount_minor,
    reason,
    status,
    idempotency_key,
    recorded_by
  ) values (
    p_workspace_id,
    p_cash_session_id,
    p_movement_type,
    p_amount_minor,
    trim(p_reason),
    'confirmed',
    v_clean_key,
    v_uid
  )
  on conflict (workspace_id, idempotency_key) do nothing
  returning id into v_mov_id;

  if v_mov_id is null then
    select id into v_mov_id
    from boxik.cash_movements
    where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
    return v_mov_id;
  end if;

  perform boxik_private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'cash_movement.recorded',
    'cash_movements',
    v_mov_id::text,
    null,
    jsonb_build_object('movement_type', p_movement_type, 'amount_minor', p_amount_minor, 'reason', trim(p_reason))
  );

  return v_mov_id;
end;
$$;

CREATE FUNCTION boxik.register_correction(p_source_type text, p_source_id uuid, p_amount_minor bigint, p_reason text, p_idempotency_key text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_key text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_pay boxik.payments;
  v_exp boxik.expenses;
  v_mov boxik.cash_movements;
  v_ws uuid;
  v_session uuid;
  v_original bigint;
  v_reversed bigint;
  v_id uuid;
begin
  if p_source_type = 'payment' then
    select * into v_pay from boxik.payments where id = p_source_id for update;
    v_ws := v_pay.workspace_id; v_session := v_pay.cash_session_id; v_original := v_pay.amount_minor;
  elsif p_source_type = 'expense' then
    select * into v_exp from boxik.expenses where id = p_source_id for update;
    v_ws := v_exp.workspace_id; v_session := v_exp.cash_session_id; v_original := v_exp.amount_minor;
  elsif p_source_type = 'cash_movement' then
    select * into v_mov from boxik.cash_movements where id = p_source_id for update;
    v_ws := v_mov.workspace_id; v_session := v_mov.cash_session_id; v_original := v_mov.amount_minor;
  else
    raise exception 'invalid_correction_source' using errcode = '22023';
  end if;
  if v_ws is null then
    raise exception 'correction_source_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_ws, case p_source_type
    when 'payment' then 'payments.void' when 'expense' then 'expenses.manage' else 'cash.operate' end);

  if v_key is null then
    raise exception 'idempotency_key_required' using errcode = '22023';
  end if;
  if v_reason is null or length(v_reason) < 3 then
    raise exception 'correction_reason_required' using errcode = '22023';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'invalid_correction_amount' using errcode = '22023';
  end if;

  v_id := case p_source_type
    when 'payment' then (select p.id from boxik.payments p where p.workspace_id = v_ws and p.idempotency_key = v_key)
    when 'expense' then (select e.id from boxik.expenses e where e.workspace_id = v_ws and e.idempotency_key = v_key)
    else (select m.id from boxik.cash_movements m where m.workspace_id = v_ws and m.idempotency_key = v_key)
  end;
  if v_id is not null then
    return v_id;
  end if;

  if coalesce(v_pay.status, v_exp.status, v_mov.status) <> 'confirmed' then
    raise exception 'already_voided' using errcode = 'P0001';
  end if;
  if v_pay.kind = 'refund'
     or v_exp.correction_of_expense_id is not null
     or v_mov.correction_of_movement_id is not null then
    raise exception 'invalid_correction_source' using errcode = '22023';
  end if;
  -- Con la caja abierta (o sin caja) corresponde anular
  if not exists (
    select 1 from boxik.cash_sessions cs
    where cs.id = v_session and cs.workspace_id = v_ws and cs.status = 'closed'
  ) then
    raise exception 'correction_requires_closed_session' using errcode = 'P0001';
  end if;

  if p_source_type = 'payment' then
    select coalesce(sum(r.amount_minor), 0) into v_reversed from boxik.payments r
    where r.workspace_id = v_ws and r.refund_of_payment_id = v_pay.id and r.status = 'confirmed';
  elsif p_source_type = 'expense' then
    select coalesce(sum(r.amount_minor), 0) into v_reversed from boxik.expenses r
    where r.workspace_id = v_ws and r.correction_of_expense_id = v_exp.id and r.status = 'confirmed';
  else
    select coalesce(sum(r.amount_minor), 0) into v_reversed from boxik.cash_movements r
    where r.workspace_id = v_ws and r.correction_of_movement_id = v_mov.id and r.status = 'confirmed';
  end if;
  if p_amount_minor > v_original - v_reversed then
    raise exception 'correction_exceeds_available' using errcode = 'P0001';
  end if;

  if p_source_type = 'payment' then
    if v_pay.appointment_id is not null then
      perform 1 from boxik.appointments a where a.id = v_pay.appointment_id for update;
      if p_amount_minor > boxik_private.appointment_net_paid(v_ws, v_pay.appointment_id) then
        raise exception 'correction_exceeds_available' using errcode = 'P0001';
      end if;
    end if;
    insert into boxik.payments (
      workspace_id, appointment_id, customer_id, cash_session_id, payment_method_id, income_category_id,
      kind, amount_minor, status, idempotency_key, notes, recorded_by, refund_of_payment_id, is_correction
    ) values (
      v_ws, v_pay.appointment_id, v_pay.customer_id, null, v_pay.payment_method_id, v_pay.income_category_id,
      'refund', p_amount_minor, 'confirmed', v_key, v_reason, v_uid, v_pay.id, true
    ) returning id into v_id;
  elsif p_source_type = 'expense' then
    insert into boxik.expenses (
      workspace_id, cash_session_id, payment_method_id, expense_category_id, amount_minor,
      description, status, idempotency_key, recorded_by, correction_of_expense_id
    ) values (
      v_ws, null, v_exp.payment_method_id, v_exp.expense_category_id, p_amount_minor,
      v_reason, 'confirmed', v_key, v_uid, v_exp.id
    ) returning id into v_id;
  else
    insert into boxik.cash_movements (
      workspace_id, cash_session_id, movement_type, amount_minor, reason, status,
      idempotency_key, recorded_by, correction_of_movement_id
    ) values (
      v_ws, null, v_mov.movement_type, p_amount_minor, v_reason, 'confirmed', v_key, v_uid, v_mov.id
    ) returning id into v_id;
  end if;

  perform boxik_private.write_audit_log(
    v_ws, v_uid, false, p_source_type || '.correction_recorded',
    case p_source_type when 'payment' then 'payments' when 'expense' then 'expenses' else 'cash_movements' end,
    v_id::text, null,
    jsonb_build_object(
      'correction_of', p_source_id, 'closed_session_id', v_session,
      'amount_minor', p_amount_minor, 'reason', v_reason
    )
  );
  return v_id;
end;
$$;

CREATE FUNCTION boxik.register_expense(p_workspace_id uuid, p_expense_category_id uuid, p_payment_method_id uuid, p_amount_minor bigint, p_description text, p_idempotency_key text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_clean_key text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_existing_id uuid;
  v_pm boxik.payment_methods;
  v_session_id uuid;
  v_expense_id uuid;
begin
  perform boxik_private.assert_permission(p_workspace_id, 'expenses.manage');

  if v_clean_key is null then
    raise exception 'idempotency_key_required' using errcode = '22023';
  end if;

  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'invalid_expense_amount' using errcode = '22023';
  end if;

  select id into v_existing_id
  from boxik.expenses
  where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
  if found then
    return v_existing_id;
  end if;

  if not exists (
    select 1 from boxik.expense_categories ec
    where ec.id = p_expense_category_id and ec.workspace_id = p_workspace_id and ec.is_active = true
  ) then
    raise exception 'expense_category_not_found' using errcode = 'P0002';
  end if;

  select * into v_pm
  from boxik.payment_methods
  where id = p_payment_method_id and workspace_id = p_workspace_id and is_active = true;
  if not found then
    raise exception 'payment_method_not_found' using errcode = 'P0002';
  end if;

  if v_pm.affects_cash_drawer then
    select cs.id into v_session_id
    from boxik.cash_sessions cs
    where cs.workspace_id = p_workspace_id and cs.status = 'open'
    order by cs.opened_at desc
    limit 1
    for share;

    if not found then
      raise exception 'no_open_cash_session' using errcode = 'P0001';
    end if;
  else
    select cs.id into v_session_id
    from boxik.cash_sessions cs
    where cs.workspace_id = p_workspace_id and cs.status = 'open'
    order by cs.opened_at desc
    limit 1;
  end if;

  insert into boxik.expenses (
    workspace_id,
    cash_session_id,
    payment_method_id,
    expense_category_id,
    amount_minor,
    description,
    status,
    idempotency_key,
    recorded_by
  ) values (
    p_workspace_id,
    v_session_id,
    p_payment_method_id,
    p_expense_category_id,
    p_amount_minor,
    trim(p_description),
    'confirmed',
    v_clean_key,
    v_uid
  )
  on conflict (workspace_id, idempotency_key) do nothing
  returning id into v_expense_id;

  if v_expense_id is null then
    select id into v_expense_id
    from boxik.expenses
    where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
    return v_expense_id;
  end if;

  perform boxik_private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'expense.recorded',
    'expenses',
    v_expense_id::text,
    null,
    jsonb_build_object('amount_minor', p_amount_minor, 'description', trim(p_description))
  );

  return v_expense_id;
end;
$$;

CREATE FUNCTION boxik.register_payment(p_workspace_id uuid, p_payment_method_id uuid, p_amount_minor bigint, p_idempotency_key text, p_appointment_id uuid DEFAULT NULL::uuid, p_customer_id uuid DEFAULT NULL::uuid, p_income_category_id uuid DEFAULT NULL::uuid, p_reference text DEFAULT NULL::text, p_notes text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_clean_key text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_existing_id uuid;
  v_pm boxik.payment_methods;
  v_session_id uuid;
  v_resolved_customer_id uuid := p_customer_id;
  v_appt_customer_id uuid;
  v_payment_id uuid;
  v_total bigint;
  v_net bigint;
begin
  perform boxik_private.assert_permission(p_workspace_id, 'payments.create');

  if v_clean_key is null then
    raise exception 'idempotency_key_required' using errcode = '22023';
  end if;

  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'invalid_payment_amount' using errcode = '22023';
  end if;

  select id into v_existing_id
  from boxik.payments
  where workspace_id = p_workspace_id
    and idempotency_key = v_clean_key;

  if found then
    return v_existing_id;
  end if;

  select * into v_pm
  from boxik.payment_methods
  where id = p_payment_method_id
    and workspace_id = p_workspace_id
    and is_active = true;

  if not found then
    raise exception 'payment_method_not_found' using errcode = 'P0002';
  end if;

  if p_appointment_id is not null then
    -- El bloqueo del turno serializa los cobros simultáneos
    select a.customer_id, a.total_minor into v_appt_customer_id, v_total
    from boxik.appointments a
    where a.id = p_appointment_id
      and a.workspace_id = p_workspace_id
    for update;
    if not found then
      raise exception 'appointment_not_found' using errcode = 'P0002';
    end if;
    -- Un reintento con la misma clave pudo confirmarse mientras esperábamos el bloqueo
    select id into v_existing_id
    from boxik.payments
    where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
    if found then
      return v_existing_id;
    end if;

    v_net := boxik_private.appointment_net_paid(p_workspace_id, p_appointment_id);
    if p_amount_minor > v_total - v_net then
      raise exception 'payment_exceeds_balance' using errcode = 'P0001';
    end if;
    v_resolved_customer_id := coalesce(v_resolved_customer_id, v_appt_customer_id);
  elsif v_resolved_customer_id is not null then
    if not exists (
      select 1 from boxik.customers c
      where c.id = v_resolved_customer_id and c.workspace_id = p_workspace_id
    ) then
      raise exception 'customer_not_found' using errcode = 'P0002';
    end if;
  end if;

  if p_income_category_id is not null then
    if not exists (
      select 1 from boxik.income_categories ic
      where ic.id = p_income_category_id and ic.workspace_id = p_workspace_id and ic.is_active = true
    ) then
      raise exception 'income_category_not_found' using errcode = 'P0002';
    end if;
  end if;

  if v_pm.affects_cash_drawer then
    select cs.id into v_session_id
    from boxik.cash_sessions cs
    where cs.workspace_id = p_workspace_id
      and cs.status = 'open'
    order by cs.opened_at desc
    limit 1
    for share;

    if not found then
      raise exception 'no_open_cash_session' using errcode = 'P0001';
    end if;
  else
    select cs.id into v_session_id
    from boxik.cash_sessions cs
    where cs.workspace_id = p_workspace_id
      and cs.status = 'open'
    order by cs.opened_at desc
    limit 1;
  end if;

  insert into boxik.payments (
    workspace_id,
    appointment_id,
    customer_id,
    cash_session_id,
    payment_method_id,
    income_category_id,
    kind,
    amount_minor,
    status,
    idempotency_key,
    reference,
    notes,
    recorded_by
  ) values (
    p_workspace_id,
    p_appointment_id,
    v_resolved_customer_id,
    v_session_id,
    p_payment_method_id,
    p_income_category_id,
    'payment',
    p_amount_minor,
    'confirmed',
    v_clean_key,
    nullif(trim(coalesce(p_reference, '')), ''),
    nullif(trim(coalesce(p_notes, '')), ''),
    v_uid
  )
  on conflict (workspace_id, idempotency_key) do nothing
  returning id into v_payment_id;

  if v_payment_id is null then
    select id into v_payment_id
    from boxik.payments
    where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
    return v_payment_id;
  end if;

  perform boxik_private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'payment.recorded',
    'payments',
    v_payment_id::text,
    null,
    jsonb_build_object(
      'amount_minor', p_amount_minor,
      'payment_method', v_pm.name,
      'appointment_id', p_appointment_id,
      'cash_session_id', v_session_id
    )
  );

  return v_payment_id;
end;
$$;

CREATE FUNCTION boxik.register_refund(p_workspace_id uuid, p_payment_method_id uuid, p_amount_minor bigint, p_idempotency_key text, p_appointment_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text, p_refund_of_payment_id uuid DEFAULT NULL::uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_clean_key text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_existing_id uuid;
  v_pm boxik.payment_methods;
  v_session_id uuid;
  v_original boxik.payments;
  v_appointment_id uuid := p_appointment_id;
  v_customer_id uuid;
  v_available bigint;
  v_refund_id uuid;
begin
  perform boxik_private.assert_permission(p_workspace_id, 'refunds.create');

  if v_clean_key is null then
    raise exception 'idempotency_key_required' using errcode = '22023';
  end if;

  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'invalid_refund_amount' using errcode = '22023';
  end if;

  select id into v_existing_id
  from boxik.payments
  where workspace_id = p_workspace_id
    and idempotency_key = v_clean_key;
  if found then
    return v_existing_id;
  end if;

  if p_refund_of_payment_id is not null then
    select * into v_original
    from boxik.payments p
    where p.id = p_refund_of_payment_id
      and p.workspace_id = p_workspace_id
    for update;

    if not found or v_original.kind <> 'payment' then
      raise exception 'payment_not_found' using errcode = 'P0002';
    end if;
    if v_original.status <> 'confirmed' then
      raise exception 'already_voided' using errcode = 'P0001';
    end if;
    if p_appointment_id is not null
       and p_appointment_id is distinct from v_original.appointment_id then
      raise exception 'refund_payment_mismatch' using errcode = '22023';
    end if;

    -- Un reintento con la misma clave pudo confirmarse mientras esperábamos el bloqueo
    select id into v_existing_id
    from boxik.payments
    where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
    if found then
      return v_existing_id;
    end if;

    if nullif(trim(coalesce(p_notes, '')), '') is null and exists (
      select 1 from boxik.cash_sessions cs
      where cs.id = v_original.cash_session_id
        and cs.workspace_id = p_workspace_id
        and cs.status = 'closed'
    ) then
      raise exception 'refund_reason_required' using errcode = '22023';
    end if;

    v_appointment_id := v_original.appointment_id;
    v_customer_id := v_original.customer_id;

    select v_original.amount_minor - coalesce(sum(r.amount_minor), 0)
      into v_available
    from boxik.payments r
    where r.workspace_id = p_workspace_id
      and r.refund_of_payment_id = v_original.id
      and r.status = 'confirmed';

    if p_amount_minor > v_available then
      raise exception 'refund_exceeds_original_payment' using errcode = 'P0001';
    end if;
  elsif v_appointment_id is null then
    raise exception 'refund_target_required' using errcode = '22023';
  end if;

  if v_appointment_id is not null then
    select a.customer_id into v_customer_id
    from boxik.appointments a
    where a.id = v_appointment_id
      and a.workspace_id = p_workspace_id
    for update;
    if not found then
      raise exception 'appointment_not_found' using errcode = 'P0002';
    end if;

    select id into v_existing_id
    from boxik.payments
    where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
    if found then
      return v_existing_id;
    end if;

    -- D-13: lo cobrado en una caja cerrada se devuelve contra su cobro original
    if p_refund_of_payment_id is null and exists (
      select 1
      from boxik.payments p
      join boxik.cash_sessions cs on cs.id = p.cash_session_id and cs.workspace_id = p.workspace_id
      where p.workspace_id = p_workspace_id
        and p.appointment_id = v_appointment_id
        and p.kind = 'payment' and p.status = 'confirmed' and cs.status = 'closed'
    ) then
      raise exception 'refund_target_required' using errcode = '22023';
    end if;

    v_available := boxik_private.appointment_net_paid(p_workspace_id, v_appointment_id);

    if p_amount_minor > v_available then
      raise exception 'refund_exceeds_net_paid' using errcode = 'P0001';
    end if;
  end if;

  select * into v_pm
  from boxik.payment_methods
  where id = p_payment_method_id
    and workspace_id = p_workspace_id
    and is_active = true;
  if not found then
    raise exception 'payment_method_not_found' using errcode = 'P0002';
  end if;

  if v_pm.affects_cash_drawer then
    select cs.id into v_session_id
    from boxik.cash_sessions cs
    where cs.workspace_id = p_workspace_id
      and cs.status = 'open'
    order by cs.opened_at desc
    limit 1
    for share;
    if not found then
      raise exception 'no_open_cash_session' using errcode = 'P0001';
    end if;
  else
    select cs.id into v_session_id
    from boxik.cash_sessions cs
    where cs.workspace_id = p_workspace_id
      and cs.status = 'open'
    order by cs.opened_at desc
    limit 1;
  end if;

  insert into boxik.payments (
    workspace_id, appointment_id, customer_id, cash_session_id, payment_method_id,
    income_category_id, kind, amount_minor, status, idempotency_key, notes,
    recorded_by, refund_of_payment_id
  ) values (
    p_workspace_id, v_appointment_id, v_customer_id, v_session_id, p_payment_method_id,
    v_original.income_category_id, 'refund', p_amount_minor, 'confirmed', v_clean_key,
    nullif(trim(coalesce(p_notes, '')), ''), v_uid, p_refund_of_payment_id
  )
  on conflict (workspace_id, idempotency_key) do nothing
  returning id into v_refund_id;

  if v_refund_id is null then
    select id into v_refund_id
    from boxik.payments
    where workspace_id = p_workspace_id and idempotency_key = v_clean_key;
    return v_refund_id;
  end if;

  perform boxik_private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'payment.refund_recorded',
    'payments',
    v_refund_id::text,
    null,
    jsonb_build_object(
      'amount_minor', p_amount_minor,
      'appointment_id', v_appointment_id,
      'refund_of_payment_id', p_refund_of_payment_id
    )
  );

  return v_refund_id;
end;
$$;

CREATE FUNCTION boxik.reschedule_appointment(p_appointment_id uuid, p_expected_version integer, p_scheduled_start timestamp with time zone, p_box_id uuid DEFAULT NULL::uuid, p_off_hours_reason text DEFAULT NULL::text) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_appt boxik.appointments;
  v_duration interval;
  v_new_version integer;
  v_time_changed boolean;
  v_off_hours_reason text;
begin
  select * into v_appt from boxik.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'appointment_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_appt.workspace_id, 'appointments.update');

  if v_appt.version <> p_expected_version then
    raise exception 'appointment_version_conflict' using errcode = '40001';
  end if;

  if v_appt.status not in ('reserved', 'received', 'in_progress') then
    raise exception 'appointment_cannot_reschedule_in_status' using errcode = 'P0001';
  end if;

  if p_box_id is not null then
    if not exists (
      select 1 from boxik.boxes b
      where b.id = p_box_id and b.workspace_id = v_appt.workspace_id and b.is_active = true
    ) then
      raise exception 'box_not_found_or_inactive' using errcode = 'P0002';
    end if;
  end if;

  v_duration := v_appt.scheduled_end - v_appt.scheduled_start;
  v_time_changed := p_scheduled_start is distinct from v_appt.scheduled_start;
  -- Cambiar solo el box conserva la excepción ya autorizada
  if v_time_changed then
    v_off_hours_reason := boxik_private.authorize_off_hours(
      v_appt.workspace_id, p_scheduled_start, p_scheduled_start + v_duration, p_off_hours_reason
    );
  end if;

  update boxik.appointments
     set box_id = p_box_id,
         scheduled_start = p_scheduled_start,
         scheduled_end = p_scheduled_start + v_duration,
         is_off_hours = case when v_time_changed then v_off_hours_reason is not null else is_off_hours end,
         off_hours_reason = case when v_time_changed then v_off_hours_reason else off_hours_reason end,
         off_hours_authorized_by = case
           when not v_time_changed then off_hours_authorized_by
           when v_off_hours_reason is not null then v_uid
         end,
         version = version + 1
   where id = p_appointment_id
   returning version into v_new_version;

  insert into boxik.appointment_status_events (
    workspace_id, appointment_id, from_status, to_status, actor_user_id, event_type, payload
  ) values (
    v_appt.workspace_id, v_appt.id, v_appt.status, v_appt.status, v_uid, 'rescheduled',
    jsonb_build_object(
      'from_start', v_appt.scheduled_start,
      'to_start', p_scheduled_start,
      'from_box_id', v_appt.box_id,
      'to_box_id', p_box_id
    )
  );

  perform boxik_private.write_audit_log(
    v_appt.workspace_id,
    v_uid,
    false,
    'appointment.rescheduled',
    'appointments',
    v_appt.id::text,
    jsonb_build_object('box_id', v_appt.box_id, 'scheduled_start', v_appt.scheduled_start),
    jsonb_build_object('box_id', p_box_id, 'scheduled_start', p_scheduled_start, 'version', v_new_version)
  );

  if v_off_hours_reason is not null then
    perform boxik_private.record_off_hours(v_appt.id, v_off_hours_reason, 'reschedule');
  end if;

  return v_new_version;
end;
$$;

CREATE FUNCTION boxik.revenue_series(p_workspace_id uuid, p_period text DEFAULT 'month'::text, p_ref_date date DEFAULT CURRENT_DATE) RETURNS TABLE(bucket_date date, revenue_minor bigint, expenses_minor bigint, net_minor bigint)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_tz text;
  v_date_from date;
  v_date_to date;
begin
  perform boxik_private.assert_permission(p_workspace_id, 'dashboard.finance');

  select coalesce(timezone, 'America/Argentina/Buenos_Aires') into v_tz
  from boxik.workspaces where id = p_workspace_id;

  if p_period = 'week' then
    v_date_from := date_trunc('week', p_ref_date::timestamp)::date;
    v_date_to := v_date_from + 6;
  elsif p_period = 'day' then
    v_date_from := p_ref_date - 6;
    v_date_to := p_ref_date;
  else
    v_date_from := date_trunc('month', p_ref_date::timestamp)::date;
    v_date_to := (date_trunc('month', p_ref_date::timestamp) + interval '1 month - 1 day')::date;
  end if;

  return query
  with days as (
    select gs::date as d
    from generate_series(v_date_from::timestamp, v_date_to::timestamp, interval '1 day') as gs
  ),
  rev as (
    select
      (p.occurred_at at time zone v_tz)::date as d,
      sum(case when p.kind = 'payment' then p.amount_minor else -p.amount_minor end)::bigint as total
    from boxik.payments p
    where p.workspace_id = p_workspace_id
      and p.status = 'confirmed'
      and (p.occurred_at at time zone v_tz)::date between v_date_from and v_date_to
    group by 1
  ),
  exp as (
    select
      (e.occurred_at at time zone v_tz)::date as d,
      sum(case when e.correction_of_expense_id is null then e.amount_minor else -e.amount_minor end)::bigint as total
    from boxik.expenses e
    where e.workspace_id = p_workspace_id
      and e.status = 'confirmed'
      and (e.occurred_at at time zone v_tz)::date between v_date_from and v_date_to
    group by 1
  )
  select
    days.d as bucket_date,
    coalesce(rev.total, 0)::bigint as revenue_minor,
    coalesce(exp.total, 0)::bigint as expenses_minor,
    (coalesce(rev.total, 0) - coalesce(exp.total, 0))::bigint as net_minor
  from days
  left join rev on rev.d = days.d
  left join exp on exp.d = days.d
  order by days.d asc;
end;
$$;

CREATE TABLE boxik.workspace_invitations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    email extensions.citext NOT NULL,
    role_id uuid NOT NULL,
    token_hash bytea NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    invited_by uuid NOT NULL,
    accepted_by uuid,
    accepted_at timestamp with time zone,
    revoked_by uuid,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT workspace_invitations_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'revoked'::text, 'expired'::text])))
);

ALTER TABLE ONLY boxik.workspace_invitations FORCE ROW LEVEL SECURITY;

CREATE FUNCTION boxik.revoke_invitation(p_invitation_id uuid) RETURNS boxik.workspace_invitations
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid;
  v_inv boxik.workspace_invitations;
begin
  v_uid := (select auth.uid());

  select * into v_inv
  from boxik.workspace_invitations
  where id = p_invitation_id
  for update;

  if not found then
    raise exception 'invitation_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_inv.workspace_id, 'members.manage');

  if v_inv.status <> 'pending' then
    raise exception 'invitation_not_pending' using errcode = 'P0001';
  end if;

  update boxik.workspace_invitations
     set status = 'revoked',
         revoked_by = v_uid,
         revoked_at = now()
   where id = p_invitation_id
   returning * into v_inv;

  perform boxik_private.write_audit_log(
    v_inv.workspace_id,
    v_uid,
    false,
    'invitation.revoked',
    'workspace_invitations',
    v_inv.id::text,
    jsonb_build_object('status', 'pending'),
    jsonb_build_object('status', 'revoked')
  );

  return v_inv;
end;
$$;

CREATE FUNCTION boxik.revoke_member(p_member_id uuid) RETURNS boxik.workspace_members
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid;
  v_ws_id uuid;
  v_target boxik.workspace_members;
  v_role_key text;
  v_role_is_system boolean;
  v_active_owners integer;
begin
  v_uid := (select auth.uid());

  select wm.workspace_id into v_ws_id
  from boxik.workspace_members wm
  where wm.id = p_member_id;

  if not found then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;

  -- Serializa primero sobre la fila de Owners activos del workspace (y revalida permiso tras adquirir bloqueo)
  v_active_owners := boxik_private.lock_active_owners(v_ws_id);
  perform boxik_private.assert_permission(v_ws_id, 'members.manage');

  select * into v_target
  from boxik.workspace_members
  where id = p_member_id
  for update;

  if v_target.user_id = v_uid then
    raise exception 'cannot_revoke_self_use_leave' using errcode = '42501';
  end if;

  if not boxik_private.actor_dominates_member(v_target.workspace_id, v_target.id) then
    raise exception 'cannot_modify_superior_member' using errcode = '42501';
  end if;

  if v_target.status = 'revoked' then
    return v_target;
  end if;

  select r.key, r.is_system
    into v_role_key, v_role_is_system
  from boxik.roles r
  where r.id = v_target.role_id;

  if v_target.status = 'active' and v_role_is_system and v_role_key = 'owner' then
    v_active_owners := boxik_private.lock_active_owners(v_target.workspace_id);
    if v_active_owners <= 1 then
      raise exception 'last_owner_protected' using errcode = 'P0001';
    end if;
  end if;

  update boxik.workspace_members
     set status = 'revoked',
         revoked_at = now(),
         revoked_by = v_uid
   where id = p_member_id
   returning * into v_target;

  perform boxik_private.write_audit_log(
    v_target.workspace_id,
    v_uid,
    false,
    'member.revoked',
    'workspace_members',
    v_target.id::text,
    jsonb_build_object('status', 'active', 'role_key', v_role_key),
    jsonb_build_object('status', 'revoked')
  );

  return v_target;
end;
$$;

CREATE FUNCTION boxik.revoke_platform_admin(p_user_id uuid) RETURNS boxik.platform_admins
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid;
  v_active_count integer;
  v_row boxik.platform_admins;
begin
  v_uid := (select auth.uid());
  perform boxik_private.assert_platform_admin();

  select count(*) into v_active_count
  from boxik.platform_admins
  where revoked_at is null;

  if v_active_count <= 1 then
    raise exception 'last_platform_admin_protected' using errcode = 'P0001';
  end if;

  update boxik.platform_admins
     set revoked_at = now()
   where user_id = p_user_id
     and revoked_at is null
   returning * into v_row;

  if not found then
    raise exception 'platform_admin_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.write_audit_log(
    null,
    v_uid,
    true,
    'platform.admin_revoked',
    'platform_admins',
    p_user_id::text,
    jsonb_build_object('revoked_at', null),
    jsonb_build_object('revoked_at', v_row.revoked_at)
  );

  return v_row;
end;
$$;

CREATE FUNCTION boxik.set_followup_next_action(p_followup_id uuid, p_next_action_at timestamp with time zone) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_cf boxik.customer_followups;
begin
  select * into v_cf from boxik.customer_followups where id = p_followup_id for update;
  if not found then
    raise exception 'followup_not_found' using errcode = 'P0002';
  end if;
  perform boxik_private.assert_permission(v_cf.workspace_id, 'crm.manage');
  if v_cf.status not in ('pending', 'contacted', 'responded') then
    raise exception 'followup_closed' using errcode = 'P0001';
  end if;

  update boxik.customer_followups
     set next_action_at = p_next_action_at
   where id = v_cf.id;

  perform boxik_private.write_audit_log(
    v_cf.workspace_id,
    v_uid,
    false,
    'crm.followup_rescheduled',
    'customer_followups',
    v_cf.id::text,
    jsonb_build_object('next_action_at', v_cf.next_action_at),
    jsonb_build_object('next_action_at', p_next_action_at)
  );
end;
$$;

CREATE FUNCTION boxik.suspend_workspace(p_workspace_id uuid, p_reason text) RETURNS boxik.workspaces
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid;
  v_ws boxik.workspaces;
begin
  v_uid := (select auth.uid());
  perform boxik_private.assert_platform_admin();

  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'suspension_reason_required' using errcode = '22023';
  end if;

  select * into v_ws
  from boxik.workspaces
  where id = p_workspace_id
  for update;

  if not found then
    raise exception 'workspace_not_found' using errcode = 'P0002';
  end if;

  update boxik.workspaces
     set status = 'suspended',
         suspended_at = now(),
         suspended_reason = trim(p_reason)
   where id = p_workspace_id
   returning * into v_ws;

  perform boxik_private.write_audit_log(
    null,
    v_uid,
    true,
    'platform.workspace_suspended',
    'workspaces',
    v_ws.id::text,
    jsonb_build_object('status', 'active'),
    jsonb_build_object('status', 'suspended', 'reason', trim(p_reason))
  );

  return v_ws;
end;
$$;

CREATE FUNCTION boxik.transfer_ownership(p_workspace_id uuid, p_target_member_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid;
  v_actor_member_id uuid;
  v_target boxik.workspace_members;
  v_owner_role_id uuid := '10000000-0000-4000-8000-000000000001'::uuid;
  v_admin_role_id uuid := '10000000-0000-4000-8000-000000000002'::uuid;
begin
  v_uid := (select auth.uid());
  perform boxik_private.assert_permission(p_workspace_id, 'workspace.ownership.transfer');

  perform boxik_private.lock_active_owners(p_workspace_id);

  select wm.id into v_actor_member_id
  from boxik.workspace_members wm
  where wm.workspace_id = p_workspace_id
    and wm.user_id = v_uid
    and wm.status = 'active'
  for update;

  select * into v_target
  from boxik.workspace_members wm
  where wm.id = p_target_member_id
    and wm.workspace_id = p_workspace_id
    and wm.status = 'active'
  for update;

  if not found then
    raise exception 'active_target_member_required' using errcode = 'P0002';
  end if;

  if v_target.user_id = v_uid then
    raise exception 'cannot_transfer_to_self' using errcode = 'P0001';
  end if;

  update boxik.workspace_members
     set role_id = v_owner_role_id
   where id = v_target.id;

  update boxik.workspace_members
     set role_id = v_admin_role_id
   where id = v_actor_member_id;

  perform boxik_private.write_audit_log(
    p_workspace_id,
    v_uid,
    false,
    'workspace.ownership_transferred',
    'workspace_members',
    v_target.id::text,
    jsonb_build_object('previous_owner_member_id', v_actor_member_id),
    jsonb_build_object('new_owner_member_id', v_target.id)
  );
end;
$$;

CREATE FUNCTION boxik.transfer_vehicle_owner(p_vehicle_id uuid, p_new_customer_id uuid, p_reason text DEFAULT NULL::text) RETURNS boxik.vehicles
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_row boxik.vehicles;
  v_old_customer_id uuid;
  v_new_cust_ws uuid;
begin
  select * into v_row from boxik.vehicles where id = p_vehicle_id for update;
  if not found then
    raise exception 'vehicle_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_row.workspace_id, 'vehicles.write');

  select workspace_id into v_new_cust_ws
  from boxik.customers
  where id = p_new_customer_id and archived_at is null and anonymized_at is null;

  if not found or v_new_cust_ws <> v_row.workspace_id then
    raise exception 'target_customer_invalid_for_workspace' using errcode = 'P0001';
  end if;

  v_old_customer_id := v_row.customer_id;

  update boxik.vehicles
     set customer_id = p_new_customer_id
   where id = p_vehicle_id
   returning * into v_row;

  perform boxik_private.write_audit_log(
    v_row.workspace_id,
    v_uid,
    false,
    'vehicle.owner_transferred',
    'vehicles',
    v_row.id::text,
    jsonb_build_object('customer_id', v_old_customer_id),
    jsonb_build_object('customer_id', p_new_customer_id, 'reason', nullif(trim(coalesce(p_reason, '')), ''))
  );

  return v_row;
end;
$$;

CREATE FUNCTION boxik.transition_appointment(p_appointment_id uuid, p_to_status text, p_reason text DEFAULT NULL::text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_appt boxik.appointments;
  v_trans boxik.appointment_transitions;
  v_clean_reason text;
  v_is_assigned boolean;
  v_off_hours_reason text;
begin
  select * into v_appt from boxik.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'appointment_not_found' using errcode = 'P0002';
  end if;

  select * into v_trans
  from boxik.appointment_transitions t
  where t.from_status = v_appt.status
    and t.to_status = p_to_status;

  if not found then
    raise exception 'invalid_status_transition' using errcode = 'P0001';
  end if;

  perform boxik_private.assert_permission(v_appt.workspace_id, v_trans.required_permission);

  -- D-08: si el actor actúa como Operador sin agenda.read general, exigir asignación activa al turno
  if v_trans.required_permission = 'appointments.work'
     and not boxik_private.has_permission(v_appt.workspace_id, 'agenda.read') then
    select exists (
      select 1
      from boxik.appointment_assignments aa
      join boxik.employees e on e.id = aa.employee_id
      join boxik.workspace_members wm on wm.id = e.member_id
      where aa.workspace_id = v_appt.workspace_id
        and aa.appointment_id = v_appt.id
        and aa.unassigned_at is null
        and wm.user_id = v_uid
        and wm.status = 'active'
        and e.is_active = true
    ) into v_is_assigned;

    if not v_is_assigned then
      raise exception 'not_assigned_to_appointment' using errcode = '42501';
    end if;
  end if;

  v_clean_reason := nullif(trim(coalesce(p_reason, '')), '');
  if v_trans.requires_reason and v_clean_reason is null then
    raise exception 'transition_reason_required' using errcode = '22023';
  end if;

  if p_to_status = 'reserved' then
    if v_appt.box_id is not null and not exists (
      select 1 from boxik.boxes b
      where b.id = v_appt.box_id and b.workspace_id = v_appt.workspace_id and b.is_active
    ) then
      raise exception 'box_not_found_or_inactive' using errcode = 'P0002';
    end if;
    v_off_hours_reason := boxik_private.authorize_off_hours(
      v_appt.workspace_id, v_appt.scheduled_start, v_appt.scheduled_end, v_clean_reason
    );
  end if;

  update boxik.appointments
     set status = p_to_status,
         is_off_hours = is_off_hours or v_off_hours_reason is not null,
         off_hours_reason = coalesce(v_off_hours_reason, off_hours_reason),
         off_hours_authorized_by = case when v_off_hours_reason is not null then v_uid else off_hours_authorized_by end,
         received_at = case when p_to_status = 'received' and received_at is null then now() else received_at end,
         started_at = case when p_to_status = 'in_progress' and started_at is null then now() else started_at end,
         ready_at = case when p_to_status = 'ready' and ready_at is null then now() else ready_at end,
         delivered_at = case when p_to_status = 'delivered' and delivered_at is null then now() else delivered_at end,
         cancelled_at = case when p_to_status = 'cancelled' then now() else cancelled_at end,
         cancellation_reason = case when p_to_status = 'cancelled' then v_clean_reason else cancellation_reason end,
         version = version + 1
   where id = p_appointment_id;

  insert into boxik.appointment_status_events (
    workspace_id,
    appointment_id,
    from_status,
    to_status,
    reason,
    actor_user_id
  ) values (
    v_appt.workspace_id,
    v_appt.id,
    v_appt.status,
    p_to_status,
    v_clean_reason,
    v_uid
  );

  perform boxik_private.write_audit_log(
    v_appt.workspace_id,
    v_uid,
    false,
    'appointment.status_changed',
    'appointments',
    v_appt.id::text,
    jsonb_build_object('status', v_appt.status),
    jsonb_build_object('status', p_to_status, 'reason', v_clean_reason)
  );

  if v_off_hours_reason is not null then
    perform boxik_private.record_off_hours(v_appt.id, v_off_hours_reason, 'reactivate');
  end if;

  return p_to_status;
end;
$$;

CREATE FUNCTION boxik.unassign_employee(p_assignment_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_row boxik.appointment_assignments;
begin
  select * into v_row from boxik.appointment_assignments where id = p_assignment_id for update;
  if not found then
    raise exception 'assignment_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_row.workspace_id, 'assignments.manage');

  if v_row.unassigned_at is not null then
    return;
  end if;

  update boxik.appointment_assignments
     set unassigned_at = now()
   where id = p_assignment_id;

  perform boxik_private.write_audit_log(
    v_row.workspace_id,
    v_uid,
    false,
    'appointment.employee_unassigned',
    'appointment_assignments',
    v_row.id::text,
    jsonb_build_object('appointment_id', v_row.appointment_id, 'employee_id', v_row.employee_id),
    jsonb_build_object('unassigned_at', now())
  );
end;
$$;

CREATE FUNCTION boxik.update_appointment_details(p_appointment_id uuid, p_expected_version integer, p_notes text DEFAULT NULL::text, p_add_service_ids uuid[] DEFAULT NULL::uuid[], p_remove_item_ids uuid[] DEFAULT NULL::uuid[], p_off_hours_reason text DEFAULT NULL::text) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_appt boxik.appointments;
  v_svc boxik.services;
  v_service_id uuid;
  v_removed integer := 0;
  v_minutes integer;
  v_total bigint;
  v_new_version integer;
  v_new_end timestamptz;
  v_off_hours_reason text;
begin
  select * into v_appt from boxik.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'appointment_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_appt.workspace_id, 'appointments.update');

  if v_appt.version <> p_expected_version then
    raise exception 'appointment_version_conflict' using errcode = '40001';
  end if;

  if v_appt.status not in ('reserved', 'received', 'in_progress') then
    raise exception 'appointment_cannot_edit_in_status' using errcode = 'P0001';
  end if;

  if coalesce(array_length(p_remove_item_ids, 1), 0) > 0 then
    -- Conservar el historial de asignaciones hechas sobre el servicio quitado
    if exists (
      select 1 from boxik.appointment_assignments aa
      where aa.workspace_id = v_appt.workspace_id
        and aa.appointment_service_id = any (p_remove_item_ids)
    ) then
      raise exception 'service_has_assignments' using errcode = 'P0001';
    end if;

    delete from boxik.appointment_services aps
     where aps.workspace_id = v_appt.workspace_id
       and aps.appointment_id = v_appt.id
       and aps.id = any (p_remove_item_ids);
    get diagnostics v_removed = row_count;
  end if;

  if p_add_service_ids is not null then
    foreach v_service_id in array p_add_service_ids loop
      select * into v_svc
      from boxik.services s
      where s.id = v_service_id
        and s.workspace_id = v_appt.workspace_id
        and s.is_active = true;
      if not found then
        raise exception 'service_not_found_or_inactive' using errcode = 'P0002';
      end if;

      insert into boxik.appointment_services (
        workspace_id, appointment_id, service_id, service_name_snapshot,
        unit_price_minor, discount_minor, estimated_minutes_snapshot, complexity_points_snapshot
      ) values (
        v_appt.workspace_id, v_appt.id, v_svc.id, v_svc.name,
        v_svc.price_minor, 0, v_svc.estimated_minutes, v_svc.complexity_points
      );
    end loop;
  end if;

  select sum(aps.estimated_minutes_snapshot)::integer, sum(aps.line_total_minor)::bigint
    into v_minutes, v_total
  from boxik.appointment_services aps
  where aps.workspace_id = v_appt.workspace_id
    and aps.appointment_id = v_appt.id;

  if v_minutes is null then
    raise exception 'at_least_one_service_required' using errcode = '22023';
  end if;

  if v_total < v_appt.total_minor
     and boxik_private.appointment_net_paid(v_appt.workspace_id, v_appt.id) > v_total then
    raise exception 'total_below_paid' using errcode = 'P0001';
  end if;

  -- La duración solo se recalcula si cambiaron los servicios
  v_new_end := case
    when v_removed > 0 or coalesce(array_length(p_add_service_ids, 1), 0) > 0
      then v_appt.scheduled_start + make_interval(mins => v_minutes)
    else v_appt.scheduled_end
  end;
  -- Alargar el turno fuera del horario es una excepción nueva; acortarlo, no
  if v_new_end > v_appt.scheduled_end then
    v_off_hours_reason := boxik_private.authorize_off_hours(
      v_appt.workspace_id, v_appt.scheduled_start, v_new_end, p_off_hours_reason
    );
  end if;

  update boxik.appointments
     set notes = nullif(trim(coalesce(p_notes, '')), ''),
         total_minor = v_total,
         scheduled_end = v_new_end,
         is_off_hours = is_off_hours or v_off_hours_reason is not null,
         off_hours_reason = coalesce(v_off_hours_reason, off_hours_reason),
         off_hours_authorized_by = case when v_off_hours_reason is not null then v_uid else off_hours_authorized_by end,
         version = version + 1
   where id = v_appt.id
   returning version into v_new_version;

  insert into boxik.appointment_status_events (
    workspace_id, appointment_id, from_status, to_status, actor_user_id, event_type, payload
  ) values (
    v_appt.workspace_id, v_appt.id, v_appt.status, v_appt.status, v_uid, 'details_updated',
    jsonb_build_object(
      'services_added', coalesce(array_length(p_add_service_ids, 1), 0),
      'services_removed', v_removed,
      'from_total_minor', v_appt.total_minor,
      'to_total_minor', v_total
    )
  );

  perform boxik_private.write_audit_log(
    v_appt.workspace_id,
    v_uid,
    false,
    'appointment.details_updated',
    'appointments',
    v_appt.id::text,
    jsonb_build_object('total_minor', v_appt.total_minor),
    jsonb_build_object('total_minor', v_total, 'version', v_new_version)
  );

  if v_off_hours_reason is not null then
    perform boxik_private.record_off_hours(v_appt.id, v_off_hours_reason, 'extend');
  end if;

  return v_new_version;
end;
$$;

CREATE FUNCTION boxik.update_custom_role_permissions(p_role_id uuid, p_permission_codes text[]) RETURNS boxik.roles
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid;
  v_role boxik.roles;
  v_code text;
begin
  v_uid := (select auth.uid());

  select * into v_role
  from boxik.roles
  where id = p_role_id
  for update;

  if not found then
    raise exception 'role_not_found' using errcode = 'P0002';
  end if;

  if v_role.is_system or v_role.workspace_id is null then
    raise exception 'system_roles_are_immutable' using errcode = '42501';
  end if;

  perform boxik_private.assert_permission(v_role.workspace_id, 'roles.manage');

  if coalesce(array_length(p_permission_codes, 1), 0) = 0 then
    raise exception 'at_least_one_permission_required' using errcode = '22023';
  end if;

  foreach v_code in array p_permission_codes loop
    if not exists (select 1 from boxik.permissions p where p.code = v_code) then
      raise exception 'unknown_permission: %', v_code using errcode = '22023';
    end if;
    if not boxik_private.has_permission(v_role.workspace_id, v_code) then
      raise exception 'cannot_grant_higher_permissions: %', v_code using errcode = '42501';
    end if;
  end loop;

  delete from boxik.role_permissions where role_id = v_role.id;
  insert into boxik.role_permissions (role_id, permission_code)
  select v_role.id, distinct_code
  from unnest(p_permission_codes) as distinct_code
  on conflict do nothing;

  perform boxik_private.write_audit_log(
    v_role.workspace_id,
    v_uid,
    false,
    'role.permissions_updated',
    'roles',
    v_role.id::text,
    null,
    jsonb_build_object('key', v_role.key, 'permissions', p_permission_codes)
  );

  return v_role;
end;
$$;

CREATE FUNCTION boxik.update_followup_status(p_followup_id uuid, p_status text, p_note text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_cf boxik.customer_followups;
begin
  select * into v_cf from boxik.customer_followups where id = p_followup_id for update;
  if not found then
    raise exception 'followup_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_cf.workspace_id, 'crm.manage');

  if p_status not in ('pending', 'contacted', 'responded', 'converted', 'dismissed') then
    raise exception 'invalid_followup_status' using errcode = '22023';
  end if;

  update boxik.customer_followups
     set status = p_status,
         closed_at = case when p_status in ('converted', 'dismissed') then now() else null end
   where id = p_followup_id;

  insert into boxik.followup_activities (
    workspace_id,
    followup_id,
    activity_type,
    body,
    actor_user_id
  ) values (
    v_cf.workspace_id,
    v_cf.id,
    'status_change',
    format('Estado cambiado de %s a %s%s', v_cf.status, p_status, case when nullif(trim(coalesce(p_note, '')), '') is not null then ': ' || trim(p_note) else '' end),
    v_uid
  );

  perform boxik_private.write_audit_log(
    v_cf.workspace_id,
    v_uid,
    false,
    'crm.followup_status_changed',
    'customer_followups',
    v_cf.id::text,
    jsonb_build_object('status', v_cf.status),
    jsonb_build_object('status', p_status)
  );
end;
$$;

CREATE FUNCTION boxik.void_cash_movement(p_movement_id uuid, p_reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_mov boxik.cash_movements;
  v_clean_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  select * into v_mov from boxik.cash_movements where id = p_movement_id for update;
  if not found then
    raise exception 'cash_movement_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_mov.workspace_id, 'cash.operate');

  if v_clean_reason is null or length(v_clean_reason) < 3 then
    raise exception 'void_reason_required' using errcode = '22023';
  end if;

  update boxik.cash_movements
     set status = 'voided',
         void_reason = v_clean_reason,
         voided_by = v_uid,
         voided_at = now()
   where id = p_movement_id;

  perform boxik_private.write_audit_log(
    v_mov.workspace_id,
    v_uid,
    false,
    'cash_movement.voided',
    'cash_movements',
    v_mov.id::text,
    jsonb_build_object('status', 'confirmed', 'amount_minor', v_mov.amount_minor),
    jsonb_build_object('status', 'voided', 'reason', v_clean_reason)
  );
end;
$$;

CREATE FUNCTION boxik.void_expense(p_expense_id uuid, p_reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_exp boxik.expenses;
  v_clean_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  select * into v_exp from boxik.expenses where id = p_expense_id for update;
  if not found then
    raise exception 'expense_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_exp.workspace_id, 'expenses.manage');

  if v_clean_reason is null or length(v_clean_reason) < 3 then
    raise exception 'void_reason_required' using errcode = '22023';
  end if;

  update boxik.expenses
     set status = 'voided',
         void_reason = v_clean_reason,
         voided_by = v_uid,
         voided_at = now()
   where id = p_expense_id;

  perform boxik_private.write_audit_log(
    v_exp.workspace_id,
    v_uid,
    false,
    'expense.voided',
    'expenses',
    v_exp.id::text,
    jsonb_build_object('status', 'confirmed', 'amount_minor', v_exp.amount_minor),
    jsonb_build_object('status', 'voided', 'reason', v_clean_reason)
  );
end;
$$;

CREATE FUNCTION boxik.void_payment(p_payment_id uuid, p_reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_pay boxik.payments;
  v_net bigint;
  v_total bigint;
  v_clean_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  select * into v_pay from boxik.payments where id = p_payment_id for update;
  if not found then
    raise exception 'payment_not_found' using errcode = 'P0002';
  end if;

  perform boxik_private.assert_permission(v_pay.workspace_id, 'payments.void');

  if v_clean_reason is null or length(v_clean_reason) < 3 then
    raise exception 'void_reason_required' using errcode = '22023';
  end if;

  if v_pay.kind = 'payment' and v_pay.status = 'confirmed' then
    if exists (
      select 1 from boxik.payments r
      where r.workspace_id = v_pay.workspace_id
        and r.refund_of_payment_id = v_pay.id
        and r.status = 'confirmed'
    ) then
      raise exception 'payment_has_refunds' using errcode = 'P0001';
    end if;

    if v_pay.appointment_id is not null then
      perform 1 from boxik.appointments a where a.id = v_pay.appointment_id for update;
      select coalesce(sum(case when p.kind = 'payment' then p.amount_minor else -p.amount_minor end), 0)
        into v_net
      from boxik.payments p
      where p.workspace_id = v_pay.workspace_id
        and p.appointment_id = v_pay.appointment_id
        and p.status = 'confirmed';
      if v_net - v_pay.amount_minor < 0 then
        raise exception 'payment_has_refunds' using errcode = 'P0001';
      end if;
    end if;
  end if;

  -- Anular una devolución o corrección vuelve a sumar el cobro: tampoco puede exceder el total
  if v_pay.kind = 'refund' and v_pay.status = 'confirmed' and v_pay.appointment_id is not null then
    select a.total_minor into v_total
    from boxik.appointments a where a.id = v_pay.appointment_id for update;
    if boxik_private.appointment_net_paid(v_pay.workspace_id, v_pay.appointment_id) + v_pay.amount_minor > v_total then
      raise exception 'payment_exceeds_balance' using errcode = 'P0001';
    end if;
  end if;

  update boxik.payments
     set status = 'voided',
         void_reason = v_clean_reason,
         voided_by = v_uid,
         voided_at = now()
   where id = p_payment_id;

  perform boxik_private.write_audit_log(
    v_pay.workspace_id,
    v_uid,
    false,
    'payment.voided',
    'payments',
    v_pay.id::text,
    jsonb_build_object('status', 'confirmed', 'amount_minor', v_pay.amount_minor),
    jsonb_build_object('status', 'voided', 'reason', v_clean_reason)
  );
end;
$$;

CREATE FUNCTION boxik_private.actor_dominates_member(p_workspace_id uuid, p_target_member_id uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_target_role_id uuid;
  v_target_is_owner boolean;
begin
  select wm.role_id, (r.is_system and r.key = 'owner')
    into v_target_role_id, v_target_is_owner
  from boxik.workspace_members wm
  join boxik.roles r on r.id = wm.role_id
  where wm.id = p_target_member_id
    and wm.workspace_id = p_workspace_id;

  if not found then
    return false;
  end if;

  if v_target_is_owner and not boxik_private.actor_has_owner_role(p_workspace_id) then
    return false;
  end if;

  return boxik_private.role_permissions_subset_of_actor(p_workspace_id, v_target_role_id);
end;
$$;

CREATE FUNCTION boxik_private.actor_has_owner_role(p_workspace_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (
    select 1
    from boxik.workspace_members wm
    join boxik.workspaces w on w.id = wm.workspace_id
    join boxik.roles r on r.id = wm.role_id
    where wm.workspace_id = p_workspace_id
      and wm.user_id = (select auth.uid())
      and wm.status = 'active'
      and w.status = 'active'
      and r.is_system = true
      and r.key = 'owner'
  );
$$;

CREATE FUNCTION boxik_private.appointment_net_paid(p_workspace_id uuid, p_appointment_id uuid) RETURNS bigint
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select coalesce(sum(case when p.kind = 'payment' then p.amount_minor else -p.amount_minor end), 0)::bigint
  from boxik.payments p
  where p.workspace_id = p_workspace_id
    and p.appointment_id = p_appointment_id
    and p.status = 'confirmed'
$$;

CREATE FUNCTION boxik_private.assert_permission(p_workspace_id uuid, p_permission text) RETURNS void
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if (select auth.uid()) is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if not boxik_private.has_permission(p_workspace_id, p_permission) then
    raise exception 'permission_denied: %', p_permission using errcode = '42501';
  end if;
end;
$$;

CREATE FUNCTION boxik_private.assert_platform_admin() RETURNS void
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if (select auth.uid()) is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if not boxik_private.is_platform_admin_record() then
    raise exception 'platform_admin_required' using errcode = '42501';
  end if;
  if coalesce((select auth.jwt() ->> 'aal'), 'aal1') <> 'aal2' then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
end;
$$;

CREATE FUNCTION boxik_private.audit_purge_candidates(p_cutoff timestamp with time zone) RETURNS TABLE(id bigint, workspace_id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select al.id, al.workspace_id
  from boxik.audit_logs al
  join boxik_private.audit_action_policies ap on ap.action = al.action and ap.category = 'operational'
  where al.created_at < p_cutoff
    and al.workspace_id is not null
    and not exists (
      select 1 from boxik_private.audit_legal_holds h
      where h.released_at is null and (h.workspace_id is null or h.workspace_id = al.workspace_id)
    )
$$;

CREATE FUNCTION boxik_private.audit_workspace_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if (new.name is distinct from old.name
      or new.timezone is distinct from old.timezone
      or new.brand_color is distinct from old.brand_color
      or new.logo_path is distinct from old.logo_path
      or new.contact_phone_e164 is distinct from old.contact_phone_e164
      or new.contact_email is distinct from old.contact_email
      or new.address is distinct from old.address)
     and new.status is not distinct from old.status then
    perform boxik_private.write_audit_log(
      new.id,
      (select auth.uid()),
      false,
      'workspace.settings_updated',
      'workspaces',
      new.id::text,
      jsonb_build_object(
        'name', old.name,
        'timezone', old.timezone,
        'brand_color', old.brand_color,
        'address', old.address
      ),
      jsonb_build_object(
        'name', new.name,
        'timezone', new.timezone,
        'brand_color', new.brand_color,
        'address', new.address
      )
    );
  end if;
  return new;
end;
$$;

CREATE FUNCTION boxik_private.audit_workspace_settings_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  perform boxik_private.write_audit_log(
    new.workspace_id,
    (select auth.uid()),
    false,
    'workspace_settings.updated',
    'workspace_settings',
    new.workspace_id::text,
    to_jsonb(old) - 'updated_at' - 'created_at',
    to_jsonb(new) - 'updated_at' - 'created_at'
  );
  return new;
end;
$$;

CREATE FUNCTION boxik_private.authorize_off_hours(p_workspace_id uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_reason text) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if boxik_private.is_within_business_hours(p_workspace_id, p_start, p_end) then
    return null;
  end if;
  if not boxik_private.has_permission(p_workspace_id, 'appointments.schedule_exception') then
    raise exception 'off_hours_permission_required' using errcode = '42501';
  end if;
  if v_reason is null or length(v_reason) < 3 then
    raise exception 'off_hours_reason_required' using errcode = '22023';
  end if;
  return v_reason;
end;
$$;

CREATE FUNCTION boxik_private.business_window(p_workspace_id uuid, p_date date) RETURNS TABLE(opens_at time without time zone, closes_at time without time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_weekday smallint := extract(dow from p_date)::smallint;
begin
  return query
    select se.opens_at, se.closes_at
    from boxik.schedule_exceptions se
    where se.workspace_id = p_workspace_id and se.exception_date = p_date
      and not se.is_closed and se.opens_at is not null and se.closes_at is not null;
  if found or exists (
    select 1 from boxik.schedule_exceptions se
    where se.workspace_id = p_workspace_id and se.exception_date = p_date
  ) then
    return;
  end if;

  return query
    select bh.opens_at, bh.closes_at
    from boxik.business_hours bh
    where bh.workspace_id = p_workspace_id and bh.weekday = v_weekday and not bh.is_closed;
  if found or exists (
    select 1 from boxik.business_hours bh
    where bh.workspace_id = p_workspace_id and bh.weekday = v_weekday
  ) then
    return;
  end if;

  if v_weekday <> 0 then
    return query select '08:00'::time, '19:00'::time;
  end if;
end;
$$;

CREATE FUNCTION boxik_private.enforce_box_limit() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_limit integer;
begin
  if not new.is_active or (tg_op = 'UPDATE' and old.is_active) then
    return new;
  end if;
  v_limit := boxik_private.feature_limit(new.workspace_id, 'max_boxes');
  if v_limit is null then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('max_boxes:' || new.workspace_id::text, 0));
  if (
    select count(*) from boxik.boxes b
    where b.workspace_id = new.workspace_id
      and b.is_active
      and b.id <> new.id
  ) >= v_limit then
    raise exception 'plan_box_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

CREATE FUNCTION boxik_private.enforce_member_limit() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_limit integer;
begin
  if new.status <> 'active' or (tg_op = 'UPDATE' and old.status = 'active') then
    return new;
  end if;
  v_limit := boxik_private.feature_limit(new.workspace_id, 'max_members');
  if v_limit is null then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('max_members:' || new.workspace_id::text, 0));
  if (
    select count(*) from boxik.workspace_members wm
    where wm.workspace_id = new.workspace_id
      and wm.status = 'active'
      and wm.user_id <> new.user_id
  ) >= v_limit then
    raise exception 'plan_member_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

CREATE FUNCTION boxik_private.feature_enabled(p_workspace_id uuid, p_feature_code text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select case
    when p_feature_code = 'core' then true
    else coalesce(
      (
        select wfo.enabled
        from boxik.workspace_feature_overrides wfo
        where wfo.workspace_id = p_workspace_id
          and wfo.feature_code = p_feature_code
      ),
      (
        select pf.enabled
        from boxik.workspaces w
        join boxik.organization_subscriptions os
          on os.organization_id = w.organization_id
         and os.status in ('active', 'trialing')
         and (os.ends_at is null or os.ends_at > now())
        join boxik.plan_features pf
          on pf.plan_id = os.plan_id
         and pf.feature_code = p_feature_code
        where w.id = p_workspace_id
        limit 1
      ),
      false
    )
  end;
$$;

CREATE FUNCTION boxik_private.feature_limit(p_workspace_id uuid, p_feature_code text) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  -- Una excepción del workspace reemplaza al plan. NULL = sin límite.
  select case
    when exists (
      select 1 from boxik.workspace_feature_overrides o
      where o.workspace_id = p_workspace_id and o.feature_code = p_feature_code
    ) then (
      select o.limit_value::integer from boxik.workspace_feature_overrides o
      where o.workspace_id = p_workspace_id and o.feature_code = p_feature_code
    )
    else (
      select pf.limit_value::integer
      from boxik.workspaces w
      join boxik.organization_subscriptions os
        on os.organization_id = w.organization_id
       and os.status in ('active', 'trialing')
       and (os.ends_at is null or os.ends_at > now())
      join boxik.plan_features pf
        on pf.plan_id = os.plan_id and pf.feature_code = p_feature_code
      where w.id = p_workspace_id
      limit 1
    )
  end;
$$;

CREATE FUNCTION boxik_private.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  insert into boxik.user_profiles (id, email, full_name)
  values (
    new.id,
    new.email::extensions.citext,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = case
          when coalesce(boxik.user_profiles.full_name, '') = '' then excluded.full_name
          else boxik.user_profiles.full_name
        end,
        updated_at = now();
  return new;
end;
$$;

CREATE FUNCTION boxik_private.has_permission(p_workspace_id uuid, p_permission text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select p_workspace_id in (select boxik_private.workspaces_with_permission(p_permission));
$$;

CREATE FUNCTION boxik_private.insert_invitation_internal(p_workspace_id uuid, p_email text, p_role_id uuid, p_expires_in_days integer, p_invited_by uuid) RETURNS TABLE(invitation_id uuid, workspace_id uuid, workspace_name text, role_id uuid, role_name text, email text, token text, expires_at timestamp with time zone)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $_$
declare
  v_clean_email text;
  v_ws_name text;
  v_role_name text;
  v_role_ws uuid;
  v_token text;
  v_token_hash bytea;
  v_expires timestamptz;
  v_inv_id uuid;
  v_days integer;
begin
  v_clean_email := lower(trim(coalesce(p_email, '')));
  if v_clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;

  v_days := greatest(1, least(coalesce(p_expires_in_days, 7), 30));
  v_expires := now() + make_interval(days => v_days);

  select w.name into v_ws_name
  from boxik.workspaces w
  where w.id = p_workspace_id and w.status = 'active';
  if not found then
    raise exception 'workspace_not_active' using errcode = 'P0002';
  end if;

  select r.name, r.workspace_id into v_role_name, v_role_ws
  from boxik.roles r
  where r.id = p_role_id;
  if not found then
    raise exception 'role_not_found' using errcode = 'P0002';
  end if;
  if v_role_ws is not null and v_role_ws <> p_workspace_id then
    raise exception 'cross_workspace_role_forbidden' using errcode = '42501';
  end if;

  -- Expirar invitaciones pendientes ya vencidas para ese email en este espacio
  update boxik.workspace_invitations wi
     set status = 'expired'
   where wi.workspace_id = p_workspace_id
     and lower(wi.email::text) = v_clean_email
     and wi.status = 'pending'
     and wi.expires_at <= now();

  -- Si ya es miembro activo, rechazar duplicado
  if exists (
    select 1
    from boxik.workspace_members wm
    join boxik.user_profiles up on up.id = wm.user_id
    where wm.workspace_id = p_workspace_id
      and wm.status = 'active'
      and lower(up.email::text) = v_clean_email
  ) then
    raise exception 'member_already_active' using errcode = '23505';
  end if;

  -- Si existe invitación pendiente vigente, evitar duplicado silencioso
  if exists (
    select 1
    from boxik.workspace_invitations wi
    where wi.workspace_id = p_workspace_id
      and lower(wi.email::text) = v_clean_email
      and wi.status = 'pending'
  ) then
    raise exception 'pending_invitation_exists' using errcode = '23505';
  end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := extensions.digest(convert_to(v_token, 'utf8'), 'sha256');

  insert into boxik.workspace_invitations (
    workspace_id,
    email,
    role_id,
    token_hash,
    status,
    expires_at,
    invited_by
  ) values (
    p_workspace_id,
    v_clean_email::extensions.citext,
    p_role_id,
    v_token_hash,
    'pending',
    v_expires,
    p_invited_by
  )
  returning id into v_inv_id;

  return query
  select
    v_inv_id,
    p_workspace_id,
    v_ws_name,
    p_role_id,
    v_role_name,
    v_clean_email,
    v_token,
    v_expires;
end;
$_$;

CREATE FUNCTION boxik_private.is_platform_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (
    select 1
    from boxik.platform_admins pa
    where pa.user_id = (select auth.uid())
      and pa.revoked_at is null
  )
  and coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2';
$$;

CREATE FUNCTION boxik_private.is_platform_admin_record() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (
    select 1
    from boxik.platform_admins pa
    where pa.user_id = (select auth.uid())
      and pa.revoked_at is null
  );
$$;

CREATE FUNCTION boxik_private.is_within_business_hours(p_workspace_id uuid, p_start timestamp with time zone, p_end timestamp with time zone) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_tz text;
  v_local_start timestamp;
  v_local_end timestamp;
begin
  select coalesce(w.timezone, 'America/Argentina/Buenos_Aires') into v_tz
  from boxik.workspaces w where w.id = p_workspace_id;
  v_local_start := p_start at time zone v_tz;
  v_local_end := p_end at time zone v_tz;

  return exists (
    select 1
    from boxik_private.business_window(p_workspace_id, v_local_start::date) bw
    where v_local_start >= v_local_start::date + bw.opens_at
      and v_local_end <= v_local_start::date + bw.closes_at
  );
end;
$$;

CREATE FUNCTION boxik_private.lock_active_owners(p_workspace_id uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_count integer;
begin
  perform wm.id
  from boxik.workspace_members wm
  join boxik.roles r on r.id = wm.role_id
  where wm.workspace_id = p_workspace_id
    and wm.status = 'active'
    and r.is_system = true
    and r.key = 'owner'
  for update of wm;

  select count(*)::integer
    into v_count
  from boxik.workspace_members wm
  join boxik.roles r on r.id = wm.role_id
  where wm.workspace_id = p_workspace_id
    and wm.status = 'active'
    and r.is_system = true
    and r.key = 'owner';

  return coalesce(v_count, 0);
end;
$$;

CREATE FUNCTION boxik_private.lock_appointment_boxes() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_box uuid;
begin
  for v_box in
    select distinct b.id
    from (
      values
        (new.box_id),
        (case when tg_op = 'UPDATE' then old.box_id end)
    ) as b(id)
    where b.id is not null
    order by b.id
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('appointment_box:' || v_box::text, 0)
    );
  end loop;
  return new;
end;
$$;

CREATE FUNCTION boxik_private.normalize_plate(p_raw text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select nullif(regexp_replace(upper(coalesce(p_raw, '')), '[^A-Z0-9]', '', 'g'), '')
$$;

CREATE FUNCTION boxik_private.prevent_append_only_mutation() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if tg_op = 'UPDATE'
     and boxik_private.privileged_op(tg_relid, 'redaction')
     and (to_jsonb(new) - array['body', 'reason']) = (to_jsonb(old) - array['body', 'reason']) then
    return new;
  end if;
  raise exception '% is append-only', tg_table_name using errcode = '42501';
end;
$$;

CREATE FUNCTION boxik_private.prevent_audit_log_mutation() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if tg_op = 'DELETE' and boxik_private.privileged_op(tg_relid, 'audit_retention') then
    return old;
  end if;
  if tg_op = 'UPDATE'
     and boxik_private.privileged_op(tg_relid, 'redaction')
     and (to_jsonb(new) - array['before', 'after', 'metadata'])
       = (to_jsonb(old) - array['before', 'after', 'metadata']) then
    return new;
  end if;
  raise exception 'audit_logs is append-only' using errcode = '42501';
end;
$$;

CREATE FUNCTION boxik_private.prevent_financial_mutation() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  v_session_status text;
begin
  if tg_op = 'DELETE' then
    raise exception 'financial records cannot be deleted' using errcode = '42501';
  end if;

  if tg_table_name = 'cash_sessions' then
    if old.status = 'closed' then
      raise exception 'closed cash session is immutable' using errcode = '42501';
    end if;
    return new;
  end if;

  -- D-14: solo notas y motivos; importes, fechas, estados y relaciones quedan intactos
  if tg_table_name = 'payments'
     and boxik_private.privileged_op(tg_relid, 'redaction')
     and (to_jsonb(new) - array['notes', 'void_reason'])
       = (to_jsonb(old) - array['notes', 'void_reason']) then
    return new;
  end if;

  -- payments, expenses, cash_movements: solo se admite transición confirmed -> voided sin alterar importes ni referencias
  if old.status = 'voided' then
    raise exception 'already_voided' using errcode = '42501';
  end if;

  -- D-13: anular dentro de una caja cerrada alteraría un arqueo histórico
  if old.cash_session_id is not null then
    select cs.status into v_session_status
    from boxik.cash_sessions cs
    where cs.id = old.cash_session_id and cs.workspace_id = old.workspace_id
    for share;
    if v_session_status = 'closed' then
      raise exception 'cash_session_closed_use_correction' using errcode = 'P0001';
    end if;
  end if;

  if new.status <> 'voided'
     or nullif(trim(coalesce(new.void_reason, '')), '') is null
     or new.voided_by is null
     or new.voided_at is null then
    raise exception 'financial records can only be voided with reason and actor' using errcode = '42501';
  end if;

  if new.workspace_id is distinct from old.workspace_id
     or new.amount_minor is distinct from old.amount_minor
     or new.idempotency_key is distinct from old.idempotency_key
     or new.cash_session_id is distinct from old.cash_session_id
     or new.occurred_at is distinct from old.occurred_at then
    raise exception 'immutable financial columns cannot change' using errcode = '42501';
  end if;

  return new;
end;
$$;

CREATE FUNCTION boxik_private.prevent_workspace_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if new.workspace_id is distinct from old.workspace_id then
    raise exception 'workspace_id is immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

CREATE FUNCTION boxik_private.privileged_op(p_relid oid, p_op text) RETURNS boolean
    LANGUAGE sql
    SET search_path TO ''
    AS $$
  select coalesce(current_setting('boxik.privileged_op', true), '') = p_op
     and (select c.relowner from pg_catalog.pg_class c where c.oid = p_relid)
       = (select r.oid from pg_catalog.pg_roles r where r.rolname = current_user)
$$;

CREATE FUNCTION boxik_private.protect_system_role_permissions() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  v_role_id uuid;
  v_is_system boolean;
begin
  v_role_id := coalesce(new.role_id, old.role_id);
  select r.is_system into v_is_system from boxik.roles r where r.id = v_role_id;
  if coalesce(v_is_system, false) then
    raise exception 'system role permissions are immutable' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

CREATE FUNCTION boxik_private.protect_system_roles() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if old.is_system then
    raise exception 'system roles are immutable' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

CREATE FUNCTION boxik_private.provision_default_location() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  insert into boxik.locations (workspace_id, name, address, phone_e164, is_default, is_active)
  values (new.id, 'Sucursal principal', new.address, new.contact_phone_e164, true, true)
  on conflict do nothing;
  return new;
end;
$$;

CREATE FUNCTION boxik_private.provision_location_cash_register() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if new.is_default then
    insert into boxik.cash_registers (workspace_id, location_id, name, is_active)
    values (new.workspace_id, new.id, 'Caja principal', true)
    on conflict do nothing;
  end if;
  return new;
end;
$$;

CREATE FUNCTION boxik_private.provision_workspace_finance_defaults() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  insert into boxik.payment_methods (workspace_id, code, name, affects_cash_drawer, sort_order) values
    (new.id, 'cash',          'Efectivo',      true,  1),
    (new.id, 'transfer',      'Transferencia', false, 2),
    (new.id, 'debit_card',    'Débito',        false, 3),
    (new.id, 'credit_card',   'Crédito',       false, 4),
    (new.id, 'qr',            'QR',            false, 5)
  on conflict do nothing;

  insert into boxik.income_categories (workspace_id, name) values
    (new.id, 'Servicios de lavado'),
    (new.id, 'Venta de productos'),
    (new.id, 'Otros ingresos')
  on conflict do nothing;

  insert into boxik.expense_categories (workspace_id, name) values
    (new.id, 'Insumos químicos'),
    (new.id, 'Servicios y alquiler'),
    (new.id, 'Mantenimiento'),
    (new.id, 'Personal'),
    (new.id, 'Otros egresos')
  on conflict do nothing;

  return new;
end;
$$;

CREATE FUNCTION boxik_private.provision_workspace_whatsapp_templates() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  insert into boxik.message_templates (workspace_id, template_key, title, body) values
    (new.id, 'confirm_appointment', 'Confirmar turno', 'Hola {customer_name}, te recordamos tu turno en {workspace_name} para el {appointment_date} a las {appointment_time} ({vehicle_plate}).'),
    (new.id, 'remind_appointment',  'Recordatorio de turno', 'Hola {customer_name}, hoy te esperamos en {workspace_name} a las {appointment_time} con tu {vehicle_model} ({vehicle_plate}).'),
    (new.id, 'vehicle_received',    'Vehículo recibido', 'Hola {customer_name}, ya recibimos tu {vehicle_model} ({vehicle_plate}) en {workspace_name}. Te avisamos apenas esté listo.'),
    (new.id, 'vehicle_ready',       'Vehículo listo para retirar', 'Hola {customer_name}, tu {vehicle_model} ({vehicle_plate}) ya está listo en {workspace_name}. Podés pasar a retirarlo.'),
    (new.id, 'thank_you',           'Agradecimiento post-visita', 'Gracias {customer_name} por elegir {workspace_name}. ¡Te esperamos en tu próximo lavado!'),
    (new.id, 'recover_customer',    'Recuperar cliente inactivo', 'Hola {customer_name}, hace un tiempo que no te vemos por {workspace_name}. ¿Reservamos un turno para dejar impecable tu {vehicle_model}?')
  on conflict do nothing;
  return new;
end;
$$;

CREATE FUNCTION boxik_private.record_off_hours(p_appointment_id uuid, p_reason text, p_operation text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_appt boxik.appointments;
begin
  select * into v_appt from boxik.appointments where id = p_appointment_id;

  insert into boxik.appointment_status_events (
    workspace_id, appointment_id, from_status, to_status, reason, actor_user_id, event_type, payload
  ) values (
    v_appt.workspace_id, v_appt.id, v_appt.status, v_appt.status, p_reason, v_uid, 'off_hours_authorized',
    jsonb_build_object('operation', p_operation, 'scheduled_start', v_appt.scheduled_start, 'scheduled_end', v_appt.scheduled_end)
  );
  perform boxik_private.write_audit_log(
    v_appt.workspace_id, v_uid, false, 'appointment.off_hours_authorized', 'appointments', v_appt.id::text, null,
    jsonb_build_object(
      'operation', p_operation, 'reason', p_reason, 'box_id', v_appt.box_id,
      'scheduled_start', v_appt.scheduled_start, 'scheduled_end', v_appt.scheduled_end
    )
  );
end;
$$;

CREATE FUNCTION boxik_private.record_service_price() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if tg_op = 'INSERT' or new.price_minor is distinct from old.price_minor then
    insert into boxik.service_price_history (workspace_id, service_id, price_minor, changed_by)
    values (new.workspace_id, new.id, new.price_minor, (select auth.uid()));
  end if;
  return new;
end;
$$;

CREATE FUNCTION boxik_private.redact_audit_json(p_data jsonb) RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $_$
  select case
    when p_data is null or jsonb_typeof(p_data) <> 'object' then p_data
    else (
      select coalesce(jsonb_object_agg(
        e.key,
        case
          when e.value <> 'null'::jsonb
            and e.key ~* '^(reason|notes?|body|description|title|reference|full_name|customer_name|phone.*|email|address|plate.*)$'
            then '"[anonimizado]"'::jsonb
          else e.value
        end
      ), '{}'::jsonb)
      from jsonb_each(p_data) as e(key, value)
    )
  end
$_$;

CREATE FUNCTION boxik_private.require_open_cash_session() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  v_status text;
begin
  if new.cash_session_id is not null then
    select cs.status into v_status
    from boxik.cash_sessions cs
    where cs.id = new.cash_session_id and cs.workspace_id = new.workspace_id
    for share;
    if v_status is distinct from 'open' then
      raise exception 'cash_session_not_open' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

CREATE FUNCTION boxik_private.role_permissions_subset_of_actor(p_workspace_id uuid, p_target_role_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select
    boxik_private.actor_has_owner_role(p_workspace_id)
    or not exists (
      select 1
      from boxik.role_permissions target_rp
      where target_rp.role_id = p_target_role_id
        and not exists (
          select 1
          from boxik.workspace_members wm
          join boxik.workspaces w on w.id = wm.workspace_id
          join boxik.role_permissions actor_rp on actor_rp.role_id = wm.role_id
          where wm.workspace_id = p_workspace_id
            and wm.user_id = (select auth.uid())
            and wm.status = 'active'
            and w.status = 'active'
            and (
              actor_rp.permission_code = target_rp.permission_code
              or (
                target_rp.permission_code = 'jobs.read_assigned'
                and actor_rp.permission_code = 'agenda.read'
              )
            )
        )
    );
$$;

CREATE FUNCTION boxik_private.run_audit_retention(p_source text DEFAULT 'schedule'::text, p_batch_size integer DEFAULT 1000) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_cfg jsonb;
  v_days integer;
  v_cutoff timestamptz;
  v_batch integer := least(greatest(coalesce(p_batch_size, 1000), 1), 5000);
  v_deleted integer := 0;
  v_by_ws jsonb := '{}'::jsonb;
  v_remaining bigint;
  v_status text := 'completed';
  v_detail text;
  v_started timestamptz := clock_timestamp();
  v_run_id bigint;
begin
  select ps.value into v_cfg from boxik.platform_settings ps where ps.key = 'audit_retention';
  v_days := (v_cfg ->> 'retention_days')::integer;
  v_cutoff := now() - make_interval(days => v_days);

  if not coalesce((v_cfg ->> 'purge_enabled')::boolean, false) then
    v_status := 'skipped'; v_detail := 'purge_disabled';
  elsif v_days is null or v_days < 180 then
    v_status := 'skipped'; v_detail := 'invalid_policy';
  elsif not pg_try_advisory_xact_lock(hashtextextended('boxik.audit_retention', 0)) then
    v_status := 'skipped'; v_detail := 'already_running';
  else
    begin
      perform set_config('boxik.privileged_op', 'audit_retention', true);
      with batch as (
        select al.id
        from boxik.audit_logs al
        where al.id in (select c.id from boxik_private.audit_purge_candidates(v_cutoff) c order by c.id limit v_batch)
        for update skip locked
      ),
      gone as (
        delete from boxik.audit_logs al using batch where al.id = batch.id returning al.workspace_id
      ),
      per_ws as (select g.workspace_id, count(*) as n from gone g group by g.workspace_id)
      select coalesce(sum(n), 0)::integer, coalesce(jsonb_object_agg(per_ws.workspace_id, n), '{}'::jsonb)
        into v_deleted, v_by_ws
      from per_ws;
      perform set_config('boxik.privileged_op', '', true);
      select count(*) into v_remaining from boxik_private.audit_purge_candidates(v_cutoff);
    exception when others then
      perform set_config('boxik.privileged_op', '', true);
      v_status := 'failed'; v_detail := sqlstate || ': ' || sqlerrm;
      v_deleted := 0; v_by_ws := '{}'::jsonb;
    end;
  end if;

  insert into boxik_private.audit_retention_runs (
    started_at, finished_at, source, actor_user_id, status, detail, retention_days, cutoff,
    batch_size, deleted_count, remaining_count, deleted_by_workspace
  ) values (
    v_started, clock_timestamp(), p_source, v_uid, v_status, v_detail, v_days, v_cutoff,
    v_batch, v_deleted, v_remaining, v_by_ws
  ) returning id into v_run_id;

  return jsonb_build_object(
    'run_id', v_run_id, 'status', v_status, 'detail', v_detail, 'cutoff', v_cutoff,
    'deleted_count', v_deleted, 'remaining_count', v_remaining
  );
end;
$$;

CREATE FUNCTION boxik_private.sanitize_audit_json(p_data jsonb) RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select case
    when p_data is null then null
    when jsonb_typeof(p_data) <> 'object' then p_data
    else coalesce(
      (
        select jsonb_object_agg(
          e.key,
          case
            when e.key ~* '(token|password|secret|service_role|mfa|totp|otp|hash|credential)' then '"[redacted]"'::jsonb
            else e.value
          end
        )
        from jsonb_each(p_data) as e(key, value)
      ),
      '{}'::jsonb
    )
  end;
$$;

CREATE FUNCTION boxik_private.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  new.updated_at := now();
  return new;
end;
$$;

CREATE FUNCTION boxik_private.sync_vehicle_normalized_plate() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if new.plate_format = 'unplated' then
    new.plate_raw := null;
    new.plate_normalized := null;
  else
    new.plate_normalized := boxik_private.normalize_plate(coalesce(new.plate_raw, new.plate_normalized));
  end if;
  return new;
end;
$$;

CREATE FUNCTION boxik_private.validate_role_belongs_to_workspace() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  v_role_ws uuid;
begin
  select r.workspace_id into v_role_ws from boxik.roles r where r.id = new.role_id;
  if not found then
    raise exception 'invalid role' using errcode = '23503';
  end if;
  if v_role_ws is not null and v_role_ws <> new.workspace_id then
    raise exception 'cross-workspace role assignment forbidden' using errcode = '42501';
  end if;
  return new;
end;
$$;

CREATE FUNCTION boxik_private.workspaces_with_permission(p_permission text) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select wm.workspace_id
  from boxik.workspace_members wm
  join boxik.workspaces w on w.id = wm.workspace_id
  join boxik.organizations o on o.id = w.organization_id
  join boxik.role_permissions rp on rp.role_id = wm.role_id
  join boxik.permissions p on p.code = rp.permission_code
  where wm.user_id = (select auth.uid())
    and wm.status = 'active'
    and w.status = 'active'
    and o.status = 'active'
    and rp.permission_code = p_permission
    and boxik_private.feature_enabled(w.id, p.module_code);
$$;

CREATE FUNCTION boxik_private.write_audit_log(p_workspace_id uuid, p_actor_user_id uuid, p_actor_is_platform_admin boolean, p_action text, p_entity_type text, p_entity_id text, p_before jsonb DEFAULT NULL::jsonb, p_after jsonb DEFAULT NULL::jsonb, p_metadata jsonb DEFAULT '{}'::jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  insert into boxik.audit_logs (
    workspace_id,
    actor_user_id,
    actor_is_platform_admin,
    action,
    entity_type,
    entity_id,
    before,
    after,
    metadata
  ) values (
    p_workspace_id,
    p_actor_user_id,
    coalesce(p_actor_is_platform_admin, false),
    p_action,
    p_entity_type,
    p_entity_id,
    boxik_private.sanitize_audit_json(p_before),
    boxik_private.sanitize_audit_json(p_after),
    coalesce(boxik_private.sanitize_audit_json(p_metadata), '{}'::jsonb)
  );
end;
$$;

CREATE TABLE boxik.appointment_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    appointment_id uuid NOT NULL,
    appointment_service_id uuid,
    employee_id uuid NOT NULL,
    assignment_role text DEFAULT 'worker'::text NOT NULL,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL,
    unassigned_at timestamp with time zone,
    assigned_by uuid,
    CONSTRAINT appointment_assignments_assignment_role_check CHECK ((assignment_role = ANY (ARRAY['receiver'::text, 'worker'::text, 'deliverer'::text])))
);

ALTER TABLE ONLY boxik.appointment_assignments FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.appointments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    box_id uuid,
    status text DEFAULT 'reserved'::text NOT NULL,
    is_walk_in boolean DEFAULT false NOT NULL,
    scheduled_start timestamp with time zone NOT NULL,
    scheduled_end timestamp with time zone NOT NULL,
    received_at timestamp with time zone,
    started_at timestamp with time zone,
    ready_at timestamp with time zone,
    delivered_at timestamp with time zone,
    cancelled_at timestamp with time zone,
    cancellation_reason text,
    notes text,
    total_minor bigint DEFAULT 0 NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_off_hours boolean DEFAULT false NOT NULL,
    off_hours_reason text,
    off_hours_authorized_by uuid,
    CONSTRAINT appointments_check CHECK ((scheduled_end > scheduled_start)),
    CONSTRAINT appointments_off_hours_reason_check CHECK (((NOT is_off_hours) OR (length(TRIM(BOTH FROM off_hours_reason)) >= 3))),
    CONSTRAINT appointments_status_check CHECK ((status = ANY (ARRAY['reserved'::text, 'received'::text, 'in_progress'::text, 'ready'::text, 'delivered'::text, 'cancelled'::text, 'no_show'::text]))),
    CONSTRAINT appointments_total_minor_check CHECK ((total_minor >= 0))
);

ALTER TABLE ONLY boxik.appointments FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    appointment_id uuid,
    customer_id uuid,
    cash_session_id uuid,
    payment_method_id uuid NOT NULL,
    income_category_id uuid,
    kind text DEFAULT 'payment'::text NOT NULL,
    amount_minor bigint NOT NULL,
    status text DEFAULT 'confirmed'::text NOT NULL,
    idempotency_key text NOT NULL,
    reference text,
    notes text,
    void_reason text,
    voided_by uuid,
    voided_at timestamp with time zone,
    recorded_by uuid NOT NULL,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    refund_of_payment_id uuid,
    is_correction boolean DEFAULT false NOT NULL,
    CONSTRAINT payments_amount_minor_check CHECK ((amount_minor > 0)),
    CONSTRAINT payments_correction_check CHECK (((NOT is_correction) OR ((kind = 'refund'::text) AND (refund_of_payment_id IS NOT NULL) AND (cash_session_id IS NULL)))),
    CONSTRAINT payments_kind_check CHECK ((kind = ANY (ARRAY['payment'::text, 'refund'::text]))),
    CONSTRAINT payments_refund_of_only_for_refunds CHECK (((refund_of_payment_id IS NULL) OR (kind = 'refund'::text))),
    CONSTRAINT payments_status_check CHECK ((status = ANY (ARRAY['confirmed'::text, 'voided'::text])))
);

ALTER TABLE ONLY boxik.payments FORCE ROW LEVEL SECURITY;

CREATE VIEW boxik.appointment_balances WITH (security_invoker='true') AS
 SELECT a.workspace_id,
    a.id AS appointment_id,
    a.total_minor,
    (COALESCE(sum(p.amount_minor) FILTER (WHERE ((p.status = 'confirmed'::text) AND (p.kind = 'payment'::text))), (0)::numeric))::bigint AS paid_minor,
    (COALESCE(sum(p.amount_minor) FILTER (WHERE ((p.status = 'confirmed'::text) AND (p.kind = 'refund'::text))), (0)::numeric))::bigint AS refunded_minor,
    ((COALESCE(sum(p.amount_minor) FILTER (WHERE ((p.status = 'confirmed'::text) AND (p.kind = 'payment'::text))), (0)::numeric) - COALESCE(sum(p.amount_minor) FILTER (WHERE ((p.status = 'confirmed'::text) AND (p.kind = 'refund'::text))), (0)::numeric)))::bigint AS net_paid_minor,
    (GREATEST(((0)::bigint)::numeric, ((a.total_minor)::numeric - (COALESCE(sum(p.amount_minor) FILTER (WHERE ((p.status = 'confirmed'::text) AND (p.kind = 'payment'::text))), (0)::numeric) - COALESCE(sum(p.amount_minor) FILTER (WHERE ((p.status = 'confirmed'::text) AND (p.kind = 'refund'::text))), (0)::numeric)))))::bigint AS balance_due_minor,
        CASE
            WHEN ((COALESCE(sum(p.amount_minor) FILTER (WHERE ((p.status = 'confirmed'::text) AND (p.kind = 'payment'::text))), (0)::numeric) - COALESCE(sum(p.amount_minor) FILTER (WHERE ((p.status = 'confirmed'::text) AND (p.kind = 'refund'::text))), (0)::numeric)) <= (0)::numeric) THEN 'unpaid'::text
            WHEN ((COALESCE(sum(p.amount_minor) FILTER (WHERE ((p.status = 'confirmed'::text) AND (p.kind = 'payment'::text))), (0)::numeric) - COALESCE(sum(p.amount_minor) FILTER (WHERE ((p.status = 'confirmed'::text) AND (p.kind = 'refund'::text))), (0)::numeric)) < (a.total_minor)::numeric) THEN 'partial'::text
            WHEN ((COALESCE(sum(p.amount_minor) FILTER (WHERE ((p.status = 'confirmed'::text) AND (p.kind = 'payment'::text))), (0)::numeric) - COALESCE(sum(p.amount_minor) FILTER (WHERE ((p.status = 'confirmed'::text) AND (p.kind = 'refund'::text))), (0)::numeric)) = (a.total_minor)::numeric) THEN 'paid'::text
            ELSE 'overpaid'::text
        END AS payment_status
   FROM (boxik.appointments a
     LEFT JOIN boxik.payments p ON (((p.workspace_id = a.workspace_id) AND (p.appointment_id = a.id))))
  GROUP BY a.workspace_id, a.id, a.total_minor;

CREATE TABLE boxik.appointment_services (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    appointment_id uuid NOT NULL,
    service_id uuid,
    service_name_snapshot text NOT NULL,
    unit_price_minor bigint NOT NULL,
    discount_minor bigint DEFAULT 0 NOT NULL,
    estimated_minutes_snapshot integer NOT NULL,
    complexity_points_snapshot numeric(5,2) DEFAULT 1.00 NOT NULL,
    line_total_minor bigint GENERATED ALWAYS AS ((unit_price_minor - discount_minor)) STORED,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT appointment_services_check CHECK ((discount_minor <= unit_price_minor)),
    CONSTRAINT appointment_services_complexity_points_snapshot_check CHECK ((complexity_points_snapshot > (0)::numeric)),
    CONSTRAINT appointment_services_discount_minor_check CHECK ((discount_minor >= 0)),
    CONSTRAINT appointment_services_estimated_minutes_snapshot_check CHECK ((estimated_minutes_snapshot > 0)),
    CONSTRAINT appointment_services_unit_price_minor_check CHECK ((unit_price_minor >= 0))
);

ALTER TABLE ONLY boxik.appointment_services FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.appointment_status_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    appointment_id uuid NOT NULL,
    from_status text,
    to_status text NOT NULL,
    reason text,
    actor_user_id uuid,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    event_type text DEFAULT 'status_change'::text NOT NULL,
    payload jsonb,
    CONSTRAINT appointment_status_events_event_type_check CHECK ((event_type = ANY (ARRAY['status_change'::text, 'rescheduled'::text, 'details_updated'::text, 'off_hours_authorized'::text])))
);

ALTER TABLE ONLY boxik.appointment_status_events FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.appointment_transitions (
    from_status text NOT NULL,
    to_status text NOT NULL,
    required_permission text NOT NULL,
    requires_reason boolean DEFAULT false NOT NULL
);

ALTER TABLE ONLY boxik.appointment_transitions FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.audit_logs (
    id bigint NOT NULL,
    workspace_id uuid,
    actor_user_id uuid,
    actor_is_platform_admin boolean DEFAULT false NOT NULL,
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id text,
    before jsonb,
    after jsonb,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY boxik.audit_logs FORCE ROW LEVEL SECURITY;

ALTER TABLE boxik.audit_logs ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME boxik.audit_logs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE boxik.boxes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    location_id uuid NOT NULL,
    name text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT boxes_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 80)))
);

ALTER TABLE ONLY boxik.boxes FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.business_hours (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    weekday smallint NOT NULL,
    opens_at time without time zone DEFAULT '08:00:00'::time without time zone NOT NULL,
    closes_at time without time zone DEFAULT '19:00:00'::time without time zone NOT NULL,
    is_closed boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT business_hours_check CHECK ((is_closed OR (closes_at > opens_at))),
    CONSTRAINT business_hours_weekday_check CHECK (((weekday >= 0) AND (weekday <= 6)))
);

ALTER TABLE ONLY boxik.business_hours FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.cash_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    cash_session_id uuid,
    movement_type text NOT NULL,
    amount_minor bigint NOT NULL,
    reason text NOT NULL,
    status text DEFAULT 'confirmed'::text NOT NULL,
    idempotency_key text NOT NULL,
    void_reason text,
    voided_by uuid,
    voided_at timestamp with time zone,
    recorded_by uuid NOT NULL,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    correction_of_movement_id uuid,
    CONSTRAINT cash_movements_amount_minor_check CHECK ((amount_minor > 0)),
    CONSTRAINT cash_movements_correction_check CHECK ((((correction_of_movement_id IS NULL) AND (cash_session_id IS NOT NULL)) OR ((correction_of_movement_id IS NOT NULL) AND (cash_session_id IS NULL) AND (correction_of_movement_id <> id)))),
    CONSTRAINT cash_movements_movement_type_check CHECK ((movement_type = ANY (ARRAY['deposit'::text, 'withdrawal'::text, 'adjustment_in'::text, 'adjustment_out'::text]))),
    CONSTRAINT cash_movements_reason_check CHECK ((length(TRIM(BOTH FROM reason)) >= 2)),
    CONSTRAINT cash_movements_status_check CHECK ((status = ANY (ARRAY['confirmed'::text, 'voided'::text])))
);

ALTER TABLE ONLY boxik.cash_movements FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.cash_registers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    location_id uuid NOT NULL,
    name text DEFAULT 'Caja principal'::text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT cash_registers_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 2) AND (length(TRIM(BOTH FROM name)) <= 80)))
);

ALTER TABLE ONLY boxik.cash_registers FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.cash_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    cash_register_id uuid NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    opening_float_minor bigint NOT NULL,
    expected_cash_minor bigint,
    counted_cash_minor bigint,
    difference_minor bigint,
    notes text,
    opened_by uuid NOT NULL,
    opened_at timestamp with time zone DEFAULT now() NOT NULL,
    closed_by uuid,
    closed_at timestamp with time zone,
    CONSTRAINT cash_sessions_opening_float_minor_check CHECK ((opening_float_minor >= 0)),
    CONSTRAINT cash_sessions_status_check CHECK ((status = ANY (ARRAY['open'::text, 'closed'::text])))
);

ALTER TABLE ONLY boxik.cash_sessions FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.customer_followups (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    reason text,
    assigned_member_id uuid,
    next_action_at timestamp with time zone,
    opened_by uuid,
    closed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT customer_followups_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'contacted'::text, 'responded'::text, 'converted'::text, 'dismissed'::text])))
);

ALTER TABLE ONLY boxik.customer_followups FORCE ROW LEVEL SECURITY;

CREATE VIEW boxik.customer_stats WITH (security_invoker='true') AS
 WITH pay_agg AS (
         SELECT p.workspace_id,
            COALESCE(p.customer_id, a_1.customer_id) AS customer_id,
            (sum(
                CASE
                    WHEN (p.kind = 'payment'::text) THEN p.amount_minor
                    WHEN (p.kind = 'refund'::text) THEN (- p.amount_minor)
                    ELSE (0)::bigint
                END))::bigint AS net_paid_minor
           FROM (boxik.payments p
             LEFT JOIN boxik.appointments a_1 ON (((a_1.id = p.appointment_id) AND (a_1.workspace_id = p.workspace_id))))
          WHERE ((p.status = 'confirmed'::text) AND (COALESCE(p.customer_id, a_1.customer_id) IS NOT NULL))
          GROUP BY p.workspace_id, COALESCE(p.customer_id, a_1.customer_id)
        )
 SELECT c.workspace_id,
    c.id AS customer_id,
    count(a.id) FILTER (WHERE (a.status = ANY (ARRAY['received'::text, 'in_progress'::text, 'ready'::text, 'delivered'::text]))) AS total_visits,
    count(a.id) FILTER (WHERE (a.status = 'delivered'::text)) AS completed_visits,
    max(COALESCE(a.delivered_at, a.received_at, a.scheduled_start)) FILTER (WHERE (a.status = ANY (ARRAY['received'::text, 'in_progress'::text, 'ready'::text, 'delivered'::text]))) AS last_visit_at,
    (COALESCE(sum(a.total_minor) FILTER (WHERE (a.status = ANY (ARRAY['received'::text, 'in_progress'::text, 'ready'::text, 'delivered'::text]))), (0)::numeric))::bigint AS total_billed_minor,
    COALESCE(max(pa.net_paid_minor), (0)::bigint) AS total_paid_minor
   FROM ((boxik.customers c
     LEFT JOIN boxik.appointments a ON (((a.workspace_id = c.workspace_id) AND (a.customer_id = c.id))))
     LEFT JOIN pay_agg pa ON (((pa.workspace_id = c.workspace_id) AND (pa.customer_id = c.id))))
  GROUP BY c.workspace_id, c.id;

CREATE TABLE boxik.expense_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    name text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT expense_categories_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 2) AND (length(TRIM(BOTH FROM name)) <= 80)))
);

ALTER TABLE ONLY boxik.expense_categories FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.expenses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    cash_session_id uuid,
    payment_method_id uuid NOT NULL,
    expense_category_id uuid NOT NULL,
    amount_minor bigint NOT NULL,
    description text NOT NULL,
    status text DEFAULT 'confirmed'::text NOT NULL,
    idempotency_key text NOT NULL,
    void_reason text,
    voided_by uuid,
    voided_at timestamp with time zone,
    recorded_by uuid NOT NULL,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    correction_of_expense_id uuid,
    CONSTRAINT expenses_amount_minor_check CHECK ((amount_minor > 0)),
    CONSTRAINT expenses_correction_check CHECK (((correction_of_expense_id IS NULL) OR ((cash_session_id IS NULL) AND (correction_of_expense_id <> id)))),
    CONSTRAINT expenses_description_check CHECK ((length(TRIM(BOTH FROM description)) >= 2)),
    CONSTRAINT expenses_status_check CHECK ((status = ANY (ARRAY['confirmed'::text, 'voided'::text])))
);

ALTER TABLE ONLY boxik.expenses FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.features (
    code text NOT NULL,
    name text NOT NULL,
    kind text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT features_kind_check CHECK ((kind = ANY (ARRAY['module'::text, 'limit'::text])))
);

ALTER TABLE ONLY boxik.features FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.followup_activities (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    followup_id uuid NOT NULL,
    activity_type text NOT NULL,
    body text NOT NULL,
    actor_user_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT followup_activities_activity_type_check CHECK ((activity_type = ANY (ARRAY['note'::text, 'whatsapp_link_generated'::text, 'call'::text, 'status_change'::text]))),
    CONSTRAINT followup_activities_body_check CHECK ((length(TRIM(BOTH FROM body)) >= 1))
);

ALTER TABLE ONLY boxik.followup_activities FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.income_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    name text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT income_categories_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 2) AND (length(TRIM(BOTH FROM name)) <= 80)))
);

ALTER TABLE ONLY boxik.income_categories FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.locations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    name text DEFAULT 'Sucursal principal'::text NOT NULL,
    address text,
    phone_e164 text,
    is_default boolean DEFAULT false NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT locations_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 2) AND (length(TRIM(BOTH FROM name)) <= 120))),
    CONSTRAINT locations_phone_e164_check CHECK (((phone_e164 IS NULL) OR (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'::text)))
);

ALTER TABLE ONLY boxik.locations FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.message_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    template_key text NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT message_templates_body_check CHECK ((length(TRIM(BOTH FROM body)) >= 5)),
    CONSTRAINT message_templates_template_key_check CHECK ((template_key ~ '^[a-z0-9_]{2,48}$'::text)),
    CONSTRAINT message_templates_title_check CHECK (((length(TRIM(BOTH FROM title)) >= 2) AND (length(TRIM(BOTH FROM title)) <= 100)))
);

ALTER TABLE ONLY boxik.message_templates FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.organization_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    plan_id uuid NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    starts_at timestamp with time zone DEFAULT now() NOT NULL,
    ends_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT organization_subscriptions_status_check CHECK ((status = ANY (ARRAY['active'::text, 'trialing'::text, 'past_due'::text, 'cancelled'::text, 'expired'::text])))
);

ALTER TABLE ONLY boxik.organization_subscriptions FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.organizations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    display_name text NOT NULL,
    legal_name text,
    tax_id text,
    country_code text DEFAULT 'AR'::text NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    idempotency_key text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT organizations_country_code_check CHECK ((country_code ~ '^[A-Z]{2}$'::text)),
    CONSTRAINT organizations_display_name_check CHECK (((length(TRIM(BOTH FROM display_name)) >= 2) AND (length(TRIM(BOTH FROM display_name)) <= 120))),
    CONSTRAINT organizations_status_check CHECK ((status = ANY (ARRAY['active'::text, 'suspended'::text, 'archived'::text])))
);

ALTER TABLE ONLY boxik.organizations FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.payment_methods (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    affects_cash_drawer boolean DEFAULT false NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payment_methods_code_check CHECK ((code ~ '^[a-z0-9_]{2,32}$'::text)),
    CONSTRAINT payment_methods_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 2) AND (length(TRIM(BOTH FROM name)) <= 60)))
);

ALTER TABLE ONLY boxik.payment_methods FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.permissions (
    code text NOT NULL,
    module_code text NOT NULL,
    description text NOT NULL,
    scope text DEFAULT 'workspace'::text NOT NULL,
    CONSTRAINT permissions_scope_check CHECK ((scope = ANY (ARRAY['workspace'::text, 'assigned'::text])))
);

ALTER TABLE ONLY boxik.permissions FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.plan_features (
    plan_id uuid NOT NULL,
    feature_code text NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    limit_value integer,
    CONSTRAINT plan_features_limit_value_check CHECK (((limit_value IS NULL) OR (limit_value >= 0)))
);

ALTER TABLE ONLY boxik.plan_features FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.plans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY boxik.plans FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.platform_settings (
    key text NOT NULL,
    value jsonb NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY boxik.platform_settings FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.role_permissions (
    role_id uuid NOT NULL,
    permission_code text NOT NULL
);

ALTER TABLE ONLY boxik.role_permissions FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.schedule_exceptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    exception_date date NOT NULL,
    is_closed boolean DEFAULT true NOT NULL,
    opens_at time without time zone,
    closes_at time without time zone,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT schedule_exceptions_check CHECK ((is_closed OR ((opens_at IS NOT NULL) AND (closes_at IS NOT NULL) AND (closes_at > opens_at))))
);

ALTER TABLE ONLY boxik.schedule_exceptions FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.service_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    name text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT service_categories_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 2) AND (length(TRIM(BOTH FROM name)) <= 80)))
);

ALTER TABLE ONLY boxik.service_categories FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.service_price_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    service_id uuid NOT NULL,
    price_minor bigint NOT NULL,
    changed_by uuid,
    changed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT service_price_history_price_minor_check CHECK ((price_minor >= 0))
);

ALTER TABLE ONLY boxik.service_price_history FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.services (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    category_id uuid,
    name text NOT NULL,
    description text,
    price_minor bigint NOT NULL,
    estimated_minutes integer NOT NULL,
    complexity_points numeric(5,2) DEFAULT 1.00 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT services_complexity_points_check CHECK ((complexity_points > (0)::numeric)),
    CONSTRAINT services_estimated_minutes_check CHECK (((estimated_minutes >= 5) AND (estimated_minutes <= 1440))),
    CONSTRAINT services_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 2) AND (length(TRIM(BOTH FROM name)) <= 120))),
    CONSTRAINT services_price_minor_check CHECK ((price_minor >= 0))
);

ALTER TABLE ONLY boxik.services FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.user_profiles (
    id uuid NOT NULL,
    email extensions.citext,
    full_name text DEFAULT ''::text NOT NULL,
    phone_e164 text,
    avatar_path text,
    locale text DEFAULT 'es-AR'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT user_profiles_phone_e164_check CHECK (((phone_e164 IS NULL) OR (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'::text)))
);

ALTER TABLE ONLY boxik.user_profiles FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.workspace_feature_overrides (
    workspace_id uuid NOT NULL,
    feature_code text NOT NULL,
    enabled boolean NOT NULL,
    limit_value integer,
    set_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT workspace_feature_overrides_limit_value_check CHECK (((limit_value IS NULL) OR (limit_value >= 0)))
);

ALTER TABLE ONLY boxik.workspace_feature_overrides FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik.workspace_settings (
    workspace_id uuid NOT NULL,
    slot_minutes integer DEFAULT 15 NOT NULL,
    crm_recent_max_days integer DEFAULT 30 NOT NULL,
    crm_recover_max_days integer DEFAULT 60 NOT NULL,
    crm_inactive_max_days integer DEFAULT 90 NOT NULL,
    allow_walk_ins boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT workspace_settings_check CHECK (((crm_recent_max_days > 0) AND (crm_recent_max_days < crm_recover_max_days) AND (crm_recover_max_days < crm_inactive_max_days))),
    CONSTRAINT workspace_settings_slot_minutes_check CHECK ((slot_minutes = ANY (ARRAY[10, 15, 20, 30, 60])))
);

ALTER TABLE ONLY boxik.workspace_settings FORCE ROW LEVEL SECURITY;

CREATE TABLE boxik_private.audit_action_policies (
    action text NOT NULL,
    category text NOT NULL,
    CONSTRAINT audit_action_policies_category_check CHECK ((category = ANY (ARRAY['operational'::text, 'financial'::text, 'protected'::text])))
);

CREATE TABLE boxik_private.audit_legal_holds (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid,
    reason text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    released_by uuid,
    released_at timestamp with time zone,
    CONSTRAINT audit_legal_holds_reason_check CHECK ((length(TRIM(BOTH FROM reason)) >= 3))
);

CREATE TABLE boxik_private.audit_retention_runs (
    id bigint NOT NULL,
    started_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    finished_at timestamp with time zone,
    source text NOT NULL,
    actor_user_id uuid,
    status text NOT NULL,
    detail text,
    retention_days integer,
    cutoff timestamp with time zone,
    batch_size integer,
    deleted_count integer DEFAULT 0 NOT NULL,
    remaining_count bigint,
    deleted_by_workspace jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT audit_retention_runs_source_check CHECK ((source = ANY (ARRAY['manual'::text, 'schedule'::text]))),
    CONSTRAINT audit_retention_runs_status_check CHECK ((status = ANY (ARRAY['completed'::text, 'skipped'::text, 'failed'::text])))
);

ALTER TABLE boxik_private.audit_retention_runs ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME boxik_private.audit_retention_runs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

INSERT INTO boxik.appointment_transitions (from_status, to_status, required_permission, requires_reason) VALUES ('reserved', 'received', 'appointments.receive', false);
INSERT INTO boxik.appointment_transitions (from_status, to_status, required_permission, requires_reason) VALUES ('reserved', 'cancelled', 'appointments.cancel', true);
INSERT INTO boxik.appointment_transitions (from_status, to_status, required_permission, requires_reason) VALUES ('reserved', 'no_show', 'appointments.cancel', false);
INSERT INTO boxik.appointment_transitions (from_status, to_status, required_permission, requires_reason) VALUES ('received', 'in_progress', 'appointments.work', false);
INSERT INTO boxik.appointment_transitions (from_status, to_status, required_permission, requires_reason) VALUES ('received', 'cancelled', 'appointments.cancel', true);
INSERT INTO boxik.appointment_transitions (from_status, to_status, required_permission, requires_reason) VALUES ('in_progress', 'ready', 'appointments.work', false);
INSERT INTO boxik.appointment_transitions (from_status, to_status, required_permission, requires_reason) VALUES ('in_progress', 'received', 'appointments.update', true);
INSERT INTO boxik.appointment_transitions (from_status, to_status, required_permission, requires_reason) VALUES ('ready', 'delivered', 'appointments.deliver', false);
INSERT INTO boxik.appointment_transitions (from_status, to_status, required_permission, requires_reason) VALUES ('ready', 'in_progress', 'appointments.work', true);
INSERT INTO boxik.appointment_transitions (from_status, to_status, required_permission, requires_reason) VALUES ('cancelled', 'reserved', 'appointments.update', true);
INSERT INTO boxik.appointment_transitions (from_status, to_status, required_permission, requires_reason) VALUES ('no_show', 'reserved', 'appointments.update', true);

INSERT INTO boxik.features (code, name, kind, description, created_at) VALUES ('core', 'Núcleo de plataforma y espacios', 'module', 'Autenticación, espacios, miembros, roles y auditoría', '2026-12-03 14:48:54.214854+00');
INSERT INTO boxik.features (code, name, kind, description, created_at) VALUES ('customers', 'Clientes y vehículos', 'module', 'Gestión de clientes y vehículos asociados', '2026-12-03 14:48:54.214854+00');
INSERT INTO boxik.features (code, name, kind, description, created_at) VALUES ('services', 'Servicios y tarifas', 'module', 'Catálogo de servicios e historial de precios', '2026-12-03 14:48:54.214854+00');
INSERT INTO boxik.features (code, name, kind, description, created_at) VALUES ('agenda', 'Agenda y turnos', 'module', 'Reservas, recepciones y boxes de trabajo', '2026-12-03 14:48:54.214854+00');
INSERT INTO boxik.features (code, name, kind, description, created_at) VALUES ('jobs', 'Empleados y trabajos', 'module', 'Asignación de equipo y vista de trabajos asignados', '2026-12-03 14:48:54.214854+00');
INSERT INTO boxik.features (code, name, kind, description, created_at) VALUES ('finance', 'Caja y finanzas', 'module', 'Sesiones de caja, cobros, egresos y reportes', '2026-12-03 14:48:54.214854+00');
INSERT INTO boxik.features (code, name, kind, description, created_at) VALUES ('crm', 'Seguimiento CRM', 'module', 'Segmentación por última visita y recuperación de clientes', '2026-12-03 14:48:54.214854+00');
INSERT INTO boxik.features (code, name, kind, description, created_at) VALUES ('whatsapp', 'Plantillas y enlaces WhatsApp', 'module', 'Generación segura de enlaces wa.me y plantillas', '2026-12-03 14:48:54.214854+00');
INSERT INTO boxik.features (code, name, kind, description, created_at) VALUES ('max_members', 'Límite de miembros activos', 'limit', 'Cantidad máxima configurable por plan', '2026-12-03 14:48:54.214854+00');
INSERT INTO boxik.features (code, name, kind, description, created_at) VALUES ('max_boxes', 'Límite de boxes operativos', 'limit', 'Cantidad máxima configurable por plan', '2026-12-03 14:48:54.214854+00');

INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('workspace.read', 'core', 'Ver datos básicos del espacio de trabajo', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('workspace.settings.manage', 'core', 'Editar identidad, horarios y preferencias del espacio', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('workspace.ownership.transfer', 'core', 'Transferir la propiedad del espacio', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('members.read', 'core', 'Ver integrantes e invitaciones del espacio', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('members.invite', 'core', 'Invitar nuevos integrantes al espacio', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('members.manage', 'core', 'Modificar roles, suspender o revocar membresías', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('roles.manage', 'core', 'Crear y editar roles personalizados del espacio', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('audit.read', 'core', 'Consultar el registro de auditoría del espacio', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('dashboard.read', 'core', 'Ver indicadores operativos', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('customers.read', 'customers', 'Ver clientes', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('customers.write', 'customers', 'Crear y editar clientes', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('customers.archive', 'customers', 'Archivar clientes', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('customers.anonymize', 'customers', 'Anonimizar clientes por pedido de supresión', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('vehicles.read', 'customers', 'Ver vehículos', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('vehicles.write', 'customers', 'Crear y editar vehículos', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('vehicles.archive', 'customers', 'Archivar vehículos', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('services.read', 'services', 'Ver catálogo de servicios y precios', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('services.manage', 'services', 'Administrar catálogo y precios de servicios', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('agenda.read', 'agenda', 'Ver la agenda completa del lavadero', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('appointments.create', 'agenda', 'Crear turnos y recepciones', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('appointments.update', 'agenda', 'Editar y reprogramar turnos', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('appointments.cancel', 'agenda', 'Cancelar turnos o marcar ausencias', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('appointments.receive', 'agenda', 'Registrar recepción de vehículos', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('appointments.deliver', 'agenda', 'Registrar entrega de vehículos', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('appointments.work', 'agenda', 'Pasar trabajos a EN PROCESO y LISTO', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('availability.manage', 'agenda', 'Administrar boxes, horarios y excepciones', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('employees.read', 'jobs', 'Ver personal operativo', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('employees.manage', 'jobs', 'Administrar personal operativo', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('assignments.manage', 'jobs', 'Asignar y reasignar trabajos al equipo', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('jobs.read_assigned', 'jobs', 'Ver únicamente trabajos asignados propios', 'assigned');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('productivity.read', 'jobs', 'Ver indicadores de productividad por empleado', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('cash.read', 'finance', 'Ver sesiones de caja y movimientos', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('cash.operate', 'finance', 'Abrir y cerrar caja y registrar movimientos internos', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('payments.create', 'finance', 'Registrar cobros', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('payments.void', 'finance', 'Anular cobros con motivo', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('refunds.create', 'finance', 'Registrar devoluciones', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('expenses.manage', 'finance', 'Registrar y anular egresos operativos', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('finance.reports', 'finance', 'Consultar reportes financieros', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('dashboard.finance', 'finance', 'Ver indicadores financieros del panel', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('payment_methods.manage', 'finance', 'Administrar medios de pago', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('crm.read', 'crm', 'Ver segmentación y seguimientos CRM', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('crm.manage', 'crm', 'Gestionar seguimientos y registrar actividades CRM', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('crm.settings.manage', 'crm', 'Configurar umbrales de segmentación CRM', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('whatsapp.use', 'whatsapp', 'Generar enlaces wa.me hacia clientes', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('whatsapp.templates.manage', 'whatsapp', 'Administrar plantillas de mensajes WhatsApp', 'workspace');
INSERT INTO boxik.permissions (code, module_code, description, scope) VALUES ('appointments.schedule_exception', 'agenda', 'Autorizar turnos fuera del horario de atención', 'workspace');

INSERT INTO boxik.plan_features (plan_id, feature_code, enabled, limit_value) VALUES ('65d31ed9-5a03-4025-b94a-218782cdc5ce', 'core', true, NULL);
INSERT INTO boxik.plan_features (plan_id, feature_code, enabled, limit_value) VALUES ('65d31ed9-5a03-4025-b94a-218782cdc5ce', 'customers', true, NULL);
INSERT INTO boxik.plan_features (plan_id, feature_code, enabled, limit_value) VALUES ('65d31ed9-5a03-4025-b94a-218782cdc5ce', 'services', true, NULL);
INSERT INTO boxik.plan_features (plan_id, feature_code, enabled, limit_value) VALUES ('65d31ed9-5a03-4025-b94a-218782cdc5ce', 'agenda', true, NULL);
INSERT INTO boxik.plan_features (plan_id, feature_code, enabled, limit_value) VALUES ('65d31ed9-5a03-4025-b94a-218782cdc5ce', 'jobs', true, NULL);
INSERT INTO boxik.plan_features (plan_id, feature_code, enabled, limit_value) VALUES ('65d31ed9-5a03-4025-b94a-218782cdc5ce', 'finance', true, NULL);
INSERT INTO boxik.plan_features (plan_id, feature_code, enabled, limit_value) VALUES ('65d31ed9-5a03-4025-b94a-218782cdc5ce', 'crm', true, NULL);
INSERT INTO boxik.plan_features (plan_id, feature_code, enabled, limit_value) VALUES ('65d31ed9-5a03-4025-b94a-218782cdc5ce', 'whatsapp', true, NULL);
INSERT INTO boxik.plan_features (plan_id, feature_code, enabled, limit_value) VALUES ('65d31ed9-5a03-4025-b94a-218782cdc5ce', 'max_members', true, NULL);
INSERT INTO boxik.plan_features (plan_id, feature_code, enabled, limit_value) VALUES ('65d31ed9-5a03-4025-b94a-218782cdc5ce', 'max_boxes', true, NULL);

INSERT INTO boxik.plans (id, code, name, is_active, created_at, updated_at) VALUES ('65d31ed9-5a03-4025-b94a-218782cdc5ce', 'base', 'Plan Base', true, '2026-12-03 14:48:54.214854+00', '2026-12-03 14:48:54.214854+00');

INSERT INTO boxik.platform_settings (key, value, updated_by, updated_at) VALUES ('audit_retention', '{"configurable": true, "pii_redaction": true, "purge_enabled": false, "retention_days": 731}', NULL, '2026-12-03 14:48:55.148342+00');

INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'workspace.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'workspace.settings.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'workspace.ownership.transfer');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'members.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'members.invite');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'members.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'roles.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'audit.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'dashboard.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'customers.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'customers.write');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'customers.archive');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'customers.anonymize');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'vehicles.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'vehicles.write');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'vehicles.archive');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'services.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'services.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'agenda.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'appointments.create');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'appointments.update');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'appointments.cancel');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'appointments.receive');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'appointments.deliver');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'appointments.work');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'availability.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'employees.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'employees.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'assignments.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'productivity.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'cash.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'cash.operate');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'payments.create');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'payments.void');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'refunds.create');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'expenses.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'finance.reports');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'dashboard.finance');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'payment_methods.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'crm.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'crm.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'crm.settings.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'whatsapp.use');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'whatsapp.templates.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'workspace.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'workspace.settings.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'members.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'members.invite');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'members.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'audit.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'dashboard.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'customers.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'customers.write');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'customers.archive');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'vehicles.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'vehicles.write');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'vehicles.archive');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'services.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'services.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'agenda.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'appointments.create');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'appointments.update');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'appointments.cancel');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'appointments.receive');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'appointments.deliver');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'appointments.work');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'availability.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'employees.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'employees.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'assignments.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'productivity.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'cash.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'payments.create');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'crm.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'crm.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'crm.settings.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'whatsapp.use');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'whatsapp.templates.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'workspace.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'dashboard.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'customers.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'customers.write');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'vehicles.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'vehicles.write');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'services.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'agenda.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'appointments.create');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'appointments.update');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'appointments.cancel');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'appointments.receive');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'appointments.deliver');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'employees.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'assignments.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'payments.create');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'crm.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'crm.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000003', 'whatsapp.use');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000004', 'workspace.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000004', 'services.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000004', 'appointments.work');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000004', 'jobs.read_assigned');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000005', 'workspace.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000005', 'dashboard.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000005', 'customers.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000005', 'vehicles.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000005', 'services.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000005', 'agenda.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000005', 'employees.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000005', 'cash.read');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000005', 'cash.operate');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000005', 'payments.create');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000005', 'payments.void');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000005', 'refunds.create');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000005', 'expenses.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000005', 'finance.reports');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000005', 'dashboard.finance');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000005', 'payment_methods.manage');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000002', 'appointments.schedule_exception');
INSERT INTO boxik.role_permissions (role_id, permission_code) VALUES ('10000000-0000-4000-8000-000000000001', 'appointments.schedule_exception');

INSERT INTO boxik.roles (id, workspace_id, key, name, description, is_system, created_at, updated_at) VALUES ('10000000-0000-4000-8000-000000000001', NULL, 'owner', 'Propietario', 'Control integral del workspace, miembros, roles, caja y exportación', true, '2026-12-03 14:48:54.214854+00', '2026-12-03 14:48:54.214854+00');
INSERT INTO boxik.roles (id, workspace_id, key, name, description, is_system, created_at, updated_at) VALUES ('10000000-0000-4000-8000-000000000002', NULL, 'admin', 'Administrador', 'Administrador operativo del espacio de trabajo y su equipo', true, '2026-12-03 14:48:54.214854+00', '2026-12-03 14:48:54.214854+00');
INSERT INTO boxik.roles (id, workspace_id, key, name, description, is_system, created_at, updated_at) VALUES ('10000000-0000-4000-8000-000000000003', NULL, 'receptionist', 'Recepción', 'Recepción, clientes, turnos, entrega, CRM y cobro en mostrador', true, '2026-12-03 14:48:54.214854+00', '2026-12-03 14:48:54.214854+00');
INSERT INTO boxik.roles (id, workspace_id, key, name, description, is_system, created_at, updated_at) VALUES ('10000000-0000-4000-8000-000000000004', NULL, 'operator', 'Operador', 'Acceso limitado a trabajos asignados y avance operativo (sin PII comercial)', true, '2026-12-03 14:48:54.214854+00', '2026-12-03 14:48:54.214854+00');
INSERT INTO boxik.roles (id, workspace_id, key, name, description, is_system, created_at, updated_at) VALUES ('10000000-0000-4000-8000-000000000005', NULL, 'finance', 'Finanzas', 'Gestión de caja, cobros, anulaciones, devoluciones y reportes financieros', true, '2026-12-03 14:48:54.214854+00', '2026-12-03 14:48:54.214854+00');

INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('appointment.rescheduled', 'operational');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('appointment.status_changed', 'operational');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('appointment.employee_assigned', 'operational');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('appointment.employee_unassigned', 'operational');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('appointment.off_hours_authorized', 'operational');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('customer.archived', 'operational');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('vehicle.archived', 'operational');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('crm.followup_opened', 'operational');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('crm.followup_rescheduled', 'operational');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('crm.followup_status_changed', 'operational');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('employee.member_linked', 'operational');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('workspace_settings.updated', 'operational');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('workspace.settings_updated', 'operational');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('appointment.created', 'financial');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('appointment.details_updated', 'financial');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('payment.recorded', 'financial');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('payment.refund_recorded', 'financial');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('payment.voided', 'financial');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('payment.correction_recorded', 'financial');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('expense.recorded', 'financial');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('expense.voided', 'financial');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('expense.correction_recorded', 'financial');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('cash_movement.recorded', 'financial');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('cash_movement.voided', 'financial');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('cash_movement.correction_recorded', 'financial');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('cash_session.opened', 'financial');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('cash_session.closed', 'financial');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('customer.anonymized', 'protected');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('vehicle.owner_transferred', 'protected');
INSERT INTO boxik_private.audit_action_policies (action, category) VALUES ('workspace.owner_export', 'protected');

SELECT pg_catalog.setval('boxik.audit_logs_id_seq', 1, false);

SELECT pg_catalog.setval('boxik_private.audit_retention_runs_id_seq', 1, false);

ALTER TABLE ONLY boxik.appointment_assignments
    ADD CONSTRAINT appointment_assignments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.appointment_assignments
    ADD CONSTRAINT appointment_assignments_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.appointment_services
    ADD CONSTRAINT appointment_services_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.appointment_services
    ADD CONSTRAINT appointment_services_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.appointment_status_events
    ADD CONSTRAINT appointment_status_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.appointment_transitions
    ADD CONSTRAINT appointment_transitions_pkey PRIMARY KEY (from_status, to_status);

ALTER TABLE ONLY boxik.appointments
    ADD CONSTRAINT appointments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.appointments
    ADD CONSTRAINT appointments_workspace_id_box_id_tstzrange_excl EXCLUDE USING gist (workspace_id WITH =, box_id WITH =, tstzrange(scheduled_start, scheduled_end, '[)'::text) WITH &&) WHERE (((box_id IS NOT NULL) AND (status = ANY (ARRAY['reserved'::text, 'received'::text, 'in_progress'::text]))));

ALTER TABLE ONLY boxik.appointments
    ADD CONSTRAINT appointments_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.boxes
    ADD CONSTRAINT boxes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.boxes
    ADD CONSTRAINT boxes_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.boxes
    ADD CONSTRAINT boxes_workspace_id_name_key UNIQUE (workspace_id, name);

ALTER TABLE ONLY boxik.business_hours
    ADD CONSTRAINT business_hours_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.business_hours
    ADD CONSTRAINT business_hours_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.business_hours
    ADD CONSTRAINT business_hours_workspace_id_weekday_key UNIQUE (workspace_id, weekday);

ALTER TABLE ONLY boxik.cash_movements
    ADD CONSTRAINT cash_movements_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.cash_movements
    ADD CONSTRAINT cash_movements_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.cash_movements
    ADD CONSTRAINT cash_movements_workspace_id_idempotency_key_key UNIQUE (workspace_id, idempotency_key);

ALTER TABLE ONLY boxik.cash_registers
    ADD CONSTRAINT cash_registers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.cash_registers
    ADD CONSTRAINT cash_registers_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.cash_registers
    ADD CONSTRAINT cash_registers_workspace_id_name_key UNIQUE (workspace_id, name);

ALTER TABLE ONLY boxik.cash_sessions
    ADD CONSTRAINT cash_sessions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.cash_sessions
    ADD CONSTRAINT cash_sessions_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.customer_followups
    ADD CONSTRAINT customer_followups_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.customer_followups
    ADD CONSTRAINT customer_followups_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.customers
    ADD CONSTRAINT customers_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.employees
    ADD CONSTRAINT employees_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.employees
    ADD CONSTRAINT employees_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.expense_categories
    ADD CONSTRAINT expense_categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.expense_categories
    ADD CONSTRAINT expense_categories_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.expense_categories
    ADD CONSTRAINT expense_categories_workspace_id_name_key UNIQUE (workspace_id, name);

ALTER TABLE ONLY boxik.expenses
    ADD CONSTRAINT expenses_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.expenses
    ADD CONSTRAINT expenses_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.expenses
    ADD CONSTRAINT expenses_workspace_id_idempotency_key_key UNIQUE (workspace_id, idempotency_key);

ALTER TABLE ONLY boxik.features
    ADD CONSTRAINT features_pkey PRIMARY KEY (code);

ALTER TABLE ONLY boxik.followup_activities
    ADD CONSTRAINT followup_activities_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.income_categories
    ADD CONSTRAINT income_categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.income_categories
    ADD CONSTRAINT income_categories_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.income_categories
    ADD CONSTRAINT income_categories_workspace_id_name_key UNIQUE (workspace_id, name);

ALTER TABLE ONLY boxik.locations
    ADD CONSTRAINT locations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.locations
    ADD CONSTRAINT locations_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.message_templates
    ADD CONSTRAINT message_templates_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.message_templates
    ADD CONSTRAINT message_templates_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.message_templates
    ADD CONSTRAINT message_templates_workspace_id_template_key_key UNIQUE (workspace_id, template_key);

ALTER TABLE ONLY boxik.organization_subscriptions
    ADD CONSTRAINT organization_subscriptions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.organizations
    ADD CONSTRAINT organizations_idempotency_key_key UNIQUE (idempotency_key);

ALTER TABLE ONLY boxik.organizations
    ADD CONSTRAINT organizations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.payment_methods
    ADD CONSTRAINT payment_methods_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.payment_methods
    ADD CONSTRAINT payment_methods_workspace_id_code_key UNIQUE (workspace_id, code);

ALTER TABLE ONLY boxik.payment_methods
    ADD CONSTRAINT payment_methods_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.payment_methods
    ADD CONSTRAINT payment_methods_workspace_id_name_key UNIQUE (workspace_id, name);

ALTER TABLE ONLY boxik.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.payments
    ADD CONSTRAINT payments_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.payments
    ADD CONSTRAINT payments_workspace_id_idempotency_key_key UNIQUE (workspace_id, idempotency_key);

ALTER TABLE ONLY boxik.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (code);

ALTER TABLE ONLY boxik.plan_features
    ADD CONSTRAINT plan_features_pkey PRIMARY KEY (plan_id, feature_code);

ALTER TABLE ONLY boxik.plans
    ADD CONSTRAINT plans_code_key UNIQUE (code);

ALTER TABLE ONLY boxik.plans
    ADD CONSTRAINT plans_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.platform_admins
    ADD CONSTRAINT platform_admins_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY boxik.platform_settings
    ADD CONSTRAINT platform_settings_pkey PRIMARY KEY (key);

ALTER TABLE ONLY boxik.role_permissions
    ADD CONSTRAINT role_permissions_pkey PRIMARY KEY (role_id, permission_code);

ALTER TABLE ONLY boxik.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.roles
    ADD CONSTRAINT roles_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.schedule_exceptions
    ADD CONSTRAINT schedule_exceptions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.schedule_exceptions
    ADD CONSTRAINT schedule_exceptions_workspace_id_exception_date_key UNIQUE (workspace_id, exception_date);

ALTER TABLE ONLY boxik.schedule_exceptions
    ADD CONSTRAINT schedule_exceptions_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.service_categories
    ADD CONSTRAINT service_categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.service_categories
    ADD CONSTRAINT service_categories_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.service_categories
    ADD CONSTRAINT service_categories_workspace_id_name_key UNIQUE (workspace_id, name);

ALTER TABLE ONLY boxik.service_price_history
    ADD CONSTRAINT service_price_history_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.services
    ADD CONSTRAINT services_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.services
    ADD CONSTRAINT services_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.services
    ADD CONSTRAINT services_workspace_id_name_key UNIQUE (workspace_id, name);

ALTER TABLE ONLY boxik.user_profiles
    ADD CONSTRAINT user_profiles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.vehicles
    ADD CONSTRAINT vehicles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.vehicles
    ADD CONSTRAINT vehicles_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.workspace_feature_overrides
    ADD CONSTRAINT workspace_feature_overrides_pkey PRIMARY KEY (workspace_id, feature_code);

ALTER TABLE ONLY boxik.workspace_invitations
    ADD CONSTRAINT workspace_invitations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.workspace_invitations
    ADD CONSTRAINT workspace_invitations_token_hash_key UNIQUE (token_hash);

ALTER TABLE ONLY boxik.workspace_invitations
    ADD CONSTRAINT workspace_invitations_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.workspace_members
    ADD CONSTRAINT workspace_members_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.workspace_members
    ADD CONSTRAINT workspace_members_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE ONLY boxik.workspace_members
    ADD CONSTRAINT workspace_members_workspace_id_user_id_key UNIQUE (workspace_id, user_id);

ALTER TABLE ONLY boxik.workspace_settings
    ADD CONSTRAINT workspace_settings_pkey PRIMARY KEY (workspace_id);

ALTER TABLE ONLY boxik.workspaces
    ADD CONSTRAINT workspaces_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik.workspaces
    ADD CONSTRAINT workspaces_slug_key UNIQUE (slug);

ALTER TABLE ONLY boxik_private.audit_action_policies
    ADD CONSTRAINT audit_action_policies_pkey PRIMARY KEY (action);

ALTER TABLE ONLY boxik_private.audit_legal_holds
    ADD CONSTRAINT audit_legal_holds_pkey PRIMARY KEY (id);

ALTER TABLE ONLY boxik_private.audit_retention_runs
    ADD CONSTRAINT audit_retention_runs_pkey PRIMARY KEY (id);

CREATE INDEX idx_appointment_services_lookup ON boxik.appointment_services USING btree (workspace_id, appointment_id);

CREATE INDEX idx_appointment_status_events_lookup ON boxik.appointment_status_events USING btree (workspace_id, appointment_id, occurred_at);

CREATE INDEX idx_appointments_ws_customer ON boxik.appointments USING btree (workspace_id, customer_id, scheduled_start DESC);

CREATE INDEX idx_appointments_ws_schedule ON boxik.appointments USING btree (workspace_id, scheduled_start, status);

CREATE INDEX idx_appointments_ws_vehicle ON boxik.appointments USING btree (workspace_id, vehicle_id, scheduled_start DESC);

CREATE UNIQUE INDEX idx_assignments_active_appt ON boxik.appointment_assignments USING btree (workspace_id, appointment_id, employee_id, assignment_role) WHERE ((unassigned_at IS NULL) AND (appointment_service_id IS NULL));

CREATE UNIQUE INDEX idx_assignments_active_service ON boxik.appointment_assignments USING btree (workspace_id, appointment_id, appointment_service_id, employee_id, assignment_role) WHERE ((unassigned_at IS NULL) AND (appointment_service_id IS NOT NULL));

CREATE INDEX idx_assignments_employee_active ON boxik.appointment_assignments USING btree (workspace_id, employee_id, assigned_at DESC) WHERE (unassigned_at IS NULL);

CREATE UNIQUE INDEX idx_assignments_single_receiver_deliverer ON boxik.appointment_assignments USING btree (workspace_id, appointment_id, assignment_role) WHERE ((unassigned_at IS NULL) AND (assignment_role = ANY (ARRAY['receiver'::text, 'deliverer'::text])));

CREATE INDEX idx_audit_logs_created_at ON boxik.audit_logs USING btree (created_at DESC);

CREATE INDEX idx_audit_logs_entity ON boxik.audit_logs USING btree (entity_type, entity_id);

CREATE INDEX idx_audit_logs_ws_created_at ON boxik.audit_logs USING btree (workspace_id, created_at DESC);

CREATE INDEX idx_boxes_ws_sort ON boxik.boxes USING btree (workspace_id, sort_order, name);

CREATE INDEX idx_cash_movements_correction ON boxik.cash_movements USING btree (workspace_id, correction_of_movement_id) WHERE (correction_of_movement_id IS NOT NULL);

CREATE INDEX idx_cash_movements_ws_session ON boxik.cash_movements USING btree (workspace_id, cash_session_id, occurred_at DESC);

CREATE UNIQUE INDEX idx_cash_sessions_one_open ON boxik.cash_sessions USING btree (workspace_id, cash_register_id) WHERE (status = 'open'::text);

CREATE INDEX idx_cash_sessions_ws_opened ON boxik.cash_sessions USING btree (workspace_id, opened_at DESC);

CREATE UNIQUE INDEX idx_customer_followups_one_open ON boxik.customer_followups USING btree (workspace_id, customer_id) WHERE (status = ANY (ARRAY['pending'::text, 'contacted'::text, 'responded'::text]));

CREATE INDEX idx_customer_followups_ws_status ON boxik.customer_followups USING btree (workspace_id, status, updated_at DESC);

CREATE INDEX idx_customers_full_name_trgm ON boxik.customers USING gin (full_name extensions.gin_trgm_ops);

CREATE INDEX idx_customers_ws_archived ON boxik.customers USING btree (workspace_id, archived_at, full_name);

CREATE INDEX idx_customers_ws_phone ON boxik.customers USING btree (workspace_id, phone_e164) WHERE ((phone_e164 IS NOT NULL) AND (archived_at IS NULL));

CREATE INDEX idx_employees_ws_active ON boxik.employees USING btree (workspace_id, is_active, full_name);

CREATE UNIQUE INDEX idx_employees_ws_member_unique ON boxik.employees USING btree (workspace_id, member_id) WHERE (member_id IS NOT NULL);

CREATE INDEX idx_expenses_correction ON boxik.expenses USING btree (workspace_id, correction_of_expense_id) WHERE (correction_of_expense_id IS NOT NULL);

CREATE INDEX idx_expenses_ws_occurred ON boxik.expenses USING btree (workspace_id, occurred_at DESC);

CREATE INDEX idx_followup_activities_lookup ON boxik.followup_activities USING btree (workspace_id, followup_id, created_at);

CREATE UNIQUE INDEX idx_locations_one_default ON boxik.locations USING btree (workspace_id) WHERE (is_default = true);

CREATE UNIQUE INDEX idx_org_subscriptions_one_current ON boxik.organization_subscriptions USING btree (organization_id) WHERE (status = ANY (ARRAY['active'::text, 'trialing'::text]));

CREATE INDEX idx_payments_refund_of ON boxik.payments USING btree (workspace_id, refund_of_payment_id) WHERE (refund_of_payment_id IS NOT NULL);

CREATE INDEX idx_payments_ws_appt ON boxik.payments USING btree (workspace_id, appointment_id) WHERE (appointment_id IS NOT NULL);

CREATE INDEX idx_payments_ws_occurred ON boxik.payments USING btree (workspace_id, occurred_at DESC);

CREATE INDEX idx_payments_ws_session ON boxik.payments USING btree (workspace_id, cash_session_id) WHERE (cash_session_id IS NOT NULL);

CREATE INDEX idx_role_permissions_code ON boxik.role_permissions USING btree (role_id, permission_code);

CREATE UNIQUE INDEX idx_roles_system_key ON boxik.roles USING btree (key) WHERE (workspace_id IS NULL);

CREATE UNIQUE INDEX idx_roles_workspace_key ON boxik.roles USING btree (workspace_id, key) WHERE (workspace_id IS NOT NULL);

CREATE INDEX idx_service_price_history_lookup ON boxik.service_price_history USING btree (workspace_id, service_id, changed_at DESC);

CREATE INDEX idx_services_ws_active ON boxik.services USING btree (workspace_id, is_active, name);

CREATE INDEX idx_vehicles_ws_customer ON boxik.vehicles USING btree (workspace_id, customer_id) WHERE (archived_at IS NULL);

CREATE UNIQUE INDEX idx_vehicles_ws_plate_active ON boxik.vehicles USING btree (workspace_id, plate_normalized) WHERE ((archived_at IS NULL) AND (plate_normalized IS NOT NULL));

CREATE UNIQUE INDEX idx_workspace_invitations_one_pending ON boxik.workspace_invitations USING btree (workspace_id, email) WHERE (status = 'pending'::text);

CREATE INDEX idx_workspace_invitations_ws_status ON boxik.workspace_invitations USING btree (workspace_id, status, expires_at);

CREATE INDEX idx_workspace_members_active_lookup ON boxik.workspace_members USING btree (user_id, workspace_id) WHERE (status = 'active'::text);

CREATE INDEX idx_workspace_members_ws_role ON boxik.workspace_members USING btree (workspace_id, role_id) WHERE (status = 'active'::text);

CREATE INDEX idx_workspaces_organization_id ON boxik.workspaces USING btree (organization_id);

CREATE INDEX idx_workspaces_status ON boxik.workspaces USING btree (status);

CREATE TRIGGER trg_appointment_services_immutable_ws BEFORE UPDATE ON boxik.appointment_services FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_appointment_status_events_immutable BEFORE DELETE OR UPDATE ON boxik.appointment_status_events FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_append_only_mutation();

CREATE TRIGGER trg_appointments_immutable_ws BEFORE UPDATE ON boxik.appointments FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_appointments_lock_boxes BEFORE INSERT OR UPDATE OF box_id, scheduled_start, scheduled_end ON boxik.appointments FOR EACH ROW EXECUTE FUNCTION boxik_private.lock_appointment_boxes();

CREATE TRIGGER trg_appointments_set_updated_at BEFORE UPDATE ON boxik.appointments FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_assignments_immutable_ws BEFORE UPDATE ON boxik.appointment_assignments FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_audit_logs_immutable BEFORE DELETE OR UPDATE ON boxik.audit_logs FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_audit_log_mutation();

CREATE TRIGGER trg_boxes_immutable_ws BEFORE UPDATE ON boxik.boxes FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_boxes_plan_limit BEFORE INSERT OR UPDATE OF is_active ON boxik.boxes FOR EACH ROW EXECUTE FUNCTION boxik_private.enforce_box_limit();

CREATE TRIGGER trg_boxes_set_updated_at BEFORE UPDATE ON boxik.boxes FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_business_hours_immutable_ws BEFORE UPDATE ON boxik.business_hours FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_business_hours_set_updated_at BEFORE UPDATE ON boxik.business_hours FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_cash_movements_financial_mutation BEFORE DELETE OR UPDATE ON boxik.cash_movements FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_financial_mutation();

CREATE TRIGGER trg_cash_movements_immutable_ws BEFORE UPDATE ON boxik.cash_movements FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_cash_movements_open_session BEFORE INSERT ON boxik.cash_movements FOR EACH ROW EXECUTE FUNCTION boxik_private.require_open_cash_session();

CREATE TRIGGER trg_cash_registers_immutable_ws BEFORE UPDATE ON boxik.cash_registers FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_cash_registers_set_updated_at BEFORE UPDATE ON boxik.cash_registers FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_cash_sessions_financial_mutation BEFORE DELETE OR UPDATE ON boxik.cash_sessions FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_financial_mutation();

CREATE TRIGGER trg_cash_sessions_immutable_ws BEFORE UPDATE ON boxik.cash_sessions FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_customer_followups_immutable_ws BEFORE UPDATE ON boxik.customer_followups FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_customer_followups_set_updated_at BEFORE UPDATE ON boxik.customer_followups FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_customers_immutable_ws BEFORE UPDATE ON boxik.customers FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_customers_set_updated_at BEFORE UPDATE ON boxik.customers FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_employees_immutable_ws BEFORE UPDATE ON boxik.employees FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_employees_set_updated_at BEFORE UPDATE ON boxik.employees FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_expense_categories_immutable_ws BEFORE UPDATE ON boxik.expense_categories FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_expense_categories_set_updated_at BEFORE UPDATE ON boxik.expense_categories FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_expenses_financial_mutation BEFORE DELETE OR UPDATE ON boxik.expenses FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_financial_mutation();

CREATE TRIGGER trg_expenses_immutable_ws BEFORE UPDATE ON boxik.expenses FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_expenses_open_session BEFORE INSERT ON boxik.expenses FOR EACH ROW EXECUTE FUNCTION boxik_private.require_open_cash_session();

CREATE TRIGGER trg_followup_activities_immutable BEFORE DELETE OR UPDATE ON boxik.followup_activities FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_append_only_mutation();

CREATE TRIGGER trg_income_categories_immutable_ws BEFORE UPDATE ON boxik.income_categories FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_income_categories_set_updated_at BEFORE UPDATE ON boxik.income_categories FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_locations_cash_register AFTER INSERT ON boxik.locations FOR EACH ROW EXECUTE FUNCTION boxik_private.provision_location_cash_register();

CREATE TRIGGER trg_locations_immutable_ws BEFORE UPDATE ON boxik.locations FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_locations_set_updated_at BEFORE UPDATE ON boxik.locations FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_message_templates_immutable_ws BEFORE UPDATE ON boxik.message_templates FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_message_templates_set_updated_at BEFORE UPDATE ON boxik.message_templates FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_org_subscriptions_set_updated_at BEFORE UPDATE ON boxik.organization_subscriptions FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_organizations_set_updated_at BEFORE UPDATE ON boxik.organizations FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_payment_methods_immutable_ws BEFORE UPDATE ON boxik.payment_methods FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_payment_methods_set_updated_at BEFORE UPDATE ON boxik.payment_methods FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_payments_financial_mutation BEFORE DELETE OR UPDATE ON boxik.payments FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_financial_mutation();

CREATE TRIGGER trg_payments_immutable_ws BEFORE UPDATE ON boxik.payments FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_payments_open_session BEFORE INSERT ON boxik.payments FOR EACH ROW EXECUTE FUNCTION boxik_private.require_open_cash_session();

CREATE TRIGGER trg_plans_set_updated_at BEFORE UPDATE ON boxik.plans FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_platform_settings_set_updated_at BEFORE UPDATE ON boxik.platform_settings FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_role_permissions_protect_system BEFORE DELETE OR UPDATE ON boxik.role_permissions FOR EACH ROW EXECUTE FUNCTION boxik_private.protect_system_role_permissions();

CREATE TRIGGER trg_roles_immutable_ws BEFORE UPDATE ON boxik.roles FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_roles_protect_system BEFORE DELETE OR UPDATE ON boxik.roles FOR EACH ROW EXECUTE FUNCTION boxik_private.protect_system_roles();

CREATE TRIGGER trg_roles_set_updated_at BEFORE UPDATE ON boxik.roles FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_schedule_exceptions_immutable_ws BEFORE UPDATE ON boxik.schedule_exceptions FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_schedule_exceptions_set_updated_at BEFORE UPDATE ON boxik.schedule_exceptions FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_service_categories_immutable_ws BEFORE UPDATE ON boxik.service_categories FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_service_categories_set_updated_at BEFORE UPDATE ON boxik.service_categories FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_service_price_history_immutable BEFORE DELETE OR UPDATE ON boxik.service_price_history FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_append_only_mutation();

CREATE TRIGGER trg_services_immutable_ws BEFORE UPDATE ON boxik.services FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_services_record_price AFTER INSERT OR UPDATE OF price_minor ON boxik.services FOR EACH ROW EXECUTE FUNCTION boxik_private.record_service_price();

CREATE TRIGGER trg_services_set_updated_at BEFORE UPDATE ON boxik.services FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_user_profiles_set_updated_at BEFORE UPDATE ON boxik.user_profiles FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_vehicles_immutable_ws BEFORE UPDATE ON boxik.vehicles FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_vehicles_set_updated_at BEFORE UPDATE ON boxik.vehicles FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_vehicles_sync_plate BEFORE INSERT OR UPDATE OF plate_raw, plate_normalized, plate_format ON boxik.vehicles FOR EACH ROW EXECUTE FUNCTION boxik_private.sync_vehicle_normalized_plate();

CREATE TRIGGER trg_workspace_feature_overrides_immutable_ws BEFORE UPDATE ON boxik.workspace_feature_overrides FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_workspace_feature_overrides_set_updated_at BEFORE UPDATE ON boxik.workspace_feature_overrides FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_workspace_invitations_immutable_ws BEFORE UPDATE ON boxik.workspace_invitations FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_workspace_invitations_role_scope BEFORE INSERT OR UPDATE OF role_id, workspace_id ON boxik.workspace_invitations FOR EACH ROW EXECUTE FUNCTION boxik_private.validate_role_belongs_to_workspace();

CREATE TRIGGER trg_workspace_invitations_set_updated_at BEFORE UPDATE ON boxik.workspace_invitations FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_workspace_members_immutable_ws BEFORE UPDATE ON boxik.workspace_members FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_workspace_members_plan_limit BEFORE INSERT OR UPDATE OF status ON boxik.workspace_members FOR EACH ROW EXECUTE FUNCTION boxik_private.enforce_member_limit();

CREATE TRIGGER trg_workspace_members_role_scope BEFORE INSERT OR UPDATE OF role_id, workspace_id ON boxik.workspace_members FOR EACH ROW EXECUTE FUNCTION boxik_private.validate_role_belongs_to_workspace();

CREATE TRIGGER trg_workspace_members_set_updated_at BEFORE UPDATE ON boxik.workspace_members FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_workspace_settings_audit AFTER UPDATE ON boxik.workspace_settings FOR EACH ROW EXECUTE FUNCTION boxik_private.audit_workspace_settings_change();

CREATE TRIGGER trg_workspace_settings_immutable_ws BEFORE UPDATE ON boxik.workspace_settings FOR EACH ROW EXECUTE FUNCTION boxik_private.prevent_workspace_change();

CREATE TRIGGER trg_workspace_settings_set_updated_at BEFORE UPDATE ON boxik.workspace_settings FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_workspaces_audit_settings AFTER UPDATE ON boxik.workspaces FOR EACH ROW EXECUTE FUNCTION boxik_private.audit_workspace_change();

CREATE TRIGGER trg_workspaces_default_location AFTER INSERT ON boxik.workspaces FOR EACH ROW EXECUTE FUNCTION boxik_private.provision_default_location();

CREATE TRIGGER trg_workspaces_finance_defaults AFTER INSERT ON boxik.workspaces FOR EACH ROW EXECUTE FUNCTION boxik_private.provision_workspace_finance_defaults();

CREATE TRIGGER trg_workspaces_set_updated_at BEFORE UPDATE ON boxik.workspaces FOR EACH ROW EXECUTE FUNCTION boxik_private.set_updated_at();

CREATE TRIGGER trg_workspaces_whatsapp_templates AFTER INSERT ON boxik.workspaces FOR EACH ROW EXECUTE FUNCTION boxik_private.provision_workspace_whatsapp_templates();

ALTER TABLE ONLY boxik.appointment_assignments
    ADD CONSTRAINT appointment_assignments_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.appointment_assignments
    ADD CONSTRAINT appointment_assignments_workspace_id_appointment_id_fkey FOREIGN KEY (workspace_id, appointment_id) REFERENCES boxik.appointments(workspace_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.appointment_assignments
    ADD CONSTRAINT appointment_assignments_workspace_id_appointment_service_i_fkey FOREIGN KEY (workspace_id, appointment_service_id) REFERENCES boxik.appointment_services(workspace_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.appointment_assignments
    ADD CONSTRAINT appointment_assignments_workspace_id_employee_id_fkey FOREIGN KEY (workspace_id, employee_id) REFERENCES boxik.employees(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.appointment_assignments
    ADD CONSTRAINT appointment_assignments_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.appointment_services
    ADD CONSTRAINT appointment_services_workspace_id_appointment_id_fkey FOREIGN KEY (workspace_id, appointment_id) REFERENCES boxik.appointments(workspace_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.appointment_services
    ADD CONSTRAINT appointment_services_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.appointment_services
    ADD CONSTRAINT appointment_services_workspace_id_service_id_fkey FOREIGN KEY (workspace_id, service_id) REFERENCES boxik.services(workspace_id, id) ON DELETE SET NULL (service_id);

ALTER TABLE ONLY boxik.appointment_status_events
    ADD CONSTRAINT appointment_status_events_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.appointment_status_events
    ADD CONSTRAINT appointment_status_events_workspace_id_appointment_id_fkey FOREIGN KEY (workspace_id, appointment_id) REFERENCES boxik.appointments(workspace_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.appointment_status_events
    ADD CONSTRAINT appointment_status_events_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.appointment_transitions
    ADD CONSTRAINT appointment_transitions_required_permission_fkey FOREIGN KEY (required_permission) REFERENCES boxik.permissions(code) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.appointments
    ADD CONSTRAINT appointments_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.appointments
    ADD CONSTRAINT appointments_off_hours_authorized_by_fkey FOREIGN KEY (off_hours_authorized_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.appointments
    ADD CONSTRAINT appointments_workspace_id_box_id_fkey FOREIGN KEY (workspace_id, box_id) REFERENCES boxik.boxes(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.appointments
    ADD CONSTRAINT appointments_workspace_id_customer_id_fkey FOREIGN KEY (workspace_id, customer_id) REFERENCES boxik.customers(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.appointments
    ADD CONSTRAINT appointments_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.appointments
    ADD CONSTRAINT appointments_workspace_id_vehicle_id_fkey FOREIGN KEY (workspace_id, vehicle_id) REFERENCES boxik.vehicles(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.audit_logs
    ADD CONSTRAINT audit_logs_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.audit_logs
    ADD CONSTRAINT audit_logs_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.boxes
    ADD CONSTRAINT boxes_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.boxes
    ADD CONSTRAINT boxes_workspace_id_location_id_fkey FOREIGN KEY (workspace_id, location_id) REFERENCES boxik.locations(workspace_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.business_hours
    ADD CONSTRAINT business_hours_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.cash_movements
    ADD CONSTRAINT cash_movements_correction_fkey FOREIGN KEY (workspace_id, correction_of_movement_id) REFERENCES boxik.cash_movements(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.cash_movements
    ADD CONSTRAINT cash_movements_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.cash_movements
    ADD CONSTRAINT cash_movements_voided_by_fkey FOREIGN KEY (voided_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.cash_movements
    ADD CONSTRAINT cash_movements_workspace_id_cash_session_id_fkey FOREIGN KEY (workspace_id, cash_session_id) REFERENCES boxik.cash_sessions(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.cash_movements
    ADD CONSTRAINT cash_movements_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.cash_registers
    ADD CONSTRAINT cash_registers_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.cash_registers
    ADD CONSTRAINT cash_registers_workspace_id_location_id_fkey FOREIGN KEY (workspace_id, location_id) REFERENCES boxik.locations(workspace_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.cash_sessions
    ADD CONSTRAINT cash_sessions_closed_by_fkey FOREIGN KEY (closed_by) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.cash_sessions
    ADD CONSTRAINT cash_sessions_opened_by_fkey FOREIGN KEY (opened_by) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.cash_sessions
    ADD CONSTRAINT cash_sessions_workspace_id_cash_register_id_fkey FOREIGN KEY (workspace_id, cash_register_id) REFERENCES boxik.cash_registers(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.cash_sessions
    ADD CONSTRAINT cash_sessions_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.customer_followups
    ADD CONSTRAINT customer_followups_opened_by_fkey FOREIGN KEY (opened_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.customer_followups
    ADD CONSTRAINT customer_followups_workspace_id_assigned_member_id_fkey FOREIGN KEY (workspace_id, assigned_member_id) REFERENCES boxik.workspace_members(workspace_id, id) ON DELETE SET NULL (assigned_member_id);

ALTER TABLE ONLY boxik.customer_followups
    ADD CONSTRAINT customer_followups_workspace_id_customer_id_fkey FOREIGN KEY (workspace_id, customer_id) REFERENCES boxik.customers(workspace_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.customer_followups
    ADD CONSTRAINT customer_followups_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.customers
    ADD CONSTRAINT customers_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.customers
    ADD CONSTRAINT customers_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.employees
    ADD CONSTRAINT employees_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.employees
    ADD CONSTRAINT employees_workspace_id_member_id_fkey FOREIGN KEY (workspace_id, member_id) REFERENCES boxik.workspace_members(workspace_id, id) ON DELETE SET NULL (member_id);

ALTER TABLE ONLY boxik.expense_categories
    ADD CONSTRAINT expense_categories_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.expenses
    ADD CONSTRAINT expenses_correction_fkey FOREIGN KEY (workspace_id, correction_of_expense_id) REFERENCES boxik.expenses(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.expenses
    ADD CONSTRAINT expenses_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.expenses
    ADD CONSTRAINT expenses_voided_by_fkey FOREIGN KEY (voided_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.expenses
    ADD CONSTRAINT expenses_workspace_id_cash_session_id_fkey FOREIGN KEY (workspace_id, cash_session_id) REFERENCES boxik.cash_sessions(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.expenses
    ADD CONSTRAINT expenses_workspace_id_expense_category_id_fkey FOREIGN KEY (workspace_id, expense_category_id) REFERENCES boxik.expense_categories(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.expenses
    ADD CONSTRAINT expenses_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.expenses
    ADD CONSTRAINT expenses_workspace_id_payment_method_id_fkey FOREIGN KEY (workspace_id, payment_method_id) REFERENCES boxik.payment_methods(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.followup_activities
    ADD CONSTRAINT followup_activities_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.followup_activities
    ADD CONSTRAINT followup_activities_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.followup_activities
    ADD CONSTRAINT followup_activities_workspace_id_followup_id_fkey FOREIGN KEY (workspace_id, followup_id) REFERENCES boxik.customer_followups(workspace_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.income_categories
    ADD CONSTRAINT income_categories_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.locations
    ADD CONSTRAINT locations_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.message_templates
    ADD CONSTRAINT message_templates_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.organization_subscriptions
    ADD CONSTRAINT organization_subscriptions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES boxik.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.organization_subscriptions
    ADD CONSTRAINT organization_subscriptions_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES boxik.plans(id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.organizations
    ADD CONSTRAINT organizations_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.payment_methods
    ADD CONSTRAINT payment_methods_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.payments
    ADD CONSTRAINT payments_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.payments
    ADD CONSTRAINT payments_refund_of_payment_fkey FOREIGN KEY (workspace_id, refund_of_payment_id) REFERENCES boxik.payments(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.payments
    ADD CONSTRAINT payments_voided_by_fkey FOREIGN KEY (voided_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.payments
    ADD CONSTRAINT payments_workspace_id_appointment_id_fkey FOREIGN KEY (workspace_id, appointment_id) REFERENCES boxik.appointments(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.payments
    ADD CONSTRAINT payments_workspace_id_cash_session_id_fkey FOREIGN KEY (workspace_id, cash_session_id) REFERENCES boxik.cash_sessions(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.payments
    ADD CONSTRAINT payments_workspace_id_customer_id_fkey FOREIGN KEY (workspace_id, customer_id) REFERENCES boxik.customers(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.payments
    ADD CONSTRAINT payments_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.payments
    ADD CONSTRAINT payments_workspace_id_income_category_id_fkey FOREIGN KEY (workspace_id, income_category_id) REFERENCES boxik.income_categories(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.payments
    ADD CONSTRAINT payments_workspace_id_payment_method_id_fkey FOREIGN KEY (workspace_id, payment_method_id) REFERENCES boxik.payment_methods(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.permissions
    ADD CONSTRAINT permissions_module_code_fkey FOREIGN KEY (module_code) REFERENCES boxik.features(code) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.plan_features
    ADD CONSTRAINT plan_features_feature_code_fkey FOREIGN KEY (feature_code) REFERENCES boxik.features(code) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.plan_features
    ADD CONSTRAINT plan_features_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES boxik.plans(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.platform_admins
    ADD CONSTRAINT platform_admins_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.platform_admins
    ADD CONSTRAINT platform_admins_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.platform_settings
    ADD CONSTRAINT platform_settings_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.role_permissions
    ADD CONSTRAINT role_permissions_permission_code_fkey FOREIGN KEY (permission_code) REFERENCES boxik.permissions(code) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.role_permissions
    ADD CONSTRAINT role_permissions_role_id_fkey FOREIGN KEY (role_id) REFERENCES boxik.roles(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.roles
    ADD CONSTRAINT roles_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.schedule_exceptions
    ADD CONSTRAINT schedule_exceptions_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.service_categories
    ADD CONSTRAINT service_categories_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.service_price_history
    ADD CONSTRAINT service_price_history_changed_by_fkey FOREIGN KEY (changed_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.service_price_history
    ADD CONSTRAINT service_price_history_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.service_price_history
    ADD CONSTRAINT service_price_history_workspace_id_service_id_fkey FOREIGN KEY (workspace_id, service_id) REFERENCES boxik.services(workspace_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.services
    ADD CONSTRAINT services_workspace_id_category_id_fkey FOREIGN KEY (workspace_id, category_id) REFERENCES boxik.service_categories(workspace_id, id) ON DELETE SET NULL (category_id);

ALTER TABLE ONLY boxik.services
    ADD CONSTRAINT services_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.user_profiles
    ADD CONSTRAINT user_profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.vehicles
    ADD CONSTRAINT vehicles_workspace_id_customer_id_fkey FOREIGN KEY (workspace_id, customer_id) REFERENCES boxik.customers(workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.vehicles
    ADD CONSTRAINT vehicles_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.workspace_feature_overrides
    ADD CONSTRAINT workspace_feature_overrides_feature_code_fkey FOREIGN KEY (feature_code) REFERENCES boxik.features(code) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.workspace_feature_overrides
    ADD CONSTRAINT workspace_feature_overrides_set_by_fkey FOREIGN KEY (set_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.workspace_feature_overrides
    ADD CONSTRAINT workspace_feature_overrides_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.workspace_invitations
    ADD CONSTRAINT workspace_invitations_accepted_by_fkey FOREIGN KEY (accepted_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.workspace_invitations
    ADD CONSTRAINT workspace_invitations_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.workspace_invitations
    ADD CONSTRAINT workspace_invitations_revoked_by_fkey FOREIGN KEY (revoked_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.workspace_invitations
    ADD CONSTRAINT workspace_invitations_role_id_fkey FOREIGN KEY (role_id) REFERENCES boxik.roles(id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.workspace_invitations
    ADD CONSTRAINT workspace_invitations_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.workspace_members
    ADD CONSTRAINT workspace_members_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.workspace_members
    ADD CONSTRAINT workspace_members_revoked_by_fkey FOREIGN KEY (revoked_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik.workspace_members
    ADD CONSTRAINT workspace_members_role_id_fkey FOREIGN KEY (role_id) REFERENCES boxik.roles(id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik.workspace_members
    ADD CONSTRAINT workspace_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.workspace_members
    ADD CONSTRAINT workspace_members_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.workspace_settings
    ADD CONSTRAINT workspace_settings_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY boxik.workspaces
    ADD CONSTRAINT workspaces_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES boxik.organizations(id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik_private.audit_legal_holds
    ADD CONSTRAINT audit_legal_holds_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik_private.audit_legal_holds
    ADD CONSTRAINT audit_legal_holds_released_by_fkey FOREIGN KEY (released_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY boxik_private.audit_legal_holds
    ADD CONSTRAINT audit_legal_holds_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES boxik.workspaces(id) ON DELETE RESTRICT;

ALTER TABLE ONLY boxik_private.audit_retention_runs
    ADD CONSTRAINT audit_retention_runs_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE boxik.appointment_assignments ENABLE ROW LEVEL SECURITY;

ALTER TABLE boxik.appointment_services ENABLE ROW LEVEL SECURITY;

CREATE POLICY appointment_services_select ON boxik.appointment_services FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('agenda.read'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.appointment_status_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY appointment_status_events_select ON boxik.appointment_status_events FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('agenda.read'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.appointment_transitions ENABLE ROW LEVEL SECURITY;

CREATE POLICY appointment_transitions_select ON boxik.appointment_transitions FOR SELECT TO authenticated USING (true);

ALTER TABLE boxik.appointments ENABLE ROW LEVEL SECURITY;

CREATE POLICY appointments_select ON boxik.appointments FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('agenda.read'::text) AS workspaces_with_permission)));

CREATE POLICY assignments_select_own ON boxik.appointment_assignments FOR SELECT TO authenticated USING (((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('jobs.read_assigned'::text) AS workspaces_with_permission)) AND (EXISTS ( SELECT 1
   FROM (boxik.employees e
     JOIN boxik.workspace_members wm ON ((wm.id = e.member_id)))
  WHERE ((e.id = appointment_assignments.employee_id) AND (e.workspace_id = appointment_assignments.workspace_id) AND (wm.user_id = ( SELECT auth.uid() AS uid)) AND (wm.status = 'active'::text))))));

CREATE POLICY assignments_select_workspace ON boxik.appointment_assignments FOR SELECT TO authenticated USING (((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('agenda.read'::text) AS workspaces_with_permission)) OR (workspace_id IN ( SELECT boxik_private.workspaces_with_permission('employees.read'::text) AS workspaces_with_permission))));

ALTER TABLE boxik.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY audit_logs_select_platform ON boxik.audit_logs FOR SELECT TO authenticated USING ((boxik_private.is_platform_admin() AND (workspace_id IS NULL)));

CREATE POLICY audit_logs_select_workspace ON boxik.audit_logs FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('audit.read'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.boxes ENABLE ROW LEVEL SECURITY;

CREATE POLICY boxes_delete ON boxik.boxes FOR DELETE TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('availability.manage'::text) AS workspaces_with_permission)));

CREATE POLICY boxes_insert ON boxik.boxes FOR INSERT TO authenticated WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('availability.manage'::text) AS workspaces_with_permission)));

CREATE POLICY boxes_select ON boxik.boxes FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('workspace.read'::text) AS workspaces_with_permission)));

CREATE POLICY boxes_update ON boxik.boxes FOR UPDATE TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('availability.manage'::text) AS workspaces_with_permission))) WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('availability.manage'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.business_hours ENABLE ROW LEVEL SECURITY;

CREATE POLICY business_hours_delete ON boxik.business_hours FOR DELETE TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('availability.manage'::text) AS workspaces_with_permission)));

CREATE POLICY business_hours_insert ON boxik.business_hours FOR INSERT TO authenticated WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('availability.manage'::text) AS workspaces_with_permission)));

CREATE POLICY business_hours_select ON boxik.business_hours FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('workspace.read'::text) AS workspaces_with_permission)));

CREATE POLICY business_hours_update ON boxik.business_hours FOR UPDATE TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('availability.manage'::text) AS workspaces_with_permission))) WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('availability.manage'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.cash_movements ENABLE ROW LEVEL SECURITY;

CREATE POLICY cash_movements_select ON boxik.cash_movements FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('cash.read'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.cash_registers ENABLE ROW LEVEL SECURITY;

CREATE POLICY cash_registers_select ON boxik.cash_registers FOR SELECT TO authenticated USING (((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('cash.read'::text) AS workspaces_with_permission)) OR (workspace_id IN ( SELECT boxik_private.workspaces_with_permission('payments.create'::text) AS workspaces_with_permission))));

ALTER TABLE boxik.cash_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY cash_sessions_select ON boxik.cash_sessions FOR SELECT TO authenticated USING (((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('cash.read'::text) AS workspaces_with_permission)) OR (workspace_id IN ( SELECT boxik_private.workspaces_with_permission('payments.create'::text) AS workspaces_with_permission))));

ALTER TABLE boxik.customer_followups ENABLE ROW LEVEL SECURITY;

CREATE POLICY customer_followups_select ON boxik.customer_followups FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('crm.read'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.customers ENABLE ROW LEVEL SECURITY;

CREATE POLICY customers_insert ON boxik.customers FOR INSERT TO authenticated WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('customers.write'::text) AS workspaces_with_permission)));

CREATE POLICY customers_select ON boxik.customers FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('customers.read'::text) AS workspaces_with_permission)));

CREATE POLICY customers_update ON boxik.customers FOR UPDATE TO authenticated USING (((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('customers.write'::text) AS workspaces_with_permission)) AND (anonymized_at IS NULL))) WITH CHECK (((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('customers.write'::text) AS workspaces_with_permission)) AND (anonymized_at IS NULL)));

ALTER TABLE boxik.employees ENABLE ROW LEVEL SECURITY;

CREATE POLICY employees_insert ON boxik.employees FOR INSERT TO authenticated WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('employees.manage'::text) AS workspaces_with_permission)));

CREATE POLICY employees_select ON boxik.employees FOR SELECT TO authenticated USING (((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('employees.read'::text) AS workspaces_with_permission)) OR (EXISTS ( SELECT 1
   FROM boxik.workspace_members wm
  WHERE ((wm.id = employees.member_id) AND (wm.workspace_id = employees.workspace_id) AND (wm.user_id = ( SELECT auth.uid() AS uid)) AND (wm.status = 'active'::text))))));

CREATE POLICY employees_update ON boxik.employees FOR UPDATE TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('employees.manage'::text) AS workspaces_with_permission))) WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('employees.manage'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.expense_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY expense_categories_insert ON boxik.expense_categories FOR INSERT TO authenticated WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('expenses.manage'::text) AS workspaces_with_permission)));

CREATE POLICY expense_categories_select ON boxik.expense_categories FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('cash.read'::text) AS workspaces_with_permission)));

CREATE POLICY expense_categories_update ON boxik.expense_categories FOR UPDATE TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('expenses.manage'::text) AS workspaces_with_permission))) WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('expenses.manage'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.expenses ENABLE ROW LEVEL SECURITY;

CREATE POLICY expenses_select ON boxik.expenses FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('cash.read'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.features ENABLE ROW LEVEL SECURITY;

CREATE POLICY features_select_authenticated ON boxik.features FOR SELECT TO authenticated USING (true);

ALTER TABLE boxik.followup_activities ENABLE ROW LEVEL SECURITY;

CREATE POLICY followup_activities_select ON boxik.followup_activities FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('crm.read'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.income_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY income_categories_insert ON boxik.income_categories FOR INSERT TO authenticated WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('expenses.manage'::text) AS workspaces_with_permission)));

CREATE POLICY income_categories_select ON boxik.income_categories FOR SELECT TO authenticated USING (((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('cash.read'::text) AS workspaces_with_permission)) OR (workspace_id IN ( SELECT boxik_private.workspaces_with_permission('payments.create'::text) AS workspaces_with_permission))));

CREATE POLICY income_categories_update ON boxik.income_categories FOR UPDATE TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('expenses.manage'::text) AS workspaces_with_permission))) WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('expenses.manage'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.locations ENABLE ROW LEVEL SECURITY;

CREATE POLICY locations_select ON boxik.locations FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('workspace.read'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.message_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY message_templates_insert ON boxik.message_templates FOR INSERT TO authenticated WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('whatsapp.templates.manage'::text) AS workspaces_with_permission)));

CREATE POLICY message_templates_select ON boxik.message_templates FOR SELECT TO authenticated USING (((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('whatsapp.use'::text) AS workspaces_with_permission)) OR (workspace_id IN ( SELECT boxik_private.workspaces_with_permission('crm.read'::text) AS workspaces_with_permission))));

CREATE POLICY message_templates_update ON boxik.message_templates FOR UPDATE TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('whatsapp.templates.manage'::text) AS workspaces_with_permission))) WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('whatsapp.templates.manage'::text) AS workspaces_with_permission)));

CREATE POLICY org_subscriptions_select_platform_admin ON boxik.organization_subscriptions FOR SELECT TO authenticated USING (boxik_private.is_platform_admin());

ALTER TABLE boxik.organization_subscriptions ENABLE ROW LEVEL SECURITY;

ALTER TABLE boxik.organizations ENABLE ROW LEVEL SECURITY;

CREATE POLICY organizations_select_platform_admin ON boxik.organizations FOR SELECT TO authenticated USING (boxik_private.is_platform_admin());

ALTER TABLE boxik.payment_methods ENABLE ROW LEVEL SECURITY;

CREATE POLICY payment_methods_insert ON boxik.payment_methods FOR INSERT TO authenticated WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('payment_methods.manage'::text) AS workspaces_with_permission)));

CREATE POLICY payment_methods_select ON boxik.payment_methods FOR SELECT TO authenticated USING (((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('cash.read'::text) AS workspaces_with_permission)) OR (workspace_id IN ( SELECT boxik_private.workspaces_with_permission('payments.create'::text) AS workspaces_with_permission))));

CREATE POLICY payment_methods_update ON boxik.payment_methods FOR UPDATE TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('payment_methods.manage'::text) AS workspaces_with_permission))) WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('payment_methods.manage'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY payments_select ON boxik.payments FOR SELECT TO authenticated USING (((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('cash.read'::text) AS workspaces_with_permission)) OR (workspace_id IN ( SELECT boxik_private.workspaces_with_permission('payments.create'::text) AS workspaces_with_permission))));

ALTER TABLE boxik.permissions ENABLE ROW LEVEL SECURITY;

CREATE POLICY permissions_select_authenticated ON boxik.permissions FOR SELECT TO authenticated USING (true);

ALTER TABLE boxik.plan_features ENABLE ROW LEVEL SECURITY;

CREATE POLICY plan_features_select_platform_admin ON boxik.plan_features FOR SELECT TO authenticated USING (boxik_private.is_platform_admin());

ALTER TABLE boxik.plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY plans_select_platform_admin ON boxik.plans FOR SELECT TO authenticated USING (boxik_private.is_platform_admin());

ALTER TABLE boxik.platform_admins ENABLE ROW LEVEL SECURITY;

CREATE POLICY platform_admins_select ON boxik.platform_admins FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR boxik_private.is_platform_admin()));

ALTER TABLE boxik.platform_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY platform_settings_select_platform_admin ON boxik.platform_settings FOR SELECT TO authenticated USING (boxik_private.is_platform_admin());

ALTER TABLE boxik.role_permissions ENABLE ROW LEVEL SECURITY;

CREATE POLICY role_permissions_select ON boxik.role_permissions FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM boxik.roles r
  WHERE ((r.id = role_permissions.role_id) AND ((r.workspace_id IS NULL) OR boxik_private.is_platform_admin() OR (r.workspace_id IN ( SELECT boxik_private.workspaces_with_permission('workspace.read'::text) AS workspaces_with_permission)))))));

ALTER TABLE boxik.roles ENABLE ROW LEVEL SECURITY;

CREATE POLICY roles_select ON boxik.roles FOR SELECT TO authenticated USING (((workspace_id IS NULL) OR boxik_private.is_platform_admin() OR (workspace_id IN ( SELECT boxik_private.workspaces_with_permission('workspace.read'::text) AS workspaces_with_permission))));

ALTER TABLE boxik.schedule_exceptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY schedule_exceptions_delete ON boxik.schedule_exceptions FOR DELETE TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('availability.manage'::text) AS workspaces_with_permission)));

CREATE POLICY schedule_exceptions_insert ON boxik.schedule_exceptions FOR INSERT TO authenticated WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('availability.manage'::text) AS workspaces_with_permission)));

CREATE POLICY schedule_exceptions_select ON boxik.schedule_exceptions FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('workspace.read'::text) AS workspaces_with_permission)));

CREATE POLICY schedule_exceptions_update ON boxik.schedule_exceptions FOR UPDATE TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('availability.manage'::text) AS workspaces_with_permission))) WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('availability.manage'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.service_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY service_categories_delete ON boxik.service_categories FOR DELETE TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('services.manage'::text) AS workspaces_with_permission)));

CREATE POLICY service_categories_insert ON boxik.service_categories FOR INSERT TO authenticated WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('services.manage'::text) AS workspaces_with_permission)));

CREATE POLICY service_categories_select ON boxik.service_categories FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('services.read'::text) AS workspaces_with_permission)));

CREATE POLICY service_categories_update ON boxik.service_categories FOR UPDATE TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('services.manage'::text) AS workspaces_with_permission))) WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('services.manage'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.service_price_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY service_price_history_select ON boxik.service_price_history FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('services.read'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.services ENABLE ROW LEVEL SECURITY;

CREATE POLICY services_insert ON boxik.services FOR INSERT TO authenticated WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('services.manage'::text) AS workspaces_with_permission)));

CREATE POLICY services_select ON boxik.services FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('services.read'::text) AS workspaces_with_permission)));

CREATE POLICY services_update ON boxik.services FOR UPDATE TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('services.manage'::text) AS workspaces_with_permission))) WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('services.manage'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.user_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_profiles_select_self ON boxik.user_profiles FOR SELECT TO authenticated USING ((id = ( SELECT auth.uid() AS uid)));

CREATE POLICY user_profiles_update_self ON boxik.user_profiles FOR UPDATE TO authenticated USING ((id = ( SELECT auth.uid() AS uid))) WITH CHECK ((id = ( SELECT auth.uid() AS uid)));

ALTER TABLE boxik.vehicles ENABLE ROW LEVEL SECURITY;

CREATE POLICY vehicles_insert ON boxik.vehicles FOR INSERT TO authenticated WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('vehicles.write'::text) AS workspaces_with_permission)));

CREATE POLICY vehicles_select ON boxik.vehicles FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('vehicles.read'::text) AS workspaces_with_permission)));

CREATE POLICY vehicles_update ON boxik.vehicles FOR UPDATE TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('vehicles.write'::text) AS workspaces_with_permission))) WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('vehicles.write'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.workspace_feature_overrides ENABLE ROW LEVEL SECURITY;

CREATE POLICY workspace_feature_overrides_select_platform_admin ON boxik.workspace_feature_overrides FOR SELECT TO authenticated USING (boxik_private.is_platform_admin());

ALTER TABLE boxik.workspace_invitations ENABLE ROW LEVEL SECURITY;

CREATE POLICY workspace_invitations_select ON boxik.workspace_invitations FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('members.read'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.workspace_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY workspace_members_select ON boxik.workspace_members FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR (workspace_id IN ( SELECT boxik_private.workspaces_with_permission('members.read'::text) AS workspaces_with_permission))));

ALTER TABLE boxik.workspace_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY workspace_settings_select ON boxik.workspace_settings FOR SELECT TO authenticated USING ((boxik_private.is_platform_admin() OR (workspace_id IN ( SELECT boxik_private.workspaces_with_permission('workspace.read'::text) AS workspaces_with_permission))));

CREATE POLICY workspace_settings_update ON boxik.workspace_settings FOR UPDATE TO authenticated USING ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('workspace.settings.manage'::text) AS workspaces_with_permission))) WITH CHECK ((workspace_id IN ( SELECT boxik_private.workspaces_with_permission('workspace.settings.manage'::text) AS workspaces_with_permission)));

ALTER TABLE boxik.workspaces ENABLE ROW LEVEL SECURITY;

CREATE POLICY workspaces_select ON boxik.workspaces FOR SELECT TO authenticated USING ((boxik_private.is_platform_admin() OR (id IN ( SELECT boxik_private.workspaces_with_permission('workspace.read'::text) AS workspaces_with_permission))));

CREATE POLICY workspaces_update_settings ON boxik.workspaces FOR UPDATE TO authenticated USING ((id IN ( SELECT boxik_private.workspaces_with_permission('workspace.settings.manage'::text) AS workspaces_with_permission))) WITH CHECK ((id IN ( SELECT boxik_private.workspaces_with_permission('workspace.settings.manage'::text) AS workspaces_with_permission)));

ALTER TABLE boxik_private.audit_action_policies ENABLE ROW LEVEL SECURITY;

ALTER TABLE boxik_private.audit_legal_holds ENABLE ROW LEVEL SECURITY;

ALTER TABLE boxik_private.audit_retention_runs ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA boxik TO anon;
GRANT USAGE ON SCHEMA boxik TO authenticated;
GRANT USAGE ON SCHEMA boxik TO service_role;

GRANT USAGE ON SCHEMA boxik_private TO authenticated;
GRANT USAGE ON SCHEMA boxik_private TO service_role;

REVOKE ALL ON FUNCTION boxik.accept_invitation(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.accept_invitation(p_token text) TO authenticated;
GRANT ALL ON FUNCTION boxik.accept_invitation(p_token text) TO service_role;

GRANT ALL ON TABLE boxik.customers TO service_role;
GRANT SELECT ON TABLE boxik.customers TO authenticated;

GRANT INSERT(workspace_id) ON TABLE boxik.customers TO authenticated;

GRANT INSERT(full_name),UPDATE(full_name) ON TABLE boxik.customers TO authenticated;

GRANT INSERT(phone_raw),UPDATE(phone_raw) ON TABLE boxik.customers TO authenticated;

GRANT INSERT(phone_e164),UPDATE(phone_e164) ON TABLE boxik.customers TO authenticated;

GRANT INSERT(email),UPDATE(email) ON TABLE boxik.customers TO authenticated;

GRANT INSERT(notes),UPDATE(notes) ON TABLE boxik.customers TO authenticated;

GRANT INSERT(created_by) ON TABLE boxik.customers TO authenticated;

REVOKE ALL ON FUNCTION boxik.anonymize_customer(p_customer_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.anonymize_customer(p_customer_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.anonymize_customer(p_customer_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik.archive_customer(p_customer_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.archive_customer(p_customer_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.archive_customer(p_customer_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik_private.validate_plate(p_normalized text, p_format text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik_private.validate_plate(p_normalized text, p_format text) TO authenticated;

GRANT ALL ON TABLE boxik.vehicles TO service_role;
GRANT SELECT ON TABLE boxik.vehicles TO authenticated;

GRANT INSERT(workspace_id) ON TABLE boxik.vehicles TO authenticated;

GRANT INSERT(customer_id) ON TABLE boxik.vehicles TO authenticated;

GRANT INSERT(plate_raw),UPDATE(plate_raw) ON TABLE boxik.vehicles TO authenticated;

GRANT INSERT(plate_format),UPDATE(plate_format) ON TABLE boxik.vehicles TO authenticated;

GRANT INSERT(vehicle_type),UPDATE(vehicle_type) ON TABLE boxik.vehicles TO authenticated;

GRANT INSERT(brand),UPDATE(brand) ON TABLE boxik.vehicles TO authenticated;

GRANT INSERT(model),UPDATE(model) ON TABLE boxik.vehicles TO authenticated;

GRANT INSERT(color),UPDATE(color) ON TABLE boxik.vehicles TO authenticated;

GRANT INSERT(year),UPDATE(year) ON TABLE boxik.vehicles TO authenticated;

GRANT INSERT(notes),UPDATE(notes) ON TABLE boxik.vehicles TO authenticated;

REVOKE ALL ON FUNCTION boxik.archive_vehicle(p_vehicle_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.archive_vehicle(p_vehicle_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.archive_vehicle(p_vehicle_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik.assign_employee(p_appointment_id uuid, p_employee_id uuid, p_role text, p_appointment_service_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.assign_employee(p_appointment_id uuid, p_employee_id uuid, p_role text, p_appointment_service_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.assign_employee(p_appointment_id uuid, p_employee_id uuid, p_role text, p_appointment_service_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik.cancel_appointment(p_appointment_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.cancel_appointment(p_appointment_id uuid, p_reason text) TO authenticated;
GRANT ALL ON FUNCTION boxik.cancel_appointment(p_appointment_id uuid, p_reason text) TO service_role;

GRANT ALL ON TABLE boxik.workspace_members TO service_role;

GRANT SELECT(id) ON TABLE boxik.workspace_members TO authenticated;

GRANT SELECT(workspace_id) ON TABLE boxik.workspace_members TO authenticated;

GRANT SELECT(user_id) ON TABLE boxik.workspace_members TO authenticated;

GRANT SELECT(role_id) ON TABLE boxik.workspace_members TO authenticated;

GRANT SELECT(status) ON TABLE boxik.workspace_members TO authenticated;

GRANT SELECT(invited_by) ON TABLE boxik.workspace_members TO authenticated;

GRANT SELECT(joined_at) ON TABLE boxik.workspace_members TO authenticated;

GRANT SELECT(revoked_at) ON TABLE boxik.workspace_members TO authenticated;

GRANT SELECT(revoked_by) ON TABLE boxik.workspace_members TO authenticated;

GRANT SELECT(created_at) ON TABLE boxik.workspace_members TO authenticated;

GRANT SELECT(updated_at) ON TABLE boxik.workspace_members TO authenticated;

REVOKE ALL ON FUNCTION boxik.change_member_role(p_member_id uuid, p_new_role_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.change_member_role(p_member_id uuid, p_new_role_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.change_member_role(p_member_id uuid, p_new_role_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik.check_availability(p_workspace_id uuid, p_date date, p_duration_minutes integer) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.check_availability(p_workspace_id uuid, p_date date, p_duration_minutes integer) TO authenticated;
GRANT ALL ON FUNCTION boxik.check_availability(p_workspace_id uuid, p_date date, p_duration_minutes integer) TO service_role;

REVOKE ALL ON FUNCTION boxik.close_cash_session(p_cash_session_id uuid, p_counted_cash_minor bigint, p_notes text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.close_cash_session(p_cash_session_id uuid, p_counted_cash_minor bigint, p_notes text) TO authenticated;
GRANT ALL ON FUNCTION boxik.close_cash_session(p_cash_session_id uuid, p_counted_cash_minor bigint, p_notes text) TO service_role;

REVOKE ALL ON FUNCTION boxik.create_appointment(p_workspace_id uuid, p_customer_id uuid, p_vehicle_id uuid, p_box_id uuid, p_scheduled_start timestamp with time zone, p_service_ids uuid[], p_discounts_minor bigint[], p_is_walk_in boolean, p_notes text, p_off_hours_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.create_appointment(p_workspace_id uuid, p_customer_id uuid, p_vehicle_id uuid, p_box_id uuid, p_scheduled_start timestamp with time zone, p_service_ids uuid[], p_discounts_minor bigint[], p_is_walk_in boolean, p_notes text, p_off_hours_reason text) TO authenticated;

GRANT ALL ON TABLE boxik.roles TO service_role;
GRANT SELECT ON TABLE boxik.roles TO authenticated;

REVOKE ALL ON FUNCTION boxik.create_custom_role(p_workspace_id uuid, p_key text, p_name text, p_description text, p_permission_codes text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.create_custom_role(p_workspace_id uuid, p_key text, p_name text, p_description text, p_permission_codes text[]) TO authenticated;
GRANT ALL ON FUNCTION boxik.create_custom_role(p_workspace_id uuid, p_key text, p_name text, p_description text, p_permission_codes text[]) TO service_role;

REVOKE ALL ON FUNCTION boxik.create_invitation(p_workspace_id uuid, p_email text, p_role_id uuid, p_expires_in_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.create_invitation(p_workspace_id uuid, p_email text, p_role_id uuid, p_expires_in_days integer) TO authenticated;
GRANT ALL ON FUNCTION boxik.create_invitation(p_workspace_id uuid, p_email text, p_role_id uuid, p_expires_in_days integer) TO service_role;

REVOKE ALL ON FUNCTION boxik.create_organization_with_workspace(p_org_display_name text, p_workspace_name text, p_workspace_slug text, p_owner_email text, p_idempotency_key text, p_timezone text, p_country_code text, p_currency_code text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.create_organization_with_workspace(p_org_display_name text, p_workspace_name text, p_workspace_slug text, p_owner_email text, p_idempotency_key text, p_timezone text, p_country_code text, p_currency_code text) TO authenticated;
GRANT ALL ON FUNCTION boxik.create_organization_with_workspace(p_org_display_name text, p_workspace_name text, p_workspace_slug text, p_owner_email text, p_idempotency_key text, p_timezone text, p_country_code text, p_currency_code text) TO service_role;

REVOKE ALL ON FUNCTION boxik.crm_loyalty_metrics(p_workspace_id uuid, p_from date, p_to date) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.crm_loyalty_metrics(p_workspace_id uuid, p_from date, p_to date) TO authenticated;
GRANT ALL ON FUNCTION boxik.crm_loyalty_metrics(p_workspace_id uuid, p_from date, p_to date) TO service_role;

REVOKE ALL ON FUNCTION boxik.crm_segmented_customers(p_workspace_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.crm_segmented_customers(p_workspace_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.crm_segmented_customers(p_workspace_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik.dashboard_summary(p_workspace_id uuid, p_period text, p_ref_date date) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.dashboard_summary(p_workspace_id uuid, p_period text, p_ref_date date) TO authenticated;
GRANT ALL ON FUNCTION boxik.dashboard_summary(p_workspace_id uuid, p_period text, p_ref_date date) TO service_role;

REVOKE ALL ON FUNCTION boxik.export_suspended_workspace_data(p_workspace_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.export_suspended_workspace_data(p_workspace_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.export_suspended_workspace_data(p_workspace_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik.finance_inconsistencies(p_workspace_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.finance_inconsistencies(p_workspace_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION boxik.finance_report(p_workspace_id uuid, p_period text, p_ref_date date) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.finance_report(p_workspace_id uuid, p_period text, p_ref_date date) TO authenticated;
GRANT ALL ON FUNCTION boxik.finance_report(p_workspace_id uuid, p_period text, p_ref_date date) TO service_role;

REVOKE ALL ON FUNCTION boxik.get_invitation_preview(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.get_invitation_preview(p_token text) TO anon;
GRANT ALL ON FUNCTION boxik.get_invitation_preview(p_token text) TO authenticated;
GRANT ALL ON FUNCTION boxik.get_invitation_preview(p_token text) TO service_role;

REVOKE ALL ON FUNCTION boxik.get_my_assigned_jobs(p_workspace_id uuid, p_include_completed boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.get_my_assigned_jobs(p_workspace_id uuid, p_include_completed boolean) TO authenticated;
GRANT ALL ON FUNCTION boxik.get_my_assigned_jobs(p_workspace_id uuid, p_include_completed boolean) TO service_role;

REVOKE ALL ON FUNCTION boxik.get_my_permissions(p_workspace_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.get_my_permissions(p_workspace_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.get_my_permissions(p_workspace_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik.get_my_platform_status() FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.get_my_platform_status() TO authenticated;
GRANT ALL ON FUNCTION boxik.get_my_platform_status() TO service_role;

REVOKE ALL ON FUNCTION boxik.get_my_workspaces() FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.get_my_workspaces() TO authenticated;
GRANT ALL ON FUNCTION boxik.get_my_workspaces() TO service_role;

REVOKE ALL ON FUNCTION boxik.get_workspace_status(p_workspace_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.get_workspace_status(p_workspace_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.get_workspace_status(p_workspace_id uuid) TO service_role;

GRANT ALL ON TABLE boxik.platform_admins TO service_role;

GRANT SELECT(user_id) ON TABLE boxik.platform_admins TO authenticated;

GRANT SELECT(granted_by) ON TABLE boxik.platform_admins TO authenticated;

GRANT SELECT(granted_at) ON TABLE boxik.platform_admins TO authenticated;

GRANT SELECT(revoked_at) ON TABLE boxik.platform_admins TO authenticated;

GRANT SELECT(note) ON TABLE boxik.platform_admins TO authenticated;

REVOKE ALL ON FUNCTION boxik.grant_platform_admin(p_user_id uuid, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.grant_platform_admin(p_user_id uuid, p_note text) TO authenticated;
GRANT ALL ON FUNCTION boxik.grant_platform_admin(p_user_id uuid, p_note text) TO service_role;

REVOKE ALL ON FUNCTION boxik.leave_workspace(p_workspace_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.leave_workspace(p_workspace_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.leave_workspace(p_workspace_id uuid) TO service_role;

GRANT ALL ON TABLE boxik.employees TO service_role;
GRANT SELECT ON TABLE boxik.employees TO authenticated;

GRANT INSERT(workspace_id) ON TABLE boxik.employees TO authenticated;

GRANT INSERT(member_id),UPDATE(member_id) ON TABLE boxik.employees TO authenticated;

GRANT INSERT(full_name),UPDATE(full_name) ON TABLE boxik.employees TO authenticated;

GRANT INSERT(phone_e164),UPDATE(phone_e164) ON TABLE boxik.employees TO authenticated;

GRANT INSERT("position"),UPDATE("position") ON TABLE boxik.employees TO authenticated;

GRANT INSERT(is_active),UPDATE(is_active) ON TABLE boxik.employees TO authenticated;

GRANT INSERT(hired_at),UPDATE(hired_at) ON TABLE boxik.employees TO authenticated;

REVOKE ALL ON FUNCTION boxik.link_employee_to_member(p_employee_id uuid, p_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.link_employee_to_member(p_employee_id uuid, p_member_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.link_employee_to_member(p_employee_id uuid, p_member_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik.list_workspace_members(p_workspace_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.list_workspace_members(p_workspace_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.list_workspace_members(p_workspace_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik.log_followup_activity(p_followup_id uuid, p_activity_type text, p_body text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.log_followup_activity(p_followup_id uuid, p_activity_type text, p_body text) TO authenticated;
GRANT ALL ON FUNCTION boxik.log_followup_activity(p_followup_id uuid, p_activity_type text, p_body text) TO service_role;

REVOKE ALL ON FUNCTION boxik.open_cash_session(p_workspace_id uuid, p_cash_register_id uuid, p_opening_float_minor bigint, p_notes text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.open_cash_session(p_workspace_id uuid, p_cash_register_id uuid, p_opening_float_minor bigint, p_notes text) TO authenticated;
GRANT ALL ON FUNCTION boxik.open_cash_session(p_workspace_id uuid, p_cash_register_id uuid, p_opening_float_minor bigint, p_notes text) TO service_role;

REVOKE ALL ON FUNCTION boxik.open_followup(p_workspace_id uuid, p_customer_id uuid, p_reason text, p_next_action_at timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.open_followup(p_workspace_id uuid, p_customer_id uuid, p_reason text, p_next_action_at timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION boxik.open_followup(p_workspace_id uuid, p_customer_id uuid, p_reason text, p_next_action_at timestamp with time zone) TO service_role;

REVOKE ALL ON FUNCTION boxik.platform_assign_plan(p_organization_id uuid, p_plan_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.platform_assign_plan(p_organization_id uuid, p_plan_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.platform_assign_plan(p_organization_id uuid, p_plan_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik.platform_audit_retention_preview() FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.platform_audit_retention_preview() TO authenticated;

REVOKE ALL ON FUNCTION boxik.platform_invite_owner(p_workspace_id uuid, p_email text, p_expires_in_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.platform_invite_owner(p_workspace_id uuid, p_email text, p_expires_in_days integer) TO authenticated;
GRANT ALL ON FUNCTION boxik.platform_invite_owner(p_workspace_id uuid, p_email text, p_expires_in_days integer) TO service_role;

REVOKE ALL ON FUNCTION boxik.platform_list_workspaces() FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.platform_list_workspaces() TO authenticated;
GRANT ALL ON FUNCTION boxik.platform_list_workspaces() TO service_role;

REVOKE ALL ON FUNCTION boxik.platform_metrics() FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.platform_metrics() TO authenticated;
GRANT ALL ON FUNCTION boxik.platform_metrics() TO service_role;

REVOKE ALL ON FUNCTION boxik.platform_operational_summary() FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.platform_operational_summary() TO authenticated;
GRANT ALL ON FUNCTION boxik.platform_operational_summary() TO service_role;

REVOKE ALL ON FUNCTION boxik.platform_release_audit_hold(p_hold_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.platform_release_audit_hold(p_hold_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION boxik.platform_run_audit_retention(p_batch_size integer) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.platform_run_audit_retention(p_batch_size integer) TO authenticated;

REVOKE ALL ON FUNCTION boxik.platform_save_plan(p_code text, p_name text, p_features jsonb, p_is_active boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.platform_save_plan(p_code text, p_name text, p_features jsonb, p_is_active boolean) TO authenticated;
GRANT ALL ON FUNCTION boxik.platform_save_plan(p_code text, p_name text, p_features jsonb, p_is_active boolean) TO service_role;

REVOKE ALL ON FUNCTION boxik.platform_set_audit_hold(p_workspace_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.platform_set_audit_hold(p_workspace_id uuid, p_reason text) TO authenticated;

REVOKE ALL ON FUNCTION boxik.platform_set_audit_purge_enabled(p_enabled boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.platform_set_audit_purge_enabled(p_enabled boolean) TO authenticated;

REVOKE ALL ON FUNCTION boxik.platform_update_audit_retention(p_retention_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.platform_update_audit_retention(p_retention_days integer) TO authenticated;
GRANT ALL ON FUNCTION boxik.platform_update_audit_retention(p_retention_days integer) TO service_role;

REVOKE ALL ON FUNCTION boxik.productivity_by_employee(p_workspace_id uuid, p_from timestamp with time zone, p_to timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.productivity_by_employee(p_workspace_id uuid, p_from timestamp with time zone, p_to timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION boxik.productivity_by_employee(p_workspace_id uuid, p_from timestamp with time zone, p_to timestamp with time zone) TO service_role;

REVOKE ALL ON FUNCTION boxik.reactivate_member(p_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.reactivate_member(p_member_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.reactivate_member(p_member_id uuid) TO service_role;

GRANT ALL ON TABLE boxik.workspaces TO service_role;

GRANT SELECT(id) ON TABLE boxik.workspaces TO authenticated;

GRANT SELECT(organization_id) ON TABLE boxik.workspaces TO authenticated;

GRANT SELECT(name),UPDATE(name) ON TABLE boxik.workspaces TO authenticated;

GRANT SELECT(slug) ON TABLE boxik.workspaces TO authenticated;

GRANT SELECT(status) ON TABLE boxik.workspaces TO authenticated;

GRANT SELECT(timezone),UPDATE(timezone) ON TABLE boxik.workspaces TO authenticated;

GRANT SELECT(country_code) ON TABLE boxik.workspaces TO authenticated;

GRANT SELECT(currency_code) ON TABLE boxik.workspaces TO authenticated;

GRANT SELECT(brand_color),UPDATE(brand_color) ON TABLE boxik.workspaces TO authenticated;

GRANT SELECT(logo_path),UPDATE(logo_path) ON TABLE boxik.workspaces TO authenticated;

GRANT SELECT(contact_phone_e164),UPDATE(contact_phone_e164) ON TABLE boxik.workspaces TO authenticated;

GRANT SELECT(contact_email),UPDATE(contact_email) ON TABLE boxik.workspaces TO authenticated;

GRANT SELECT(address),UPDATE(address) ON TABLE boxik.workspaces TO authenticated;

GRANT SELECT(suspended_at) ON TABLE boxik.workspaces TO authenticated;

GRANT SELECT(suspended_reason) ON TABLE boxik.workspaces TO authenticated;

GRANT SELECT(created_at) ON TABLE boxik.workspaces TO authenticated;

GRANT SELECT(updated_at) ON TABLE boxik.workspaces TO authenticated;

REVOKE ALL ON FUNCTION boxik.reactivate_workspace(p_workspace_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.reactivate_workspace(p_workspace_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.reactivate_workspace(p_workspace_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik.register_cash_movement(p_workspace_id uuid, p_cash_session_id uuid, p_movement_type text, p_amount_minor bigint, p_reason text, p_idempotency_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.register_cash_movement(p_workspace_id uuid, p_cash_session_id uuid, p_movement_type text, p_amount_minor bigint, p_reason text, p_idempotency_key text) TO authenticated;
GRANT ALL ON FUNCTION boxik.register_cash_movement(p_workspace_id uuid, p_cash_session_id uuid, p_movement_type text, p_amount_minor bigint, p_reason text, p_idempotency_key text) TO service_role;

REVOKE ALL ON FUNCTION boxik.register_correction(p_source_type text, p_source_id uuid, p_amount_minor bigint, p_reason text, p_idempotency_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.register_correction(p_source_type text, p_source_id uuid, p_amount_minor bigint, p_reason text, p_idempotency_key text) TO authenticated;

REVOKE ALL ON FUNCTION boxik.register_expense(p_workspace_id uuid, p_expense_category_id uuid, p_payment_method_id uuid, p_amount_minor bigint, p_description text, p_idempotency_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.register_expense(p_workspace_id uuid, p_expense_category_id uuid, p_payment_method_id uuid, p_amount_minor bigint, p_description text, p_idempotency_key text) TO authenticated;
GRANT ALL ON FUNCTION boxik.register_expense(p_workspace_id uuid, p_expense_category_id uuid, p_payment_method_id uuid, p_amount_minor bigint, p_description text, p_idempotency_key text) TO service_role;

REVOKE ALL ON FUNCTION boxik.register_payment(p_workspace_id uuid, p_payment_method_id uuid, p_amount_minor bigint, p_idempotency_key text, p_appointment_id uuid, p_customer_id uuid, p_income_category_id uuid, p_reference text, p_notes text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.register_payment(p_workspace_id uuid, p_payment_method_id uuid, p_amount_minor bigint, p_idempotency_key text, p_appointment_id uuid, p_customer_id uuid, p_income_category_id uuid, p_reference text, p_notes text) TO authenticated;
GRANT ALL ON FUNCTION boxik.register_payment(p_workspace_id uuid, p_payment_method_id uuid, p_amount_minor bigint, p_idempotency_key text, p_appointment_id uuid, p_customer_id uuid, p_income_category_id uuid, p_reference text, p_notes text) TO service_role;

REVOKE ALL ON FUNCTION boxik.register_refund(p_workspace_id uuid, p_payment_method_id uuid, p_amount_minor bigint, p_idempotency_key text, p_appointment_id uuid, p_notes text, p_refund_of_payment_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.register_refund(p_workspace_id uuid, p_payment_method_id uuid, p_amount_minor bigint, p_idempotency_key text, p_appointment_id uuid, p_notes text, p_refund_of_payment_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.register_refund(p_workspace_id uuid, p_payment_method_id uuid, p_amount_minor bigint, p_idempotency_key text, p_appointment_id uuid, p_notes text, p_refund_of_payment_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik.reschedule_appointment(p_appointment_id uuid, p_expected_version integer, p_scheduled_start timestamp with time zone, p_box_id uuid, p_off_hours_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.reschedule_appointment(p_appointment_id uuid, p_expected_version integer, p_scheduled_start timestamp with time zone, p_box_id uuid, p_off_hours_reason text) TO authenticated;

REVOKE ALL ON FUNCTION boxik.revenue_series(p_workspace_id uuid, p_period text, p_ref_date date) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.revenue_series(p_workspace_id uuid, p_period text, p_ref_date date) TO authenticated;
GRANT ALL ON FUNCTION boxik.revenue_series(p_workspace_id uuid, p_period text, p_ref_date date) TO service_role;

GRANT ALL ON TABLE boxik.workspace_invitations TO service_role;

GRANT SELECT(id) ON TABLE boxik.workspace_invitations TO authenticated;

GRANT SELECT(workspace_id) ON TABLE boxik.workspace_invitations TO authenticated;

GRANT SELECT(email) ON TABLE boxik.workspace_invitations TO authenticated;

GRANT SELECT(role_id) ON TABLE boxik.workspace_invitations TO authenticated;

GRANT SELECT(status) ON TABLE boxik.workspace_invitations TO authenticated;

GRANT SELECT(expires_at) ON TABLE boxik.workspace_invitations TO authenticated;

GRANT SELECT(invited_by) ON TABLE boxik.workspace_invitations TO authenticated;

GRANT SELECT(accepted_by) ON TABLE boxik.workspace_invitations TO authenticated;

GRANT SELECT(accepted_at) ON TABLE boxik.workspace_invitations TO authenticated;

GRANT SELECT(revoked_by) ON TABLE boxik.workspace_invitations TO authenticated;

GRANT SELECT(revoked_at) ON TABLE boxik.workspace_invitations TO authenticated;

GRANT SELECT(created_at) ON TABLE boxik.workspace_invitations TO authenticated;

GRANT SELECT(updated_at) ON TABLE boxik.workspace_invitations TO authenticated;

REVOKE ALL ON FUNCTION boxik.revoke_invitation(p_invitation_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.revoke_invitation(p_invitation_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.revoke_invitation(p_invitation_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik.revoke_member(p_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.revoke_member(p_member_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.revoke_member(p_member_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik.revoke_platform_admin(p_user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.revoke_platform_admin(p_user_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.revoke_platform_admin(p_user_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik.set_followup_next_action(p_followup_id uuid, p_next_action_at timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.set_followup_next_action(p_followup_id uuid, p_next_action_at timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION boxik.set_followup_next_action(p_followup_id uuid, p_next_action_at timestamp with time zone) TO service_role;

REVOKE ALL ON FUNCTION boxik.suspend_workspace(p_workspace_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.suspend_workspace(p_workspace_id uuid, p_reason text) TO authenticated;
GRANT ALL ON FUNCTION boxik.suspend_workspace(p_workspace_id uuid, p_reason text) TO service_role;

REVOKE ALL ON FUNCTION boxik.transfer_ownership(p_workspace_id uuid, p_target_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.transfer_ownership(p_workspace_id uuid, p_target_member_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.transfer_ownership(p_workspace_id uuid, p_target_member_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik.transfer_vehicle_owner(p_vehicle_id uuid, p_new_customer_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.transfer_vehicle_owner(p_vehicle_id uuid, p_new_customer_id uuid, p_reason text) TO authenticated;
GRANT ALL ON FUNCTION boxik.transfer_vehicle_owner(p_vehicle_id uuid, p_new_customer_id uuid, p_reason text) TO service_role;

REVOKE ALL ON FUNCTION boxik.transition_appointment(p_appointment_id uuid, p_to_status text, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.transition_appointment(p_appointment_id uuid, p_to_status text, p_reason text) TO authenticated;
GRANT ALL ON FUNCTION boxik.transition_appointment(p_appointment_id uuid, p_to_status text, p_reason text) TO service_role;

REVOKE ALL ON FUNCTION boxik.unassign_employee(p_assignment_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.unassign_employee(p_assignment_id uuid) TO authenticated;
GRANT ALL ON FUNCTION boxik.unassign_employee(p_assignment_id uuid) TO service_role;

REVOKE ALL ON FUNCTION boxik.update_appointment_details(p_appointment_id uuid, p_expected_version integer, p_notes text, p_add_service_ids uuid[], p_remove_item_ids uuid[], p_off_hours_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.update_appointment_details(p_appointment_id uuid, p_expected_version integer, p_notes text, p_add_service_ids uuid[], p_remove_item_ids uuid[], p_off_hours_reason text) TO authenticated;

REVOKE ALL ON FUNCTION boxik.update_custom_role_permissions(p_role_id uuid, p_permission_codes text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.update_custom_role_permissions(p_role_id uuid, p_permission_codes text[]) TO authenticated;
GRANT ALL ON FUNCTION boxik.update_custom_role_permissions(p_role_id uuid, p_permission_codes text[]) TO service_role;

REVOKE ALL ON FUNCTION boxik.update_followup_status(p_followup_id uuid, p_status text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.update_followup_status(p_followup_id uuid, p_status text, p_note text) TO authenticated;
GRANT ALL ON FUNCTION boxik.update_followup_status(p_followup_id uuid, p_status text, p_note text) TO service_role;

REVOKE ALL ON FUNCTION boxik.void_cash_movement(p_movement_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.void_cash_movement(p_movement_id uuid, p_reason text) TO authenticated;
GRANT ALL ON FUNCTION boxik.void_cash_movement(p_movement_id uuid, p_reason text) TO service_role;

REVOKE ALL ON FUNCTION boxik.void_expense(p_expense_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.void_expense(p_expense_id uuid, p_reason text) TO authenticated;
GRANT ALL ON FUNCTION boxik.void_expense(p_expense_id uuid, p_reason text) TO service_role;

REVOKE ALL ON FUNCTION boxik.void_payment(p_payment_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik.void_payment(p_payment_id uuid, p_reason text) TO authenticated;
GRANT ALL ON FUNCTION boxik.void_payment(p_payment_id uuid, p_reason text) TO service_role;

REVOKE ALL ON FUNCTION boxik_private.actor_dominates_member(p_workspace_id uuid, p_target_member_id uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.actor_has_owner_role(p_workspace_id uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.appointment_net_paid(p_workspace_id uuid, p_appointment_id uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.assert_permission(p_workspace_id uuid, p_permission text) FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.assert_platform_admin() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.audit_purge_candidates(p_cutoff timestamp with time zone) FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.audit_workspace_change() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.audit_workspace_settings_change() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.authorize_off_hours(p_workspace_id uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_reason text) FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.business_window(p_workspace_id uuid, p_date date) FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.enforce_box_limit() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.enforce_member_limit() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.feature_enabled(p_workspace_id uuid, p_feature_code text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik_private.feature_enabled(p_workspace_id uuid, p_feature_code text) TO authenticated;

REVOKE ALL ON FUNCTION boxik_private.feature_limit(p_workspace_id uuid, p_feature_code text) FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.handle_new_user() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.has_permission(p_workspace_id uuid, p_permission text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik_private.has_permission(p_workspace_id uuid, p_permission text) TO authenticated;

REVOKE ALL ON FUNCTION boxik_private.insert_invitation_internal(p_workspace_id uuid, p_email text, p_role_id uuid, p_expires_in_days integer, p_invited_by uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.is_platform_admin() FROM PUBLIC;
GRANT ALL ON FUNCTION boxik_private.is_platform_admin() TO authenticated;

REVOKE ALL ON FUNCTION boxik_private.is_platform_admin_record() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.is_within_business_hours(p_workspace_id uuid, p_start timestamp with time zone, p_end timestamp with time zone) FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.lock_active_owners(p_workspace_id uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.lock_appointment_boxes() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.normalize_plate(p_raw text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik_private.normalize_plate(p_raw text) TO authenticated;

REVOKE ALL ON FUNCTION boxik_private.prevent_append_only_mutation() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.prevent_audit_log_mutation() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.prevent_financial_mutation() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.prevent_workspace_change() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.privileged_op(p_relid oid, p_op text) FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.protect_system_role_permissions() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.protect_system_roles() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.provision_default_location() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.provision_location_cash_register() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.provision_workspace_finance_defaults() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.provision_workspace_whatsapp_templates() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.record_off_hours(p_appointment_id uuid, p_reason text, p_operation text) FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.record_service_price() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.redact_audit_json(p_data jsonb) FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.role_permissions_subset_of_actor(p_workspace_id uuid, p_target_role_id uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.run_audit_retention(p_source text, p_batch_size integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.sanitize_audit_json(p_data jsonb) FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.set_updated_at() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.sync_vehicle_normalized_plate() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.validate_role_belongs_to_workspace() FROM PUBLIC;

REVOKE ALL ON FUNCTION boxik_private.workspaces_with_permission(p_permission text) FROM PUBLIC;
GRANT ALL ON FUNCTION boxik_private.workspaces_with_permission(p_permission text) TO authenticated;

REVOKE ALL ON FUNCTION boxik_private.write_audit_log(p_workspace_id uuid, p_actor_user_id uuid, p_actor_is_platform_admin boolean, p_action text, p_entity_type text, p_entity_id text, p_before jsonb, p_after jsonb, p_metadata jsonb) FROM PUBLIC;

GRANT ALL ON TABLE boxik.appointment_assignments TO service_role;
GRANT SELECT ON TABLE boxik.appointment_assignments TO authenticated;

GRANT ALL ON TABLE boxik.appointments TO service_role;
GRANT SELECT ON TABLE boxik.appointments TO authenticated;

GRANT ALL ON TABLE boxik.payments TO service_role;
GRANT SELECT ON TABLE boxik.payments TO authenticated;

GRANT ALL ON TABLE boxik.appointment_balances TO service_role;
GRANT SELECT ON TABLE boxik.appointment_balances TO authenticated;

GRANT ALL ON TABLE boxik.appointment_services TO service_role;
GRANT SELECT ON TABLE boxik.appointment_services TO authenticated;

GRANT ALL ON TABLE boxik.appointment_status_events TO service_role;
GRANT SELECT ON TABLE boxik.appointment_status_events TO authenticated;

GRANT ALL ON TABLE boxik.appointment_transitions TO service_role;
GRANT SELECT ON TABLE boxik.appointment_transitions TO authenticated;

GRANT SELECT,INSERT,REFERENCES,TRIGGER,MAINTAIN ON TABLE boxik.audit_logs TO service_role;
GRANT SELECT ON TABLE boxik.audit_logs TO authenticated;

GRANT ALL ON SEQUENCE boxik.audit_logs_id_seq TO service_role;

GRANT ALL ON TABLE boxik.boxes TO service_role;
GRANT SELECT,DELETE ON TABLE boxik.boxes TO authenticated;

GRANT INSERT(workspace_id) ON TABLE boxik.boxes TO authenticated;

GRANT INSERT(location_id) ON TABLE boxik.boxes TO authenticated;

GRANT INSERT(name),UPDATE(name) ON TABLE boxik.boxes TO authenticated;

GRANT INSERT(sort_order),UPDATE(sort_order) ON TABLE boxik.boxes TO authenticated;

GRANT INSERT(is_active),UPDATE(is_active) ON TABLE boxik.boxes TO authenticated;

GRANT ALL ON TABLE boxik.business_hours TO service_role;
GRANT SELECT,DELETE ON TABLE boxik.business_hours TO authenticated;

GRANT INSERT(workspace_id) ON TABLE boxik.business_hours TO authenticated;

GRANT INSERT(weekday) ON TABLE boxik.business_hours TO authenticated;

GRANT INSERT(opens_at),UPDATE(opens_at) ON TABLE boxik.business_hours TO authenticated;

GRANT INSERT(closes_at),UPDATE(closes_at) ON TABLE boxik.business_hours TO authenticated;

GRANT INSERT(is_closed),UPDATE(is_closed) ON TABLE boxik.business_hours TO authenticated;

GRANT ALL ON TABLE boxik.cash_movements TO service_role;
GRANT SELECT ON TABLE boxik.cash_movements TO authenticated;

GRANT ALL ON TABLE boxik.cash_registers TO service_role;
GRANT SELECT ON TABLE boxik.cash_registers TO authenticated;

GRANT ALL ON TABLE boxik.cash_sessions TO service_role;
GRANT SELECT ON TABLE boxik.cash_sessions TO authenticated;

GRANT ALL ON TABLE boxik.customer_followups TO service_role;
GRANT SELECT ON TABLE boxik.customer_followups TO authenticated;

GRANT ALL ON TABLE boxik.customer_stats TO service_role;
GRANT SELECT ON TABLE boxik.customer_stats TO authenticated;

GRANT ALL ON TABLE boxik.expense_categories TO service_role;
GRANT SELECT ON TABLE boxik.expense_categories TO authenticated;

GRANT INSERT(workspace_id) ON TABLE boxik.expense_categories TO authenticated;

GRANT INSERT(name),UPDATE(name) ON TABLE boxik.expense_categories TO authenticated;

GRANT INSERT(is_active),UPDATE(is_active) ON TABLE boxik.expense_categories TO authenticated;

GRANT ALL ON TABLE boxik.expenses TO service_role;
GRANT SELECT ON TABLE boxik.expenses TO authenticated;

GRANT ALL ON TABLE boxik.features TO service_role;
GRANT SELECT ON TABLE boxik.features TO authenticated;

GRANT ALL ON TABLE boxik.followup_activities TO service_role;
GRANT SELECT ON TABLE boxik.followup_activities TO authenticated;

GRANT ALL ON TABLE boxik.income_categories TO service_role;
GRANT SELECT ON TABLE boxik.income_categories TO authenticated;

GRANT INSERT(workspace_id) ON TABLE boxik.income_categories TO authenticated;

GRANT INSERT(name),UPDATE(name) ON TABLE boxik.income_categories TO authenticated;

GRANT INSERT(is_active),UPDATE(is_active) ON TABLE boxik.income_categories TO authenticated;

GRANT ALL ON TABLE boxik.locations TO service_role;
GRANT SELECT ON TABLE boxik.locations TO authenticated;

GRANT ALL ON TABLE boxik.message_templates TO service_role;
GRANT SELECT ON TABLE boxik.message_templates TO authenticated;

GRANT INSERT(workspace_id) ON TABLE boxik.message_templates TO authenticated;

GRANT INSERT(template_key) ON TABLE boxik.message_templates TO authenticated;

GRANT INSERT(title),UPDATE(title) ON TABLE boxik.message_templates TO authenticated;

GRANT INSERT(body),UPDATE(body) ON TABLE boxik.message_templates TO authenticated;

GRANT INSERT(is_active),UPDATE(is_active) ON TABLE boxik.message_templates TO authenticated;

GRANT ALL ON TABLE boxik.organization_subscriptions TO service_role;
GRANT SELECT ON TABLE boxik.organization_subscriptions TO authenticated;

GRANT ALL ON TABLE boxik.organizations TO service_role;
GRANT SELECT ON TABLE boxik.organizations TO authenticated;

GRANT ALL ON TABLE boxik.payment_methods TO service_role;
GRANT SELECT ON TABLE boxik.payment_methods TO authenticated;

GRANT INSERT(workspace_id) ON TABLE boxik.payment_methods TO authenticated;

GRANT INSERT(code) ON TABLE boxik.payment_methods TO authenticated;

GRANT INSERT(name),UPDATE(name) ON TABLE boxik.payment_methods TO authenticated;

GRANT INSERT(affects_cash_drawer),UPDATE(affects_cash_drawer) ON TABLE boxik.payment_methods TO authenticated;

GRANT INSERT(is_active),UPDATE(is_active) ON TABLE boxik.payment_methods TO authenticated;

GRANT INSERT(sort_order),UPDATE(sort_order) ON TABLE boxik.payment_methods TO authenticated;

GRANT ALL ON TABLE boxik.permissions TO service_role;
GRANT SELECT ON TABLE boxik.permissions TO authenticated;

GRANT ALL ON TABLE boxik.plan_features TO service_role;
GRANT SELECT ON TABLE boxik.plan_features TO authenticated;

GRANT ALL ON TABLE boxik.plans TO service_role;
GRANT SELECT ON TABLE boxik.plans TO authenticated;

GRANT ALL ON TABLE boxik.platform_settings TO service_role;
GRANT SELECT ON TABLE boxik.platform_settings TO authenticated;

GRANT ALL ON TABLE boxik.role_permissions TO service_role;
GRANT SELECT ON TABLE boxik.role_permissions TO authenticated;

GRANT ALL ON TABLE boxik.schedule_exceptions TO service_role;
GRANT SELECT,DELETE ON TABLE boxik.schedule_exceptions TO authenticated;

GRANT INSERT(workspace_id) ON TABLE boxik.schedule_exceptions TO authenticated;

GRANT INSERT(exception_date),UPDATE(exception_date) ON TABLE boxik.schedule_exceptions TO authenticated;

GRANT INSERT(is_closed),UPDATE(is_closed) ON TABLE boxik.schedule_exceptions TO authenticated;

GRANT INSERT(opens_at),UPDATE(opens_at) ON TABLE boxik.schedule_exceptions TO authenticated;

GRANT INSERT(closes_at),UPDATE(closes_at) ON TABLE boxik.schedule_exceptions TO authenticated;

GRANT INSERT(reason),UPDATE(reason) ON TABLE boxik.schedule_exceptions TO authenticated;

GRANT ALL ON TABLE boxik.service_categories TO service_role;
GRANT SELECT,DELETE ON TABLE boxik.service_categories TO authenticated;

GRANT INSERT(workspace_id) ON TABLE boxik.service_categories TO authenticated;

GRANT INSERT(name),UPDATE(name) ON TABLE boxik.service_categories TO authenticated;

GRANT INSERT(sort_order),UPDATE(sort_order) ON TABLE boxik.service_categories TO authenticated;

GRANT INSERT(is_active),UPDATE(is_active) ON TABLE boxik.service_categories TO authenticated;

GRANT ALL ON TABLE boxik.service_price_history TO service_role;
GRANT SELECT ON TABLE boxik.service_price_history TO authenticated;

GRANT ALL ON TABLE boxik.services TO service_role;
GRANT SELECT ON TABLE boxik.services TO authenticated;

GRANT INSERT(workspace_id) ON TABLE boxik.services TO authenticated;

GRANT INSERT(category_id),UPDATE(category_id) ON TABLE boxik.services TO authenticated;

GRANT INSERT(name),UPDATE(name) ON TABLE boxik.services TO authenticated;

GRANT INSERT(description),UPDATE(description) ON TABLE boxik.services TO authenticated;

GRANT INSERT(price_minor),UPDATE(price_minor) ON TABLE boxik.services TO authenticated;

GRANT INSERT(estimated_minutes),UPDATE(estimated_minutes) ON TABLE boxik.services TO authenticated;

GRANT INSERT(complexity_points),UPDATE(complexity_points) ON TABLE boxik.services TO authenticated;

GRANT INSERT(is_active),UPDATE(is_active) ON TABLE boxik.services TO authenticated;

GRANT ALL ON TABLE boxik.user_profiles TO service_role;

GRANT SELECT(id) ON TABLE boxik.user_profiles TO authenticated;

GRANT SELECT(email) ON TABLE boxik.user_profiles TO authenticated;

GRANT SELECT(full_name),UPDATE(full_name) ON TABLE boxik.user_profiles TO authenticated;

GRANT SELECT(phone_e164),UPDATE(phone_e164) ON TABLE boxik.user_profiles TO authenticated;

GRANT SELECT(avatar_path),UPDATE(avatar_path) ON TABLE boxik.user_profiles TO authenticated;

GRANT SELECT(locale),UPDATE(locale) ON TABLE boxik.user_profiles TO authenticated;

GRANT SELECT(created_at) ON TABLE boxik.user_profiles TO authenticated;

GRANT SELECT(updated_at) ON TABLE boxik.user_profiles TO authenticated;

GRANT ALL ON TABLE boxik.workspace_feature_overrides TO service_role;
GRANT SELECT ON TABLE boxik.workspace_feature_overrides TO authenticated;

GRANT ALL ON TABLE boxik.workspace_settings TO service_role;

GRANT SELECT(workspace_id) ON TABLE boxik.workspace_settings TO authenticated;

GRANT SELECT(slot_minutes),UPDATE(slot_minutes) ON TABLE boxik.workspace_settings TO authenticated;

GRANT SELECT(crm_recent_max_days),UPDATE(crm_recent_max_days) ON TABLE boxik.workspace_settings TO authenticated;

GRANT SELECT(crm_recover_max_days),UPDATE(crm_recover_max_days) ON TABLE boxik.workspace_settings TO authenticated;

GRANT SELECT(crm_inactive_max_days),UPDATE(crm_inactive_max_days) ON TABLE boxik.workspace_settings TO authenticated;

GRANT SELECT(allow_walk_ins),UPDATE(allow_walk_ins) ON TABLE boxik.workspace_settings TO authenticated;

GRANT SELECT(created_at) ON TABLE boxik.workspace_settings TO authenticated;

GRANT SELECT(updated_at) ON TABLE boxik.workspace_settings TO authenticated;

--
-- PostgreSQL database dump complete
--

-- Objetos en esquemas compartidos de Supabase
create trigger boxik_on_auth_user_created
  after insert or update of email on auth.users
  for each row execute function boxik_private.handle_new_user();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('boxik-workspace-assets', 'boxik-workspace-assets', false, 2097152,
  array['image/png', 'image/jpeg', 'image/webp']);

create policy boxik_workspace_assets_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'boxik-workspace-assets'
    and (storage.foldername(name))[1] in (
      select w.id::text from boxik_private.workspaces_with_permission('workspace.read') as w(id)
    )
  );
create policy boxik_workspace_assets_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'boxik-workspace-assets'
    and (storage.foldername(name))[1] in (
      select w.id::text from boxik_private.workspaces_with_permission('workspace.settings.manage') as w(id)
    )
  );
create policy boxik_workspace_assets_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'boxik-workspace-assets'
    and (storage.foldername(name))[1] in (
      select w.id::text from boxik_private.workspaces_with_permission('workspace.settings.manage') as w(id)
    )
  )
  with check (
    bucket_id = 'boxik-workspace-assets'
    and (storage.foldername(name))[1] in (
      select w.id::text from boxik_private.workspaces_with_permission('workspace.settings.manage') as w(id)
    )
  );
create policy boxik_workspace_assets_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'boxik-workspace-assets'
    and (storage.foldername(name))[1] in (
      select w.id::text from boxik_private.workspaces_with_permission('workspace.settings.manage') as w(id)
    )
  );

commit;
