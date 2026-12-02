export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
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
      [_ in never]: never;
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
      export_suspended_workspace_data: {
        Args: { p_workspace_id: string };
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
      platform_update_audit_retention: {
        Args: { p_retention_days: number };
        Returns: Json;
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
      revoke_invitation: {
        Args: { p_invitation_id: string };
        Returns: {
          accepted_at: string | null;
          accepted_by: string | null;
          created_at: string;
          email: string;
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

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const;
