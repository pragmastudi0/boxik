export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  boxik: {
    Tables: {
      appointment_assignments: {
        Row: {
          appointment_id: string;
          appointment_service_id: string | null;
          assigned_at: string;
          assigned_by: string | null;
          assignment_role: string;
          employee_id: string;
          id: string;
          unassigned_at: string | null;
          workspace_id: string;
        };
        Insert: {
          appointment_id: string;
          appointment_service_id?: string | null;
          assigned_at?: string;
          assigned_by?: string | null;
          assignment_role?: string;
          employee_id: string;
          id?: string;
          unassigned_at?: string | null;
          workspace_id: string;
        };
        Update: {
          appointment_id?: string;
          appointment_service_id?: string | null;
          assigned_at?: string;
          assigned_by?: string | null;
          assignment_role?: string;
          employee_id?: string;
          id?: string;
          unassigned_at?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "appointment_assignments_workspace_id_appointment_id_fkey";
            columns: ["workspace_id", "appointment_id"];
            isOneToOne: false;
            referencedRelation: "appointment_balances";
            referencedColumns: ["workspace_id", "appointment_id"];
          },
          {
            foreignKeyName: "appointment_assignments_workspace_id_appointment_id_fkey";
            columns: ["workspace_id", "appointment_id"];
            isOneToOne: false;
            referencedRelation: "appointments";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "appointment_assignments_workspace_id_appointment_service_i_fkey";
            columns: ["workspace_id", "appointment_service_id"];
            isOneToOne: false;
            referencedRelation: "appointment_services";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "appointment_assignments_workspace_id_employee_id_fkey";
            columns: ["workspace_id", "employee_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "appointment_assignments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      appointment_intake_requests: {
        Row: {
          appointment_id: string;
          created_at: string;
          created_by: string | null;
          created_customer: boolean;
          created_vehicle: boolean;
          customer_id: string;
          id: string;
          idempotency_key: string;
          vehicle_id: string;
          workspace_id: string;
        };
        Insert: {
          appointment_id: string;
          created_at?: string;
          created_by?: string | null;
          created_customer: boolean;
          created_vehicle: boolean;
          customer_id: string;
          id?: string;
          idempotency_key: string;
          vehicle_id: string;
          workspace_id: string;
        };
        Update: {
          appointment_id?: string;
          created_at?: string;
          created_by?: string | null;
          created_customer?: boolean;
          created_vehicle?: boolean;
          customer_id?: string;
          id?: string;
          idempotency_key?: string;
          vehicle_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "appointment_intake_requests_workspace_id_appointment_id_fkey";
            columns: ["workspace_id", "appointment_id"];
            isOneToOne: false;
            referencedRelation: "appointment_balances";
            referencedColumns: ["workspace_id", "appointment_id"];
          },
          {
            foreignKeyName: "appointment_intake_requests_workspace_id_appointment_id_fkey";
            columns: ["workspace_id", "appointment_id"];
            isOneToOne: false;
            referencedRelation: "appointments";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "appointment_intake_requests_workspace_id_customer_id_fkey";
            columns: ["workspace_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customer_stats";
            referencedColumns: ["workspace_id", "customer_id"];
          },
          {
            foreignKeyName: "appointment_intake_requests_workspace_id_customer_id_fkey";
            columns: ["workspace_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "appointment_intake_requests_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointment_intake_requests_workspace_id_vehicle_id_fkey";
            columns: ["workspace_id", "vehicle_id"];
            isOneToOne: false;
            referencedRelation: "vehicles";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      appointment_services: {
        Row: {
          appointment_id: string;
          complexity_points_snapshot: number;
          created_at: string;
          discount_minor: number;
          estimated_minutes_snapshot: number;
          id: string;
          line_total_minor: number | null;
          service_id: string | null;
          service_name_snapshot: string;
          unit_price_minor: number;
          workspace_id: string;
        };
        Insert: {
          appointment_id: string;
          complexity_points_snapshot?: number;
          created_at?: string;
          discount_minor?: number;
          estimated_minutes_snapshot: number;
          id?: string;
          line_total_minor?: number | null;
          service_id?: string | null;
          service_name_snapshot: string;
          unit_price_minor: number;
          workspace_id: string;
        };
        Update: {
          appointment_id?: string;
          complexity_points_snapshot?: number;
          created_at?: string;
          discount_minor?: number;
          estimated_minutes_snapshot?: number;
          id?: string;
          line_total_minor?: number | null;
          service_id?: string | null;
          service_name_snapshot?: string;
          unit_price_minor?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "appointment_services_workspace_id_appointment_id_fkey";
            columns: ["workspace_id", "appointment_id"];
            isOneToOne: false;
            referencedRelation: "appointment_balances";
            referencedColumns: ["workspace_id", "appointment_id"];
          },
          {
            foreignKeyName: "appointment_services_workspace_id_appointment_id_fkey";
            columns: ["workspace_id", "appointment_id"];
            isOneToOne: false;
            referencedRelation: "appointments";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "appointment_services_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointment_services_workspace_id_service_id_fkey";
            columns: ["workspace_id", "service_id"];
            isOneToOne: false;
            referencedRelation: "services";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      appointment_status_events: {
        Row: {
          actor_user_id: string | null;
          appointment_id: string;
          event_type: string;
          from_status: string | null;
          id: string;
          occurred_at: string;
          payload: Json | null;
          reason: string | null;
          to_status: string;
          workspace_id: string;
        };
        Insert: {
          actor_user_id?: string | null;
          appointment_id: string;
          event_type?: string;
          from_status?: string | null;
          id?: string;
          occurred_at?: string;
          payload?: Json | null;
          reason?: string | null;
          to_status: string;
          workspace_id: string;
        };
        Update: {
          actor_user_id?: string | null;
          appointment_id?: string;
          event_type?: string;
          from_status?: string | null;
          id?: string;
          occurred_at?: string;
          payload?: Json | null;
          reason?: string | null;
          to_status?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "appointment_status_events_workspace_id_appointment_id_fkey";
            columns: ["workspace_id", "appointment_id"];
            isOneToOne: false;
            referencedRelation: "appointment_balances";
            referencedColumns: ["workspace_id", "appointment_id"];
          },
          {
            foreignKeyName: "appointment_status_events_workspace_id_appointment_id_fkey";
            columns: ["workspace_id", "appointment_id"];
            isOneToOne: false;
            referencedRelation: "appointments";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "appointment_status_events_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      appointment_transitions: {
        Row: {
          from_status: string;
          required_permission: string;
          requires_reason: boolean;
          to_status: string;
        };
        Insert: {
          from_status: string;
          required_permission: string;
          requires_reason?: boolean;
          to_status: string;
        };
        Update: {
          from_status?: string;
          required_permission?: string;
          requires_reason?: boolean;
          to_status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "appointment_transitions_required_permission_fkey";
            columns: ["required_permission"];
            isOneToOne: false;
            referencedRelation: "permissions";
            referencedColumns: ["code"];
          },
        ];
      };
      appointments: {
        Row: {
          box_id: string | null;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          created_at: string;
          created_by: string | null;
          customer_id: string;
          delivered_at: string | null;
          id: string;
          is_off_hours: boolean;
          is_walk_in: boolean;
          notes: string | null;
          off_hours_authorized_by: string | null;
          off_hours_reason: string | null;
          ready_at: string | null;
          received_at: string | null;
          scheduled_end: string;
          scheduled_start: string;
          started_at: string | null;
          status: string;
          total_minor: number;
          updated_at: string;
          vehicle_id: string;
          version: number;
          workspace_id: string;
        };
        Insert: {
          box_id?: string | null;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          customer_id: string;
          delivered_at?: string | null;
          id?: string;
          is_off_hours?: boolean;
          is_walk_in?: boolean;
          notes?: string | null;
          off_hours_authorized_by?: string | null;
          off_hours_reason?: string | null;
          ready_at?: string | null;
          received_at?: string | null;
          scheduled_end: string;
          scheduled_start: string;
          started_at?: string | null;
          status?: string;
          total_minor?: number;
          updated_at?: string;
          vehicle_id: string;
          version?: number;
          workspace_id: string;
        };
        Update: {
          box_id?: string | null;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          customer_id?: string;
          delivered_at?: string | null;
          id?: string;
          is_off_hours?: boolean;
          is_walk_in?: boolean;
          notes?: string | null;
          off_hours_authorized_by?: string | null;
          off_hours_reason?: string | null;
          ready_at?: string | null;
          received_at?: string | null;
          scheduled_end?: string;
          scheduled_start?: string;
          started_at?: string | null;
          status?: string;
          total_minor?: number;
          updated_at?: string;
          vehicle_id?: string;
          version?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "appointments_workspace_id_box_id_fkey";
            columns: ["workspace_id", "box_id"];
            isOneToOne: false;
            referencedRelation: "boxes";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "appointments_workspace_id_customer_id_fkey";
            columns: ["workspace_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customer_stats";
            referencedColumns: ["workspace_id", "customer_id"];
          },
          {
            foreignKeyName: "appointments_workspace_id_customer_id_fkey";
            columns: ["workspace_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "appointments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_workspace_id_vehicle_id_fkey";
            columns: ["workspace_id", "vehicle_id"];
            isOneToOne: false;
            referencedRelation: "vehicles";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      audit_logs: {
        Row: {
          action: string;
          actor_is_platform_admin: boolean;
          actor_user_id: string | null;
          after: Json | null;
          before: Json | null;
          created_at: string;
          entity_id: string | null;
          entity_type: string;
          id: number;
          metadata: Json;
          workspace_id: string | null;
        };
        Insert: {
          action: string;
          actor_is_platform_admin?: boolean;
          actor_user_id?: string | null;
          after?: Json | null;
          before?: Json | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type: string;
          id?: never;
          metadata?: Json;
          workspace_id?: string | null;
        };
        Update: {
          action?: string;
          actor_is_platform_admin?: boolean;
          actor_user_id?: string | null;
          after?: Json | null;
          before?: Json | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type?: string;
          id?: never;
          metadata?: Json;
          workspace_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "audit_logs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      boxes: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          location_id: string;
          name: string;
          sort_order: number;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          location_id: string;
          name: string;
          sort_order?: number;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          location_id?: string;
          name?: string;
          sort_order?: number;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "boxes_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "boxes_workspace_id_location_id_fkey";
            columns: ["workspace_id", "location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      business_hours: {
        Row: {
          closes_at: string;
          created_at: string;
          id: string;
          is_closed: boolean;
          opens_at: string;
          updated_at: string;
          weekday: number;
          workspace_id: string;
        };
        Insert: {
          closes_at?: string;
          created_at?: string;
          id?: string;
          is_closed?: boolean;
          opens_at?: string;
          updated_at?: string;
          weekday: number;
          workspace_id: string;
        };
        Update: {
          closes_at?: string;
          created_at?: string;
          id?: string;
          is_closed?: boolean;
          opens_at?: string;
          updated_at?: string;
          weekday?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "business_hours_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      cash_movements: {
        Row: {
          amount_minor: number;
          cash_session_id: string | null;
          correction_of_movement_id: string | null;
          created_at: string;
          id: string;
          idempotency_key: string;
          movement_type: string;
          occurred_at: string;
          reason: string;
          recorded_by: string;
          status: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
          workspace_id: string;
        };
        Insert: {
          amount_minor: number;
          cash_session_id?: string | null;
          correction_of_movement_id?: string | null;
          created_at?: string;
          id?: string;
          idempotency_key: string;
          movement_type: string;
          occurred_at?: string;
          reason: string;
          recorded_by: string;
          status?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
          workspace_id: string;
        };
        Update: {
          amount_minor?: number;
          cash_session_id?: string | null;
          correction_of_movement_id?: string | null;
          created_at?: string;
          id?: string;
          idempotency_key?: string;
          movement_type?: string;
          occurred_at?: string;
          reason?: string;
          recorded_by?: string;
          status?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cash_movements_correction_fkey";
            columns: ["workspace_id", "correction_of_movement_id"];
            isOneToOne: false;
            referencedRelation: "cash_movements";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "cash_movements_workspace_id_cash_session_id_fkey";
            columns: ["workspace_id", "cash_session_id"];
            isOneToOne: false;
            referencedRelation: "cash_sessions";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "cash_movements_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      cash_registers: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          location_id: string;
          name: string;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          location_id: string;
          name?: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          location_id?: string;
          name?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cash_registers_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cash_registers_workspace_id_location_id_fkey";
            columns: ["workspace_id", "location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      cash_sessions: {
        Row: {
          cash_register_id: string;
          closed_at: string | null;
          closed_by: string | null;
          counted_cash_minor: number | null;
          difference_minor: number | null;
          expected_cash_minor: number | null;
          id: string;
          notes: string | null;
          opened_at: string;
          opened_by: string;
          opening_float_minor: number;
          status: string;
          workspace_id: string;
        };
        Insert: {
          cash_register_id: string;
          closed_at?: string | null;
          closed_by?: string | null;
          counted_cash_minor?: number | null;
          difference_minor?: number | null;
          expected_cash_minor?: number | null;
          id?: string;
          notes?: string | null;
          opened_at?: string;
          opened_by: string;
          opening_float_minor: number;
          status?: string;
          workspace_id: string;
        };
        Update: {
          cash_register_id?: string;
          closed_at?: string | null;
          closed_by?: string | null;
          counted_cash_minor?: number | null;
          difference_minor?: number | null;
          expected_cash_minor?: number | null;
          id?: string;
          notes?: string | null;
          opened_at?: string;
          opened_by?: string;
          opening_float_minor?: number;
          status?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cash_sessions_workspace_id_cash_register_id_fkey";
            columns: ["workspace_id", "cash_register_id"];
            isOneToOne: false;
            referencedRelation: "cash_registers";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "cash_sessions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_followups: {
        Row: {
          assigned_member_id: string | null;
          closed_at: string | null;
          created_at: string;
          customer_id: string;
          id: string;
          next_action_at: string | null;
          opened_by: string | null;
          reason: string | null;
          status: string;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          assigned_member_id?: string | null;
          closed_at?: string | null;
          created_at?: string;
          customer_id: string;
          id?: string;
          next_action_at?: string | null;
          opened_by?: string | null;
          reason?: string | null;
          status?: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          assigned_member_id?: string | null;
          closed_at?: string | null;
          created_at?: string;
          customer_id?: string;
          id?: string;
          next_action_at?: string | null;
          opened_by?: string | null;
          reason?: string | null;
          status?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customer_followups_workspace_id_assigned_member_id_fkey";
            columns: ["workspace_id", "assigned_member_id"];
            isOneToOne: false;
            referencedRelation: "workspace_members";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "customer_followups_workspace_id_customer_id_fkey";
            columns: ["workspace_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customer_stats";
            referencedColumns: ["workspace_id", "customer_id"];
          },
          {
            foreignKeyName: "customer_followups_workspace_id_customer_id_fkey";
            columns: ["workspace_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "customer_followups_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      customers: {
        Row: {
          anonymized_at: string | null;
          archived_at: string | null;
          created_at: string;
          created_by: string | null;
          email: string | null;
          full_name: string;
          id: string;
          notes: string | null;
          phone_e164: string | null;
          phone_raw: string | null;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          anonymized_at?: string | null;
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          full_name: string;
          id?: string;
          notes?: string | null;
          phone_e164?: string | null;
          phone_raw?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          anonymized_at?: string | null;
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          full_name?: string;
          id?: string;
          notes?: string | null;
          phone_e164?: string | null;
          phone_raw?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customers_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      employees: {
        Row: {
          created_at: string;
          full_name: string;
          hired_at: string | null;
          id: string;
          is_active: boolean;
          member_id: string | null;
          phone_e164: string | null;
          position: string | null;
          role_id: string;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          created_at?: string;
          full_name: string;
          hired_at?: string | null;
          id?: string;
          is_active?: boolean;
          member_id?: string | null;
          phone_e164?: string | null;
          position?: string | null;
          role_id?: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          full_name?: string;
          hired_at?: string | null;
          id?: string;
          is_active?: boolean;
          member_id?: string | null;
          phone_e164?: string | null;
          position?: string | null;
          role_id?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "employees_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "employees_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "employees_workspace_id_member_id_fkey";
            columns: ["workspace_id", "member_id"];
            isOneToOne: false;
            referencedRelation: "workspace_members";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      expense_categories: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "expense_categories_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      expenses: {
        Row: {
          amount_minor: number;
          cash_session_id: string | null;
          correction_of_expense_id: string | null;
          created_at: string;
          description: string;
          expense_category_id: string;
          id: string;
          idempotency_key: string;
          occurred_at: string;
          payment_method_id: string;
          recorded_by: string;
          status: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
          workspace_id: string;
        };
        Insert: {
          amount_minor: number;
          cash_session_id?: string | null;
          correction_of_expense_id?: string | null;
          created_at?: string;
          description: string;
          expense_category_id: string;
          id?: string;
          idempotency_key: string;
          occurred_at?: string;
          payment_method_id: string;
          recorded_by: string;
          status?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
          workspace_id: string;
        };
        Update: {
          amount_minor?: number;
          cash_session_id?: string | null;
          correction_of_expense_id?: string | null;
          created_at?: string;
          description?: string;
          expense_category_id?: string;
          id?: string;
          idempotency_key?: string;
          occurred_at?: string;
          payment_method_id?: string;
          recorded_by?: string;
          status?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "expenses_correction_fkey";
            columns: ["workspace_id", "correction_of_expense_id"];
            isOneToOne: false;
            referencedRelation: "expenses";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "expenses_workspace_id_cash_session_id_fkey";
            columns: ["workspace_id", "cash_session_id"];
            isOneToOne: false;
            referencedRelation: "cash_sessions";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "expenses_workspace_id_expense_category_id_fkey";
            columns: ["workspace_id", "expense_category_id"];
            isOneToOne: false;
            referencedRelation: "expense_categories";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "expenses_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expenses_workspace_id_payment_method_id_fkey";
            columns: ["workspace_id", "payment_method_id"];
            isOneToOne: false;
            referencedRelation: "payment_methods";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      features: {
        Row: {
          code: string;
          created_at: string;
          description: string;
          kind: string;
          name: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          description?: string;
          kind: string;
          name: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          description?: string;
          kind?: string;
          name?: string;
        };
        Relationships: [];
      };
      followup_activities: {
        Row: {
          activity_type: string;
          actor_user_id: string | null;
          body: string;
          created_at: string;
          followup_id: string;
          id: string;
          workspace_id: string;
        };
        Insert: {
          activity_type: string;
          actor_user_id?: string | null;
          body: string;
          created_at?: string;
          followup_id: string;
          id?: string;
          workspace_id: string;
        };
        Update: {
          activity_type?: string;
          actor_user_id?: string | null;
          body?: string;
          created_at?: string;
          followup_id?: string;
          id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "followup_activities_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "followup_activities_workspace_id_followup_id_fkey";
            columns: ["workspace_id", "followup_id"];
            isOneToOne: false;
            referencedRelation: "customer_followups";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      income_categories: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "income_categories_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      locations: {
        Row: {
          address: string | null;
          created_at: string;
          id: string;
          is_active: boolean;
          is_default: boolean;
          name: string;
          phone_e164: string | null;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          address?: string | null;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          is_default?: boolean;
          name?: string;
          phone_e164?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          address?: string | null;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          is_default?: boolean;
          name?: string;
          phone_e164?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "locations_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      message_templates: {
        Row: {
          body: string;
          created_at: string;
          id: string;
          is_active: boolean;
          template_key: string;
          title: string;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          body: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          template_key: string;
          title: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          template_key?: string;
          title?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "message_templates_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      onboarding_progress: {
        Row: {
          collapsed: boolean;
          completed_at: string | null;
          created_at: string;
          id: string;
          last_step_id: string | null;
          last_step_index: number;
          skipped_at: string | null;
          started_at: string | null;
          status: string;
          tour_id: string;
          tour_version: number;
          updated_at: string;
          user_id: string;
          workspace_id: string | null;
        };
        Insert: {
          collapsed?: boolean;
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          last_step_id?: string | null;
          last_step_index?: number;
          skipped_at?: string | null;
          started_at?: string | null;
          status: string;
          tour_id: string;
          tour_version: number;
          updated_at?: string;
          user_id: string;
          workspace_id?: string | null;
        };
        Update: {
          collapsed?: boolean;
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          last_step_id?: string | null;
          last_step_index?: number;
          skipped_at?: string | null;
          started_at?: string | null;
          status?: string;
          tour_id?: string;
          tour_version?: number;
          updated_at?: string;
          user_id?: string;
          workspace_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "onboarding_progress_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_subscriptions: {
        Row: {
          created_at: string;
          ends_at: string | null;
          id: string;
          organization_id: string;
          plan_id: string;
          starts_at: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          ends_at?: string | null;
          id?: string;
          organization_id: string;
          plan_id: string;
          starts_at?: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          ends_at?: string | null;
          id?: string;
          organization_id?: string;
          plan_id?: string;
          starts_at?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_subscriptions_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_subscriptions_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
        ];
      };
      organizations: {
        Row: {
          country_code: string;
          created_at: string;
          created_by: string | null;
          display_name: string;
          id: string;
          idempotency_key: string | null;
          legal_name: string | null;
          status: string;
          tax_id: string | null;
          updated_at: string;
        };
        Insert: {
          country_code?: string;
          created_at?: string;
          created_by?: string | null;
          display_name: string;
          id?: string;
          idempotency_key?: string | null;
          legal_name?: string | null;
          status?: string;
          tax_id?: string | null;
          updated_at?: string;
        };
        Update: {
          country_code?: string;
          created_at?: string;
          created_by?: string | null;
          display_name?: string;
          id?: string;
          idempotency_key?: string | null;
          legal_name?: string | null;
          status?: string;
          tax_id?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      payment_methods: {
        Row: {
          affects_cash_drawer: boolean;
          code: string;
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          sort_order: number;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          affects_cash_drawer?: boolean;
          code: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          sort_order?: number;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          affects_cash_drawer?: boolean;
          code?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          sort_order?: number;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_methods_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      payments: {
        Row: {
          amount_minor: number;
          appointment_id: string | null;
          cash_session_id: string | null;
          created_at: string;
          customer_id: string | null;
          id: string;
          idempotency_key: string;
          income_category_id: string | null;
          is_correction: boolean;
          kind: string;
          notes: string | null;
          occurred_at: string;
          payment_method_id: string;
          recorded_by: string;
          reference: string | null;
          refund_of_payment_id: string | null;
          status: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
          workspace_id: string;
        };
        Insert: {
          amount_minor: number;
          appointment_id?: string | null;
          cash_session_id?: string | null;
          created_at?: string;
          customer_id?: string | null;
          id?: string;
          idempotency_key: string;
          income_category_id?: string | null;
          is_correction?: boolean;
          kind?: string;
          notes?: string | null;
          occurred_at?: string;
          payment_method_id: string;
          recorded_by: string;
          reference?: string | null;
          refund_of_payment_id?: string | null;
          status?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
          workspace_id: string;
        };
        Update: {
          amount_minor?: number;
          appointment_id?: string | null;
          cash_session_id?: string | null;
          created_at?: string;
          customer_id?: string | null;
          id?: string;
          idempotency_key?: string;
          income_category_id?: string | null;
          is_correction?: boolean;
          kind?: string;
          notes?: string | null;
          occurred_at?: string;
          payment_method_id?: string;
          recorded_by?: string;
          reference?: string | null;
          refund_of_payment_id?: string | null;
          status?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payments_refund_of_payment_fkey";
            columns: ["workspace_id", "refund_of_payment_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "payments_workspace_id_appointment_id_fkey";
            columns: ["workspace_id", "appointment_id"];
            isOneToOne: false;
            referencedRelation: "appointment_balances";
            referencedColumns: ["workspace_id", "appointment_id"];
          },
          {
            foreignKeyName: "payments_workspace_id_appointment_id_fkey";
            columns: ["workspace_id", "appointment_id"];
            isOneToOne: false;
            referencedRelation: "appointments";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "payments_workspace_id_cash_session_id_fkey";
            columns: ["workspace_id", "cash_session_id"];
            isOneToOne: false;
            referencedRelation: "cash_sessions";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "payments_workspace_id_customer_id_fkey";
            columns: ["workspace_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customer_stats";
            referencedColumns: ["workspace_id", "customer_id"];
          },
          {
            foreignKeyName: "payments_workspace_id_customer_id_fkey";
            columns: ["workspace_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "payments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_workspace_id_income_category_id_fkey";
            columns: ["workspace_id", "income_category_id"];
            isOneToOne: false;
            referencedRelation: "income_categories";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "payments_workspace_id_payment_method_id_fkey";
            columns: ["workspace_id", "payment_method_id"];
            isOneToOne: false;
            referencedRelation: "payment_methods";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      permissions: {
        Row: {
          code: string;
          description: string;
          module_code: string;
          scope: string;
        };
        Insert: {
          code: string;
          description: string;
          module_code: string;
          scope?: string;
        };
        Update: {
          code?: string;
          description?: string;
          module_code?: string;
          scope?: string;
        };
        Relationships: [
          {
            foreignKeyName: "permissions_module_code_fkey";
            columns: ["module_code"];
            isOneToOne: false;
            referencedRelation: "features";
            referencedColumns: ["code"];
          },
        ];
      };
      plan_features: {
        Row: {
          enabled: boolean;
          feature_code: string;
          limit_value: number | null;
          plan_id: string;
        };
        Insert: {
          enabled?: boolean;
          feature_code: string;
          limit_value?: number | null;
          plan_id: string;
        };
        Update: {
          enabled?: boolean;
          feature_code?: string;
          limit_value?: number | null;
          plan_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "plan_features_feature_code_fkey";
            columns: ["feature_code"];
            isOneToOne: false;
            referencedRelation: "features";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "plan_features_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
        ];
      };
      plans: {
        Row: {
          code: string;
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          updated_at: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      platform_admins: {
        Row: {
          granted_at: string;
          granted_by: string | null;
          note: string | null;
          revoked_at: string | null;
          user_id: string;
        };
        Insert: {
          granted_at?: string;
          granted_by?: string | null;
          note?: string | null;
          revoked_at?: string | null;
          user_id: string;
        };
        Update: {
          granted_at?: string;
          granted_by?: string | null;
          note?: string | null;
          revoked_at?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      platform_settings: {
        Row: {
          key: string;
          updated_at: string;
          updated_by: string | null;
          value: Json;
        };
        Insert: {
          key: string;
          updated_at?: string;
          updated_by?: string | null;
          value: Json;
        };
        Update: {
          key?: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: Json;
        };
        Relationships: [];
      };
      role_permissions: {
        Row: {
          permission_code: string;
          role_id: string;
        };
        Insert: {
          permission_code: string;
          role_id: string;
        };
        Update: {
          permission_code?: string;
          role_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_code_fkey";
            columns: ["permission_code"];
            isOneToOne: false;
            referencedRelation: "permissions";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
        ];
      };
      roles: {
        Row: {
          created_at: string;
          description: string;
          id: string;
          is_system: boolean;
          key: string;
          name: string;
          updated_at: string;
          workspace_id: string | null;
        };
        Insert: {
          created_at?: string;
          description?: string;
          id?: string;
          is_system?: boolean;
          key: string;
          name: string;
          updated_at?: string;
          workspace_id?: string | null;
        };
        Update: {
          created_at?: string;
          description?: string;
          id?: string;
          is_system?: boolean;
          key?: string;
          name?: string;
          updated_at?: string;
          workspace_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "roles_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      schedule_exceptions: {
        Row: {
          closes_at: string | null;
          created_at: string;
          exception_date: string;
          id: string;
          is_closed: boolean;
          opens_at: string | null;
          reason: string | null;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          closes_at?: string | null;
          created_at?: string;
          exception_date: string;
          id?: string;
          is_closed?: boolean;
          opens_at?: string | null;
          reason?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          closes_at?: string | null;
          created_at?: string;
          exception_date?: string;
          id?: string;
          is_closed?: boolean;
          opens_at?: string | null;
          reason?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "schedule_exceptions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      service_categories: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          sort_order: number;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          sort_order?: number;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          sort_order?: number;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "service_categories_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      service_price_history: {
        Row: {
          changed_at: string;
          changed_by: string | null;
          id: string;
          price_minor: number;
          service_id: string;
          workspace_id: string;
        };
        Insert: {
          changed_at?: string;
          changed_by?: string | null;
          id?: string;
          price_minor: number;
          service_id: string;
          workspace_id: string;
        };
        Update: {
          changed_at?: string;
          changed_by?: string | null;
          id?: string;
          price_minor?: number;
          service_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "service_price_history_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "service_price_history_workspace_id_service_id_fkey";
            columns: ["workspace_id", "service_id"];
            isOneToOne: false;
            referencedRelation: "services";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      services: {
        Row: {
          category_id: string | null;
          complexity_points: number;
          created_at: string;
          description: string | null;
          estimated_minutes: number;
          id: string;
          is_active: boolean;
          name: string;
          price_minor: number;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          category_id?: string | null;
          complexity_points?: number;
          created_at?: string;
          description?: string | null;
          estimated_minutes: number;
          id?: string;
          is_active?: boolean;
          name: string;
          price_minor: number;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          category_id?: string | null;
          complexity_points?: number;
          created_at?: string;
          description?: string | null;
          estimated_minutes?: number;
          id?: string;
          is_active?: boolean;
          name?: string;
          price_minor?: number;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "services_workspace_id_category_id_fkey";
            columns: ["workspace_id", "category_id"];
            isOneToOne: false;
            referencedRelation: "service_categories";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "services_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      user_profiles: {
        Row: {
          avatar_path: string | null;
          created_at: string;
          email: string | null;
          full_name: string;
          id: string;
          locale: string;
          phone_e164: string | null;
          updated_at: string;
        };
        Insert: {
          avatar_path?: string | null;
          created_at?: string;
          email?: string | null;
          full_name?: string;
          id: string;
          locale?: string;
          phone_e164?: string | null;
          updated_at?: string;
        };
        Update: {
          avatar_path?: string | null;
          created_at?: string;
          email?: string | null;
          full_name?: string;
          id?: string;
          locale?: string;
          phone_e164?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      vehicles: {
        Row: {
          archived_at: string | null;
          brand: string;
          color: string | null;
          created_at: string;
          customer_id: string;
          id: string;
          model: string;
          notes: string | null;
          plate_format: string;
          plate_normalized: string | null;
          plate_raw: string | null;
          updated_at: string;
          vehicle_type: string;
          workspace_id: string;
          year: number | null;
        };
        Insert: {
          archived_at?: string | null;
          brand: string;
          color?: string | null;
          created_at?: string;
          customer_id: string;
          id?: string;
          model: string;
          notes?: string | null;
          plate_format?: string;
          plate_normalized?: string | null;
          plate_raw?: string | null;
          updated_at?: string;
          vehicle_type?: string;
          workspace_id: string;
          year?: number | null;
        };
        Update: {
          archived_at?: string | null;
          brand?: string;
          color?: string | null;
          created_at?: string;
          customer_id?: string;
          id?: string;
          model?: string;
          notes?: string | null;
          plate_format?: string;
          plate_normalized?: string | null;
          plate_raw?: string | null;
          updated_at?: string;
          vehicle_type?: string;
          workspace_id?: string;
          year?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "vehicles_workspace_id_customer_id_fkey";
            columns: ["workspace_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customer_stats";
            referencedColumns: ["workspace_id", "customer_id"];
          },
          {
            foreignKeyName: "vehicles_workspace_id_customer_id_fkey";
            columns: ["workspace_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "vehicles_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_feature_overrides: {
        Row: {
          enabled: boolean;
          feature_code: string;
          limit_value: number | null;
          set_by: string | null;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          enabled: boolean;
          feature_code: string;
          limit_value?: number | null;
          set_by?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          enabled?: boolean;
          feature_code?: string;
          limit_value?: number | null;
          set_by?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_feature_overrides_feature_code_fkey";
            columns: ["feature_code"];
            isOneToOne: false;
            referencedRelation: "features";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "workspace_feature_overrides_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_invitations: {
        Row: {
          accepted_at: string | null;
          accepted_by: string | null;
          created_at: string;
          email: string;
          employee_id: string | null;
          expires_at: string;
          id: string;
          invited_by: string;
          revoked_at: string | null;
          revoked_by: string | null;
          role_id: string;
          status: string;
          token_hash: string;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          email: string;
          employee_id?: string | null;
          expires_at: string;
          id?: string;
          invited_by: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
          role_id: string;
          status?: string;
          token_hash: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          email?: string;
          employee_id?: string | null;
          expires_at?: string;
          id?: string;
          invited_by?: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
          role_id?: string;
          status?: string;
          token_hash?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_invitations_employee_fkey";
            columns: ["workspace_id", "employee_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "workspace_invitations_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspace_invitations_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_members: {
        Row: {
          created_at: string;
          id: string;
          invited_by: string | null;
          joined_at: string;
          revoked_at: string | null;
          revoked_by: string | null;
          role_id: string;
          status: string;
          updated_at: string;
          user_id: string;
          workspace_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          invited_by?: string | null;
          joined_at?: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
          role_id: string;
          status?: string;
          updated_at?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          invited_by?: string | null;
          joined_at?: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
          role_id?: string;
          status?: string;
          updated_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_members_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspace_members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_settings: {
        Row: {
          allow_walk_ins: boolean;
          created_at: string;
          crm_inactive_max_days: number;
          crm_recent_max_days: number;
          crm_recover_max_days: number;
          slot_minutes: number;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          allow_walk_ins?: boolean;
          created_at?: string;
          crm_inactive_max_days?: number;
          crm_recent_max_days?: number;
          crm_recover_max_days?: number;
          slot_minutes?: number;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          allow_walk_ins?: boolean;
          created_at?: string;
          crm_inactive_max_days?: number;
          crm_recent_max_days?: number;
          crm_recover_max_days?: number;
          slot_minutes?: number;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_settings_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: true;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspaces: {
        Row: {
          address: string | null;
          brand_color: string;
          contact_email: string | null;
          contact_phone_e164: string | null;
          country_code: string;
          created_at: string;
          currency_code: string;
          id: string;
          logo_path: string | null;
          name: string;
          organization_id: string;
          slug: string;
          status: string;
          suspended_at: string | null;
          suspended_reason: string | null;
          timezone: string;
          updated_at: string;
        };
        Insert: {
          address?: string | null;
          brand_color?: string;
          contact_email?: string | null;
          contact_phone_e164?: string | null;
          country_code?: string;
          created_at?: string;
          currency_code?: string;
          id?: string;
          logo_path?: string | null;
          name: string;
          organization_id: string;
          slug: string;
          status?: string;
          suspended_at?: string | null;
          suspended_reason?: string | null;
          timezone?: string;
          updated_at?: string;
        };
        Update: {
          address?: string | null;
          brand_color?: string;
          contact_email?: string | null;
          contact_phone_e164?: string | null;
          country_code?: string;
          created_at?: string;
          currency_code?: string;
          id?: string;
          logo_path?: string | null;
          name?: string;
          organization_id?: string;
          slug?: string;
          status?: string;
          suspended_at?: string | null;
          suspended_reason?: string | null;
          timezone?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspaces_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      appointment_balances: {
        Row: {
          appointment_id: string | null;
          balance_due_minor: number | null;
          net_paid_minor: number | null;
          paid_minor: number | null;
          payment_status: string | null;
          refunded_minor: number | null;
          total_minor: number | null;
          workspace_id: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "appointments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_stats: {
        Row: {
          completed_visits: number | null;
          customer_id: string | null;
          last_visit_at: string | null;
          total_billed_minor: number | null;
          total_paid_minor: number | null;
          total_visits: number | null;
          workspace_id: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "customers_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      accept_invitation: {
        Args: { p_token: string };
        Returns: {
          member_id: string;
          role_id: string;
          role_name: string;
          workspace_id: string;
          workspace_name: string;
          workspace_slug: string;
        }[];
      };
      anonymize_customer: {
        Args: { p_customer_id: string };
        Returns: {
          anonymized_at: string | null;
          archived_at: string | null;
          created_at: string;
          created_by: string | null;
          email: string | null;
          full_name: string;
          id: string;
          notes: string | null;
          phone_e164: string | null;
          phone_raw: string | null;
          updated_at: string;
          workspace_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "customers";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      archive_customer: {
        Args: { p_customer_id: string };
        Returns: {
          anonymized_at: string | null;
          archived_at: string | null;
          created_at: string;
          created_by: string | null;
          email: string | null;
          full_name: string;
          id: string;
          notes: string | null;
          phone_e164: string | null;
          phone_raw: string | null;
          updated_at: string;
          workspace_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "customers";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      archive_vehicle: {
        Args: { p_vehicle_id: string };
        Returns: {
          archived_at: string | null;
          brand: string;
          color: string | null;
          created_at: string;
          customer_id: string;
          id: string;
          model: string;
          notes: string | null;
          plate_format: string;
          plate_normalized: string | null;
          plate_raw: string | null;
          updated_at: string;
          vehicle_type: string;
          workspace_id: string;
          year: number | null;
        };
        SetofOptions: {
          from: "*";
          to: "vehicles";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      assign_employee: {
        Args: {
          p_appointment_id: string;
          p_appointment_service_id?: string;
          p_employee_id: string;
          p_role?: string;
        };
        Returns: string;
      };
      cancel_appointment: {
        Args: { p_appointment_id: string; p_reason: string };
        Returns: string;
      };
      change_member_role: {
        Args: { p_member_id: string; p_new_role_id: string };
        Returns: {
          created_at: string;
          id: string;
          invited_by: string | null;
          joined_at: string;
          revoked_at: string | null;
          revoked_by: string | null;
          role_id: string;
          status: string;
          updated_at: string;
          user_id: string;
          workspace_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "workspace_members";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      check_availability: {
        Args: {
          p_date: string;
          p_duration_minutes?: number;
          p_workspace_id: string;
        };
        Returns: {
          box_id: string;
          box_name: string;
          is_available: boolean;
          slot_end: string;
          slot_start: string;
        }[];
      };
      close_cash_session: {
        Args: {
          p_cash_session_id: string;
          p_counted_cash_minor: number;
          p_notes?: string;
        };
        Returns: Json;
      };
      create_appointment: {
        Args: {
          p_box_id: string;
          p_customer_id: string;
          p_discounts_minor?: number[];
          p_is_walk_in?: boolean;
          p_notes?: string;
          p_off_hours_reason?: string;
          p_scheduled_start: string;
          p_service_ids: string[];
          p_vehicle_id: string;
          p_workspace_id: string;
        };
        Returns: string;
      };
      create_appointment_with_intake: {
        Args: {
          p_box_id?: string;
          p_customer_id?: string;
          p_idempotency_key: string;
          p_is_walk_in?: boolean;
          p_new_customer?: Json;
          p_new_vehicle?: Json;
          p_notes?: string;
          p_off_hours_reason?: string;
          p_scheduled_start?: string;
          p_service_ids?: string[];
          p_vehicle_id?: string;
          p_workspace_id: string;
        };
        Returns: Json;
      };
      create_custom_role: {
        Args: {
          p_description: string;
          p_key: string;
          p_name: string;
          p_permission_codes: string[];
          p_workspace_id: string;
        };
        Returns: {
          created_at: string;
          description: string;
          id: string;
          is_system: boolean;
          key: string;
          name: string;
          updated_at: string;
          workspace_id: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "roles";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      create_invitation: {
        Args: {
          p_email: string;
          p_employee_id?: string;
          p_expires_in_days?: number;
          p_role_id: string;
          p_workspace_id: string;
        };
        Returns: {
          email: string;
          expires_at: string;
          invitation_id: string;
          role_id: string;
          role_name: string;
          token: string;
          workspace_id: string;
          workspace_name: string;
        }[];
      };
      create_organization_with_workspace: {
        Args: {
          p_country_code?: string;
          p_currency_code?: string;
          p_idempotency_key?: string;
          p_org_display_name: string;
          p_owner_email?: string;
          p_timezone?: string;
          p_workspace_name: string;
          p_workspace_slug: string;
        };
        Returns: {
          invitation_id: string;
          invite_email: string;
          invite_expires_at: string;
          invite_token: string;
          organization_id: string;
          workspace_id: string;
          workspace_name: string;
          workspace_slug: string;
        }[];
      };
      crm_loyalty_metrics: {
        Args: { p_from: string; p_to: string; p_workspace_id: string };
        Returns: Json;
      };
      crm_segmented_customers: {
        Args: { p_workspace_id: string };
        Returns: {
          customer_id: string;
          days_since_last_visit: number;
          frequent_services: string;
          full_name: string;
          last_contact_at: string;
          last_visit_at: string;
          next_action_at: string;
          open_followup_id: string;
          open_followup_status: string;
          phone_e164: string;
          primary_vehicle_model: string;
          primary_vehicle_plate: string;
          segment: string;
          total_paid_minor: number;
          total_visits: number;
        }[];
      };
      dashboard_summary: {
        Args: {
          p_period?: string;
          p_ref_date?: string;
          p_workspace_id: string;
        };
        Returns: Json;
      };
      export_suspended_workspace_data: {
        Args: { p_workspace_id: string };
        Returns: Json;
      };
      finance_inconsistencies: {
        Args: { p_workspace_id: string };
        Returns: {
          amount_minor: number;
          issue: string;
          occurred_at: string;
          record_id: string;
          suggestion: string;
        }[];
      };
      finance_report: {
        Args: {
          p_period?: string;
          p_ref_date?: string;
          p_workspace_id: string;
        };
        Returns: Json;
      };
      get_invitation_preview: {
        Args: { p_token: string };
        Returns: {
          expires_at: string;
          invitation_id: string;
          is_valid: boolean;
          masked_email: string;
          role_name: string;
          status: string;
          workspace_name: string;
          workspace_slug: string;
        }[];
      };
      get_my_assigned_jobs: {
        Args: { p_include_completed?: boolean; p_workspace_id: string };
        Returns: {
          appointment_id: string;
          assignment_id: string;
          assignment_role: string;
          box_name: string;
          customer_first_name: string;
          notes: string;
          scheduled_end: string;
          scheduled_start: string;
          services: Json;
          status: string;
          vehicle_brand: string;
          vehicle_color: string;
          vehicle_model: string;
          vehicle_notes: string;
          vehicle_plate: string;
          vehicle_type: string;
        }[];
      };
      get_my_permissions: {
        Args: { p_workspace_id: string };
        Returns: {
          module_code: string;
          permission_code: string;
          scope: string;
        }[];
      };
      get_my_platform_status: {
        Args: never;
        Returns: {
          current_aal: string;
          is_platform_admin: boolean;
          requires_mfa: boolean;
        }[];
      };
      get_my_workspaces: {
        Args: never;
        Returns: {
          brand_color: string;
          currency_code: string;
          is_owner: boolean;
          name: string;
          organization_id: string;
          organization_name: string;
          role_id: string;
          role_key: string;
          role_name: string;
          slug: string;
          status: string;
          suspended_reason: string;
          timezone: string;
          workspace_id: string;
        }[];
      };
      get_workspace_setup_status: {
        Args: { p_workspace_id: string };
        Returns: Json;
      };
      get_workspace_status: {
        Args: { p_workspace_id: string };
        Returns: {
          id: string;
          is_owner: boolean;
          name: string;
          slug: string;
          status: string;
          suspended_at: string;
          suspended_reason: string;
        }[];
      };
      grant_platform_admin: {
        Args: { p_note?: string; p_user_id: string };
        Returns: {
          granted_at: string;
          granted_by: string | null;
          note: string | null;
          revoked_at: string | null;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "platform_admins";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      leave_workspace: { Args: { p_workspace_id: string }; Returns: undefined };
      link_employee_to_member: {
        Args: { p_employee_id: string; p_member_id?: string };
        Returns: {
          created_at: string;
          full_name: string;
          hired_at: string | null;
          id: string;
          is_active: boolean;
          member_id: string | null;
          phone_e164: string | null;
          position: string | null;
          role_id: string;
          updated_at: string;
          workspace_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "employees";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      list_workspace_members: {
        Args: { p_workspace_id: string };
        Returns: {
          email: string;
          full_name: string;
          is_system_role: boolean;
          joined_at: string;
          member_id: string;
          phone_e164: string;
          revoked_at: string;
          role_id: string;
          role_key: string;
          role_name: string;
          status: string;
          user_id: string;
          workspace_id: string;
        }[];
      };
      log_followup_activity: {
        Args: {
          p_activity_type: string;
          p_body: string;
          p_followup_id: string;
        };
        Returns: string;
      };
      open_cash_session: {
        Args: {
          p_cash_register_id: string;
          p_notes?: string;
          p_opening_float_minor: number;
          p_workspace_id: string;
        };
        Returns: string;
      };
      open_followup: {
        Args: {
          p_customer_id: string;
          p_next_action_at?: string;
          p_reason?: string;
          p_workspace_id: string;
        };
        Returns: string;
      };
      platform_assign_plan: {
        Args: { p_organization_id: string; p_plan_id: string };
        Returns: undefined;
      };
      platform_audit_retention_preview: { Args: never; Returns: Json };
      platform_invite_owner: {
        Args: {
          p_email: string;
          p_expires_in_days?: number;
          p_workspace_id: string;
        };
        Returns: {
          email: string;
          expires_at: string;
          invitation_id: string;
          role_id: string;
          role_name: string;
          token: string;
          workspace_id: string;
          workspace_name: string;
        }[];
      };
      platform_list_workspaces: {
        Args: never;
        Returns: {
          active_members_count: number;
          created_at: string;
          currency_code: string;
          name: string;
          organization_id: string;
          organization_name: string;
          organization_status: string;
          pending_invitations_count: number;
          slug: string;
          status: string;
          suspended_at: string;
          suspended_reason: string;
          timezone: string;
          workspace_id: string;
        }[];
      };
      platform_metrics: {
        Args: never;
        Returns: {
          active_workspaces: number;
          audit_retention_days: number;
          pending_invitations: number;
          suspended_workspaces: number;
          total_active_members: number;
          total_organizations: number;
          total_workspaces: number;
        }[];
      };
      platform_operational_summary: {
        Args: never;
        Returns: {
          active_workspaces_with_activity_30d: number;
          delivered_appointments_30d: number;
          total_appointments_30d: number;
        }[];
      };
      platform_release_audit_hold: {
        Args: { p_hold_id: string };
        Returns: undefined;
      };
      platform_run_audit_retention: {
        Args: { p_batch_size?: number };
        Returns: Json;
      };
      platform_save_plan: {
        Args: {
          p_code: string;
          p_features: Json;
          p_is_active?: boolean;
          p_name: string;
        };
        Returns: string;
      };
      platform_set_audit_hold: {
        Args: { p_reason: string; p_workspace_id: string };
        Returns: string;
      };
      platform_set_audit_purge_enabled: {
        Args: { p_enabled: boolean };
        Returns: Json;
      };
      platform_update_audit_retention: {
        Args: { p_retention_days: number };
        Returns: Json;
      };
      productivity_by_employee: {
        Args: { p_from: string; p_to: string; p_workspace_id: string };
        Returns: {
          employee_id: string;
          employee_name: string;
          employee_position: string;
          estimated_minutes_total: number;
          services_count: number;
          vehicles_count: number;
          weighted_complexity_points: number;
        }[];
      };
      reactivate_member: {
        Args: { p_member_id: string };
        Returns: {
          created_at: string;
          id: string;
          invited_by: string | null;
          joined_at: string;
          revoked_at: string | null;
          revoked_by: string | null;
          role_id: string;
          status: string;
          updated_at: string;
          user_id: string;
          workspace_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "workspace_members";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      reactivate_workspace: {
        Args: { p_workspace_id: string };
        Returns: {
          address: string | null;
          brand_color: string;
          contact_email: string | null;
          contact_phone_e164: string | null;
          country_code: string;
          created_at: string;
          currency_code: string;
          id: string;
          logo_path: string | null;
          name: string;
          organization_id: string;
          slug: string;
          status: string;
          suspended_at: string | null;
          suspended_reason: string | null;
          timezone: string;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "workspaces";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      register_cash_movement: {
        Args: {
          p_amount_minor: number;
          p_cash_session_id: string;
          p_idempotency_key: string;
          p_movement_type: string;
          p_reason: string;
          p_workspace_id: string;
        };
        Returns: string;
      };
      register_correction: {
        Args: {
          p_amount_minor: number;
          p_idempotency_key: string;
          p_reason: string;
          p_source_id: string;
          p_source_type: string;
        };
        Returns: string;
      };
      register_expense: {
        Args: {
          p_amount_minor: number;
          p_description: string;
          p_expense_category_id: string;
          p_idempotency_key: string;
          p_payment_method_id: string;
          p_workspace_id: string;
        };
        Returns: string;
      };
      register_payment: {
        Args: {
          p_amount_minor: number;
          p_appointment_id?: string;
          p_customer_id?: string;
          p_idempotency_key: string;
          p_income_category_id?: string;
          p_notes?: string;
          p_payment_method_id: string;
          p_reference?: string;
          p_workspace_id: string;
        };
        Returns: string;
      };
      register_refund: {
        Args: {
          p_amount_minor: number;
          p_appointment_id?: string;
          p_idempotency_key: string;
          p_notes?: string;
          p_payment_method_id: string;
          p_refund_of_payment_id?: string;
          p_workspace_id: string;
        };
        Returns: string;
      };
      reschedule_appointment: {
        Args: {
          p_appointment_id: string;
          p_box_id?: string;
          p_expected_version: number;
          p_off_hours_reason?: string;
          p_scheduled_start: string;
        };
        Returns: number;
      };
      revenue_series: {
        Args: {
          p_period?: string;
          p_ref_date?: string;
          p_workspace_id: string;
        };
        Returns: {
          bucket_date: string;
          expenses_minor: number;
          net_minor: number;
          revenue_minor: number;
        }[];
      };
      revoke_invitation: {
        Args: { p_invitation_id: string };
        Returns: {
          accepted_at: string | null;
          accepted_by: string | null;
          created_at: string;
          email: string;
          employee_id: string | null;
          expires_at: string;
          id: string;
          invited_by: string;
          revoked_at: string | null;
          revoked_by: string | null;
          role_id: string;
          status: string;
          token_hash: string;
          updated_at: string;
          workspace_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "workspace_invitations";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      revoke_member: {
        Args: { p_member_id: string };
        Returns: {
          created_at: string;
          id: string;
          invited_by: string | null;
          joined_at: string;
          revoked_at: string | null;
          revoked_by: string | null;
          role_id: string;
          status: string;
          updated_at: string;
          user_id: string;
          workspace_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "workspace_members";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      revoke_platform_admin: {
        Args: { p_user_id: string };
        Returns: {
          granted_at: string;
          granted_by: string | null;
          note: string | null;
          revoked_at: string | null;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "platform_admins";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      save_onboarding_progress: {
        Args: {
          p_collapsed?: boolean;
          p_status: string;
          p_step_id?: string;
          p_step_index?: number;
          p_tour_id: string;
          p_tour_version: number;
          p_workspace_id: string;
        };
        Returns: {
          collapsed: boolean;
          completed_at: string | null;
          created_at: string;
          id: string;
          last_step_id: string | null;
          last_step_index: number;
          skipped_at: string | null;
          started_at: string | null;
          status: string;
          tour_id: string;
          tour_version: number;
          updated_at: string;
          user_id: string;
          workspace_id: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "onboarding_progress";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      search_intake: {
        Args: { p_limit?: number; p_term: string; p_workspace_id: string };
        Returns: Json;
      };
      set_followup_next_action: {
        Args: { p_followup_id: string; p_next_action_at: string };
        Returns: undefined;
      };
      suspend_workspace: {
        Args: { p_reason: string; p_workspace_id: string };
        Returns: {
          address: string | null;
          brand_color: string;
          contact_email: string | null;
          contact_phone_e164: string | null;
          country_code: string;
          created_at: string;
          currency_code: string;
          id: string;
          logo_path: string | null;
          name: string;
          organization_id: string;
          slug: string;
          status: string;
          suspended_at: string | null;
          suspended_reason: string | null;
          timezone: string;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "workspaces";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      transfer_ownership: {
        Args: { p_target_member_id: string; p_workspace_id: string };
        Returns: undefined;
      };
      transfer_vehicle_owner: {
        Args: {
          p_new_customer_id: string;
          p_reason?: string;
          p_vehicle_id: string;
        };
        Returns: {
          archived_at: string | null;
          brand: string;
          color: string | null;
          created_at: string;
          customer_id: string;
          id: string;
          model: string;
          notes: string | null;
          plate_format: string;
          plate_normalized: string | null;
          plate_raw: string | null;
          updated_at: string;
          vehicle_type: string;
          workspace_id: string;
          year: number | null;
        };
        SetofOptions: {
          from: "*";
          to: "vehicles";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      transition_appointment: {
        Args: {
          p_appointment_id: string;
          p_reason?: string;
          p_to_status: string;
        };
        Returns: string;
      };
      unassign_employee: {
        Args: { p_assignment_id: string };
        Returns: undefined;
      };
      update_appointment_details: {
        Args: {
          p_add_service_ids?: string[];
          p_appointment_id: string;
          p_expected_version: number;
          p_notes?: string;
          p_off_hours_reason?: string;
          p_remove_item_ids?: string[];
        };
        Returns: number;
      };
      update_custom_role_permissions: {
        Args: { p_permission_codes: string[]; p_role_id: string };
        Returns: {
          created_at: string;
          description: string;
          id: string;
          is_system: boolean;
          key: string;
          name: string;
          updated_at: string;
          workspace_id: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "roles";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      update_followup_status: {
        Args: { p_followup_id: string; p_note?: string; p_status: string };
        Returns: undefined;
      };
      void_cash_movement: {
        Args: { p_movement_id: string; p_reason: string };
        Returns: undefined;
      };
      void_expense: {
        Args: { p_expense_id: string; p_reason: string };
        Returns: undefined;
      };
      void_payment: {
        Args: { p_payment_id: string; p_reason: string };
        Returns: undefined;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "boxik">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  boxik: {
    Enums: {},
  },
} as const;
