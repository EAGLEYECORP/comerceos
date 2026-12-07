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

type AssetRow = {
  id: string;
  workspace_id: string;
  storage_path: string;
  mime_type: string;
  bytes: number | null;
  width: number | null;
  height: number | null;
  alt_text: string | null;
  source: string;
  ai_generation_id: string | null;
  created_at: string;
};

type CollectionRow = {
  id: string;
  workspace_id: string;
  handle: string;
  title: string;
  description_html: string | null;
  rules: CollectionRule[] | null;
  image_asset_id: string | null;
  seo: Json;
  created_at: string;
};

type CollectionProductRow = { collection_id: string; product_id: string; workspace_id: string; position: number };

type BrandKitRow = {
  id: string;
  workspace_id: string;
  name: string;
  logo_asset_id: string | null;
  colors: Json;
  fonts: Json;
  voice: BrandVoice;
  tagline: string | null;
  created_at: string;
  updated_at: string;
};

type ProductRow = {
  id: string;
  workspace_id: string;
  status: ProductStatus;
  handle: string;
  title: string;
  updated_at: string;
  is_sample: boolean;
};

export type ProductStatus = 'draft' | 'active' | 'archived';
export type CollectionRule = { field: 'tag' | 'product_type' | 'vendor' | 'title'; value: string };
export type BrandVoice = { tone?: string; audience?: string; banned_words?: string[] };

export type ProductListRow = {
  id: string;
  title: string;
  handle: string;
  status: ProductStatus;
  product_type: string | null;
  vendor: string | null;
  tags: string[];
  image_path: string | null;
  image_alt: string | null;
  variant_count: number;
  min_price: number | null;
  max_price: number | null;
  currency: string | null;
  on_hand: number;
  tracks_inventory: boolean;
  low_stock: boolean;
  updated_at: string;
  total_count: number;
};

export type ProductVariantDetail = {
  id: string;
  title: string;
  sku: string | null;
  barcode: string | null;
  option_values: Record<string, string>;
  price: number;
  compare_at_price: number | null;
  cost: number | null;
  currency: string;
  weight_grams: number | null;
  track_inventory: boolean;
  allow_backorder: boolean;
  position: number;
  on_hand: number;
  low_stock_threshold: number;
};

export type ProductMediaDetail = { asset_id: string; path: string; alt_text: string | null; width: number | null; height: number | null };

export type ProductAiContent = {
  ad_copy?: { headline: string; primary_text: string; description: string };
  social_posts?: { network: string; text: string }[];
};

export type ProductDetail = {
  id: string;
  title: string;
  handle: string;
  status: ProductStatus;
  kind: 'physical' | 'digital' | 'service';
  description_html: string | null;
  bullets: string[];
  vendor: string | null;
  product_type: string | null;
  tags: string[];
  options: { name: string; values: string[] }[];
  seo: { meta_title?: string; meta_description?: string };
  ai_content: ProductAiContent;
  is_sample: boolean;
  updated_at: string;
  variants: ProductVariantDetail[];
  media: ProductMediaDetail[];
  collection_ids: string[];
};

/** Payload for the save_product RPC (supabase/migrations/20261203000000_catalog_media_ai.sql). */
export type SaveProductPayload = {
  id?: string;
  title: string;
  handle: string;
  handle_auto: boolean;
  status: ProductStatus;
  kind: 'physical' | 'digital' | 'service';
  description_html: string | null;
  bullets: string[];
  vendor: string | null;
  product_type: string | null;
  tags: string[];
  options: { name: string; values: string[] }[];
  seo: { meta_title?: string; meta_description?: string };
  ai_content?: ProductAiContent;
  variants: {
    id?: string;
    title: string;
    sku: string | null;
    option_values: Record<string, string>;
    price: number;
    compare_at_price: number | null;
    track_inventory: boolean;
    on_hand: number | null;
  }[];
  media: { asset_id: string; alt_text: string | null }[];
  collection_ids: string[];
};

export type InventoryRow = {
  variant_id: string;
  product_id: string;
  product_title: string;
  variant_title: string;
  sku: string | null;
  image_path: string | null;
  on_hand: number;
  low_stock_threshold: number;
  track_inventory: boolean;
  updated_at: string;
  total_count: number;
};

type SiteRow = {
  id: string; workspace_id: string; brand_kit_id: string | null; name: string; subdomain: string;
  status: 'generating' | 'draft' | 'published' | 'suspended'; template_key: string | null;
  theme: Json; draft_theme: Json; settings: Json; locales: string[]; default_locale: string;
  currencies: string[]; default_currency: string; seo_defaults: Json; published_at: string | null;
  created_at: string; updated_at: string;
};
type PageRow = {
  id: string; workspace_id: string; site_id: string; kind: string; title: string; path: string; locale: string;
  draft_content: Json; published_content: Json | null; seo: Json; is_published: boolean; published_at: string | null;
  updated_by: string | null; created_at: string; updated_at: string;
};
type PageVersionRow = { id: number; workspace_id: string; page_id: string; content: Json; label: string | null; created_by: string | null; created_at: string };
type NavigationMenuRow = { id: string; workspace_id: string; site_id: string; key: string; locale: string; items: Json; draft_items: Json };

export type JobStatus = 'queued' | 'running' | 'completed' | 'failed';
export type JobRow = {
  id: string; workspace_id: string; kind: 'site.generate'; status: JobStatus; input: Json; state: Json; progress: Json;
  result: Json | null; error: string | null; attempts: number; heartbeat_at: string | null; created_by: string | null;
  created_at: string; finished_at: string | null;
};

export type FinancialStatus = 'pending' | 'authorized' | 'paid' | 'partially_paid' | 'partially_refunded' | 'refunded' | 'voided';
export type FulfillmentStatus = 'unfulfilled' | 'partial' | 'fulfilled' | 'returned';
export type OrderAddress = { name: string; line1: string; line2: string | null; city: string; postal_code: string; region: string | null; country: string };
export type OrderRow = {
  id: string; workspace_id: string; site_id: string | null; number: string; public_token: string; customer_id: string | null;
  email: string | null; phone: string | null; status: 'open' | 'completed' | 'cancelled'; financial_status: FinancialStatus;
  fulfillment_status: FulfillmentStatus; currency: string; subtotal: number; discount_total: number; shipping_total: number;
  tax_total: number; total: number; refunded_total: number; shipping_address: OrderAddress | null; billing_address: Json | null;
  shipping_method: { id: string | null; name: string; amount: number; estimate: string | null } | null; discount_codes: string[];
  tax_lines: { name: string; rate_bps: number; amount: number; inclusive: boolean }[]; source: string; notes: string | null; tags: string[];
  placed_at: string; cancelled_at: string | null; created_at: string; updated_at: string;
  checkout_state: 'awaiting_payment' | 'placed' | 'expired'; payment_method: string | null; expires_at: string | null; cart_id: string | null;
};
export type OrderItemRow = {
  id: string; workspace_id: string; order_id: string; product_id: string | null; variant_id: string | null; title: string;
  variant_title: string | null; sku: string | null; quantity: number; unit_price: number; discount_total: number; tax_total: number;
  total: number; fulfilled_qty: number; image_path: string | null;
};
export type PaymentRow = {
  id: string; workspace_id: string; order_id: string | null; invoice_id: string | null; gateway: string; gateway_ref: string | null;
  status: 'pending' | 'succeeded' | 'failed' | 'refunded' | 'disputed'; amount: number; currency: string; fee: number | null;
  method: string | null; raw: Json | null; created_at: string;
};
export type FulfillmentRow = {
  id: string; workspace_id: string; order_id: string; location_id: string | null; items: Json; carrier: string | null;
  tracking_number: string | null; tracking_url: string | null; status: string; estimated_delivery: string | null;
  shipped_at: string | null; delivered_at: string | null; created_at: string; updated_at: string;
};
export type ManualMethod = { id: string; label: string; instructions: string; enabled: boolean };
export type PaymentSettingsRow = {
  workspace_id: string; manual_methods: ManualMethod[]; stripe_account_id: string | null; stripe_charges_enabled: boolean;
  stripe_details_submitted: boolean; updated_at: string;
};
export type ShippingZoneRow = { id: string; workspace_id: string; name: string; countries: string[] };
export type ShippingRateRow = {
  id: string; workspace_id: string; zone_id: string; name: string; price: number; currency: string; min_subtotal: number | null;
  max_subtotal: number | null; min_weight_grams: number | null; max_weight_grams: number | null; delivery_estimate: string | null;
};
export type TaxRateRow = {
  id: string; workspace_id: string; name: string; country: string | null; region: string | null; rate_bps: number;
  applies_to: 'all' | 'physical' | 'digital' | 'service' | 'shipping'; is_inclusive: boolean; priority: number;
};
export type DiscountRow = {
  id: string; workspace_id: string; code: string | null; type: 'percentage' | 'fixed_amount' | 'free_shipping'; value: number;
  currency: string | null; min_subtotal: number | null; applies_to: Json; usage_limit: number | null; per_customer_limit: number | null;
  used_count: number; starts_at: string; ends_at: string | null; created_at: string;
};
type CustomerRow = {
  id: string; workspace_id: string; email: string | null; phone: string | null; first_name: string | null; last_name: string | null;
  stage: string; orders_count: number; total_spent: number; last_order_at: string | null; accepts_email_marketing: boolean; created_at: string;
};

type Table<Row> = { Row: Row; Insert: Partial<Row>; Update: Partial<Row>; Relationships: [] };

export type Database = {
  public: {
    Tables: {
      workspaces: Table<WorkspaceRow>;
      invitations: Table<InvitationRow>;
      profiles: Table<ProfileRow>;
      roles: Table<RoleRow>;
      assets: Table<AssetRow>;
      collections: Table<CollectionRow>;
      collection_products: Table<CollectionProductRow>;
      brand_kits: Table<BrandKitRow>;
      products: Table<ProductRow>;
      sites: Table<SiteRow>;
      pages: Table<PageRow>;
      page_versions: Table<PageVersionRow>;
      navigation_menus: Table<NavigationMenuRow>;
      jobs: Table<JobRow>;
      orders: Table<OrderRow>;
      order_items: Table<OrderItemRow>;
      payments: Table<PaymentRow>;
      fulfillments: Table<FulfillmentRow>;
      payment_settings: Table<PaymentSettingsRow>;
      shipping_zones: Table<ShippingZoneRow>;
      shipping_rates: Table<ShippingRateRow>;
      tax_rates: Table<TaxRateRow>;
      discounts: Table<DiscountRow>;
      customers: Table<CustomerRow>;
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
          niche: string | null;
          default_locale: string;
          timezone: string;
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
      list_products: {
        Args: { p_workspace: string; p_query?: string | null; p_status?: string | null; p_stock?: string | null; p_sort?: string; p_limit?: number; p_offset?: number };
        Returns: ProductListRow[];
      };
      get_product_detail: { Args: { p_workspace: string; p_product: string }; Returns: ProductDetail | null };
      save_product: { Args: { p_workspace: string; p_product: SaveProductPayload }; Returns: string };
      adjust_inventory: { Args: { p_workspace: string; p_variant: string; p_delta: number; p_reason?: string; p_reference?: string | null }; Returns: number };
      set_inventory: { Args: { p_workspace: string; p_variant: string; p_on_hand: number; p_reason?: string }; Returns: number };
      set_low_stock_threshold: { Args: { p_workspace: string; p_variant: string; p_threshold: number }; Returns: undefined };
      list_inventory: {
        Args: { p_workspace: string; p_query?: string | null; p_filter?: string | null; p_limit?: number; p_offset?: number };
        Returns: InventoryRow[];
      };
      inventory_history: {
        Args: { p_workspace: string; p_variant: string; p_limit?: number };
        Returns: { delta: number; reason: string; actor_name: string; created_at: string }[];
      };
      collection_product_ids: { Args: { p_workspace: string; p_collection: string }; Returns: string[] };
      ai_credit_balance: { Args: { p_workspace: string }; Returns: number };
      ai_reserve: {
        Args: { p_workspace: string; p_task: string; p_module: string; p_credits: number; p_input: Json; p_input_hash: string; p_entity_type?: string | null; p_entity_id?: string | null };
        Returns: string;
      };
      ai_settle: {
        Args: {
          p_generation: string; p_success: boolean; p_credits: number; p_provider: string; p_model: string; p_prompt_version: string;
          p_output?: Json | null; p_error?: string | null; p_input_tokens?: number | null; p_output_tokens?: number | null;
          p_cost_usd_micros?: number | null; p_latency_ms?: number | null;
        };
        Returns: undefined;
      };
      ai_cache_lookup: {
        Args: { p_workspace: string; p_task: string; p_input_hash: string; p_prompt_version: string };
        Returns: { generation_id: string; output: Json }[];
      };
      ai_record_outcome: { Args: { p_generation: string; p_outcome: string }; Returns: undefined };
      create_site: { Args: { p_workspace: string; p_name: string; p_subdomain: string; p_theme: Json; p_pages: Json }; Returns: string };
      create_page: { Args: { p_workspace: string; p_site: string; p_title: string; p_path: string; p_content?: Json | null }; Returns: string };
      claim_job: { Args: { p_job: string; p_max_attempts?: number }; Returns: JobRow[] };
      job_is_stale: { Args: { p_job: string }; Returns: boolean };
      subdomain_available: { Args: { p_subdomain: string }; Returns: boolean };
      apply_brand: {
        Args: { p_workspace: string; p_tagline: string; p_voice: Json; p_colors: Json | null; p_fonts: Json | null; p_niche: string | null };
        Returns: undefined;
      };
      publish_site: { Args: { p_workspace: string; p_site: string }; Returns: string };
      mark_order_paid: { Args: { p_workspace: string; p_order: string }; Returns: undefined };
      fulfill_order: { Args: { p_workspace: string; p_order: string; p_carrier?: string | null; p_tracking?: string | null; p_url?: string | null }; Returns: string };
      cancel_order: { Args: { p_workspace: string; p_order: string; p_restock?: boolean }; Returns: undefined };
      sales_summary: { Args: { p_workspace: string; p_days?: number }; Returns: { revenue: number; orders: number; unpaid: number; to_fulfill: number }[] };
      site_changes: {
        Args: { p_workspace: string; p_site: string };
        Returns: { unpublished_pages: number; theme_changed: boolean; menus_changed: boolean; status: string; published_at: string | null }[];
      };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};
