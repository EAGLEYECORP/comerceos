/**
 * Supabase client types for the tables and RPCs the apps call with the user's JWT.
 * Replace with `supabase gen types typescript --local > packages/db/src/types.ts`
 * once the Supabase CLI runs in your environment; keep the exported names.
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type WorkspaceRow = {
  id: string;
  agency_id: string | null;
  name: string;
  slug: string;
  niche: string | null;
  business_type: 'ecommerce' | 'services' | 'hybrid';
  country: string | null;
  default_currency: string;
  default_locale: string;
  timezone: string;
  legal_info: Json;
  plan: 'free' | 'starter' | 'growth' | 'pro' | 'agency';
  created_by: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

type InvitationRow = {
  id: string;
  workspace_id: string;
  email: string;
  role_id: string;
  token_hash: string;
  invited_by: string;
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
};

type ProfileRow = {
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  locale: string;
  timezone: string;
  created_at: string;
  updated_at: string;
};

type RoleRow = {
  id: string;
  workspace_id: string | null;
  key: string;
  name: string;
  permissions: string[];
  is_system: boolean;
};

type Table<Row> = { Row: Row; Insert: Partial<Row>; Update: Partial<Row>; Relationships: [] };

export type Database = {
  public: {
    Tables: {
      workspaces: Table<WorkspaceRow>;
      invitations: Table<InvitationRow>;
      profiles: Table<ProfileRow>;
      roles: Table<RoleRow>;
    };
    Views: Record<never, never>;
    Functions: {
      create_workspace: {
        Args: {
          p_name: string;
          p_slug: string;
          p_business_type?: string;
          p_country?: string | null;
          p_currency?: string;
          p_locale?: string;
          p_timezone?: string;
        };
        Returns: WorkspaceRow;
      };
      my_workspaces: {
        Args: Record<never, never>;
        Returns: { id: string; name: string; slug: string; role_key: string; role_name: string }[];
      };
      workspace_context: {
        Args: { p_slug: string };
        Returns: {
          id: string;
          name: string;
          slug: string;
          business_type: string;
          default_currency: string;
          plan: string;
          role_key: string;
          role_name: string;
          permissions: string[];
          ai_credits: number;
        }[];
      };
      workspace_team: {
        Args: { p_workspace: string };
        Returns: {
          user_id: string;
          email: string;
          full_name: string | null;
          avatar_url: string | null;
          role_key: string;
          role_name: string;
          joined_at: string;
        }[];
      };
      create_invitation: {
        Args: { p_workspace: string; p_email: string; p_role_key: string };
        Returns: { invitation_id: string; token: string; expires_at: string }[];
      };
      invitation_preview: {
        Args: { p_token: string };
        Returns: { workspace_name: string; email: string; role_name: string; expired: boolean; accepted: boolean }[];
      };
      accept_invitation: { Args: { p_token: string }; Returns: string };
      update_member_role: { Args: { p_workspace: string; p_user: string; p_role_key: string }; Returns: undefined };
      remove_member: { Args: { p_workspace: string; p_user: string }; Returns: undefined };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};
