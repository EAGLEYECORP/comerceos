-- =============================================================================
-- CommerceOS: initial schema
-- Multi-tenant: every tenant table carries workspace_id and is protected by RLS.
-- Money is stored as bigint minor units (cents) + ISO-4217 currency code.
-- =============================================================================

create extension if not exists pgcrypto;
create extension if not exists citext;
create extension if not exists pg_trgm;
create extension if not exists vector;

create schema if not exists app;         -- internal helpers (security definer)
create schema if not exists storefront;  -- public read RPCs for shoppers

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type app.plan_tier          as enum ('free','starter','growth','pro','agency');
create type app.site_status        as enum ('generating','draft','published','suspended');
create type app.domain_status      as enum ('pending_dns','verifying','issuing_cert','active','error');
create type app.product_status     as enum ('draft','active','archived');
create type app.order_status       as enum ('open','completed','cancelled');
create type app.financial_status   as enum ('pending','authorized','paid','partially_paid','partially_refunded','refunded','voided');
create type app.fulfillment_status as enum ('unfulfilled','partial','fulfilled','returned');
create type app.shipment_status    as enum ('label_created','in_transit','out_for_delivery','delivered','exception','returned');
create type app.quote_status       as enum ('draft','sent','viewed','accepted','declined','expired','converted');
create type app.invoice_status     as enum ('draft','issued','sent','viewed','partially_paid','paid','overdue','void');
create type app.payment_status     as enum ('pending','succeeded','failed','refunded','disputed');
create type app.customer_stage     as enum ('lead','prospect','customer','repeat','churned');
create type app.import_source      as enum ('csv','shopify','woocommerce','amazon','aliexpress','url');
create type app.job_status         as enum ('queued','running','completed','failed','cancelled');
create type app.social_network     as enum ('instagram','facebook','tiktok','linkedin','x','pinterest');
create type app.post_status        as enum ('draft','scheduled','publishing','published','failed');
create type app.ad_network         as enum ('meta','google','tiktok');
create type app.campaign_status    as enum ('draft','pending_review','active','paused','completed','error');
create type app.discount_type      as enum ('percentage','fixed_amount','free_shipping');
create type app.channel            as enum ('email','sms');

-- -----------------------------------------------------------------------------
-- Generic helpers
-- -----------------------------------------------------------------------------
create or replace function app.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- array_to_string is STABLE; generated columns need IMMUTABLE.
create or replace function app.join_tags(text[]) returns text
language sql immutable parallel safe as $$ select coalesce(array_to_string($1, ' '), '') $$;

-- =============================================================================
-- 1. Identity, tenancy, access control
-- =============================================================================

-- Agencies own many workspaces and may white-label the dashboard (V3).
create table agencies (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  owner_user_id   uuid not null references auth.users(id),
  branding        jsonb not null default '{}'::jsonb,   -- logo, colors, product name, support email
  dashboard_domain citext unique,                       -- e.g. app.myagency.com
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table profiles (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  full_name    text,
  avatar_url   text,
  locale       text not null default 'en',
  timezone     text not null default 'UTC',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table workspaces (
  id               uuid primary key default gen_random_uuid(),
  agency_id        uuid references agencies(id) on delete set null,
  name             text not null,
  slug             citext not null unique,
  niche            text,
  business_type    text not null default 'ecommerce' check (business_type in ('ecommerce','services','hybrid')),
  country          char(2),
  default_currency char(3) not null default 'USD',
  default_locale   text not null default 'en',
  timezone         text not null default 'UTC',
  legal_info       jsonb not null default '{}'::jsonb,  -- legal name, address, VAT/SIRET, registration no.
  plan             app.plan_tier not null default 'free',
  created_by       uuid not null references auth.users(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz
);

-- System roles have workspace_id null; custom roles (V3) are per workspace.
create table roles (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid references workspaces(id) on delete cascade,
  key           text not null,                 -- owner | admin | staff | viewer | custom-key
  name          text not null,
  permissions   text[] not null default '{}',  -- e.g. {'orders.read','orders.write','*'}
  is_system     boolean not null default false,
  unique (workspace_id, key)
);

create table workspace_members (
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  role_id       uuid not null references roles(id),
  invited_by    uuid references auth.users(id),
  created_at    timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index on workspace_members (user_id);

create table invitations (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  email         citext not null,
  role_id       uuid not null references roles(id),
  token_hash    text not null unique,
  invited_by    uuid not null references auth.users(id),
  expires_at    timestamptz not null default now() + interval '7 days',
  accepted_at   timestamptz,
  created_at    timestamptz not null default now()
);

-- Access helpers (security definer so policies don't recurse into RLS).
create or replace function app.is_member(ws uuid) returns boolean
language sql stable security definer set search_path = public, app as $$
  select exists (select 1 from workspace_members m where m.workspace_id = ws and m.user_id = auth.uid());
$$;

create or replace function app.has_permission(ws uuid, perm text) returns boolean
language sql stable security definer set search_path = public, app as $$
  select exists (
    select 1
    from workspace_members m
    join roles r on r.id = m.role_id
    where m.workspace_id = ws
      and m.user_id = auth.uid()
      and ( '*' = any(r.permissions)
         or perm = any(r.permissions)
         or (split_part(perm, '.', 1) || '.*') = any(r.permissions) )
  );
$$;

insert into roles (workspace_id, key, name, permissions, is_system) values
  (null, 'owner',  'Owner',  '{*}', true),
  (null, 'admin',  'Admin',  '{site.*,catalog.*,orders.*,invoices.*,customers.*,marketing.*,social.*,ads.*,seo.*,analytics.*,settings.*,team.*}', true),
  (null, 'staff',  'Staff',  '{site.*,catalog.*,orders.*,invoices.*,customers.*,marketing.*,social.*,seo.*,analytics.read}', true),
  (null, 'viewer', 'Viewer', '{site.read,catalog.read,orders.read,invoices.read,customers.read,marketing.read,social.read,ads.read,seo.read,analytics.read}', true);

-- SaaS billing & AI credits ----------------------------------------------------
create table subscriptions (
  workspace_id           uuid primary key references workspaces(id) on delete cascade,
  stripe_customer_id     text unique,
  stripe_subscription_id text unique,
  plan                   app.plan_tier not null default 'free',
  status                 text not null default 'active',   -- trialing|active|past_due|canceled
  current_period_end     timestamptz,
  ai_credits_monthly     integer not null default 100,
  updated_at             timestamptz not null default now()
);

-- Append-only ledger; balance = sum(delta).
create table ai_credit_ledger (
  id            bigint generated always as identity primary key,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  delta         integer not null,
  reason        text not null,           -- monthly_grant | topup | reservation | settlement | refund
  reference_id  uuid,                    -- ai_generations.id / job id
  created_at    timestamptz not null default now()
);
create index on ai_credit_ledger (workspace_id, created_at desc);

create table api_keys (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  name          text not null,
  prefix        text not null,           -- shown in UI: cos_live_ab12…
  key_hash      text not null unique,
  scopes        text[] not null default '{}',
  last_used_at  timestamptz,
  created_by    uuid references auth.users(id),
  created_at    timestamptz not null default now(),
  revoked_at    timestamptz
);

-- Third-party OAuth connections; secrets live in Supabase Vault.
create table connections (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references workspaces(id) on delete cascade,
  provider         text not null,        -- shopify|woocommerce|meta|google|tiktok|linkedin|x|pinterest|gbp|stripe|paypal|...
  external_id      text,                 -- shop domain, ad account id, page id...
  display_name     text,
  scopes           text[] not null default '{}',
  vault_secret_id  uuid,                 -- vault.secrets.id holding access/refresh tokens
  expires_at       timestamptz,
  status           text not null default 'active',  -- active|expired|revoked|error
  metadata         jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (workspace_id, provider, external_id)
);

create table webhook_events (
  id            bigint generated always as identity primary key,
  provider      text not null,
  external_id   text not null,
  workspace_id  uuid references workspaces(id) on delete cascade,
  payload       jsonb not null,
  processed_at  timestamptz,
  error         text,
  received_at   timestamptz not null default now(),
  unique (provider, external_id)
);

create table audit_logs (
  id            bigint generated always as identity primary key,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  actor_user_id uuid references auth.users(id),
  action        text not null,            -- e.g. order.refund, member.role_changed
  entity_type   text not null,
  entity_id     uuid,
  diff          jsonb,
  ip            inet,
  created_at    timestamptz not null default now()
);
create index on audit_logs (workspace_id, created_at desc);

create table notifications (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  user_id       uuid references auth.users(id) on delete cascade,  -- null = all members
  kind          text not null,
  title         text not null,
  body          text,
  link          text,
  read_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index on notifications (workspace_id, user_id, created_at desc);

-- =============================================================================
-- 2. Sites, pages, domains, assets
-- =============================================================================
create table brand_kits (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  name          text not null default 'Default',
  logo_asset_id uuid,
  colors        jsonb not null default '{}'::jsonb,  -- {primary, secondary, accent, surface, text}
  fonts         jsonb not null default '{}'::jsonb,  -- {heading, body}
  voice         jsonb not null default '{}'::jsonb,  -- {tone, audience, do[], dont[], banned_words[]}
  tagline       text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table sites (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references workspaces(id) on delete cascade,
  brand_kit_id     uuid references brand_kits(id) on delete set null,
  name             text not null,
  subdomain        citext not null unique,          -- {subdomain}.commerceos.store
  status           app.site_status not null default 'draft',
  template_key     text,
  theme            jsonb not null default '{}'::jsonb,  -- design tokens
  settings         jsonb not null default '{}'::jsonb,  -- checkout, cookie banner, analytics ids, PWA
  locales          text[] not null default '{en}',
  default_locale   text not null default 'en',
  currencies       char(3)[] not null default '{USD}',
  default_currency char(3) not null default 'USD',
  seo_defaults     jsonb not null default '{}'::jsonb,  -- title template, default OG image, robots rules
  published_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index on sites (workspace_id);

create table domains (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references workspaces(id) on delete cascade,
  site_id            uuid not null references sites(id) on delete cascade,
  hostname           citext not null unique,
  is_primary         boolean not null default false,
  status             app.domain_status not null default 'pending_dns',
  verification       jsonb not null default '{}'::jsonb, -- records to show the user
  last_checked_at    timestamptz,
  created_at         timestamptz not null default now()
);
create unique index domains_one_primary on domains (site_id) where is_primary;

create table assets (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  storage_path  text not null,          -- {workspace_id}/assets/{uuid}.{ext}
  mime_type     text not null,
  bytes         bigint,
  width         integer,
  height        integer,
  alt_text      text,
  source        text not null default 'upload', -- upload|ai|import|stock
  ai_generation_id uuid,
  created_at    timestamptz not null default now()
);
create index on assets (workspace_id, created_at desc);

create table pages (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  site_id       uuid not null references sites(id) on delete cascade,
  kind          text not null default 'custom', -- home|shop|product_template|collection_template|about|contact|services|blog|legal|custom
  title         text not null,
  path          text not null,                  -- '/', '/about'
  locale        text not null default 'en',
  draft_content jsonb not null default '{"version":1,"sections":[]}'::jsonb,
  published_content jsonb,
  seo           jsonb not null default '{}'::jsonb,  -- title, description, og_image, canonical, noindex, schema overrides
  is_published  boolean not null default false,
  published_at  timestamptz,
  updated_by    uuid references auth.users(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (site_id, locale, path)
);

create table page_versions (
  id            bigint generated always as identity primary key,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  page_id       uuid not null references pages(id) on delete cascade,
  content       jsonb not null,
  label         text,                    -- 'Published', 'Autosave', 'AI regenerate'
  created_by    uuid references auth.users(id),
  created_at    timestamptz not null default now()
);
create index on page_versions (page_id, created_at desc);

create table navigation_menus (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  site_id       uuid not null references sites(id) on delete cascade,
  key           text not null,           -- header | footer
  locale        text not null default 'en',
  items         jsonb not null default '[]'::jsonb,
  unique (site_id, key, locale)
);

create table forms (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  site_id       uuid not null references sites(id) on delete cascade,
  name          text not null,
  fields        jsonb not null default '[]'::jsonb,
  creates_lead  boolean not null default true,
  created_at    timestamptz not null default now()
);

-- =============================================================================
-- 3. CRM
-- =============================================================================
create table customers (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references workspaces(id) on delete cascade,
  auth_user_id      uuid references auth.users(id) on delete set null, -- client portal login
  email             citext,
  phone             text,
  first_name        text,
  last_name         text,
  company           text,
  tax_id            text,
  stage             app.customer_stage not null default 'lead',
  source            text,                     -- storefront|form|import|manual|social|ads
  tags              text[] not null default '{}',
  locale            text,
  currency          char(3),
  accepts_email_marketing boolean not null default false,
  accepts_sms_marketing   boolean not null default false,
  orders_count      integer not null default 0,
  total_spent       bigint not null default 0,     -- minor units in workspace default currency
  last_order_at     timestamptz,
  custom_fields     jsonb not null default '{}'::jsonb,
  search            tsvector generated always as (
                      to_tsvector('simple'::regconfig, coalesce(first_name,'') || ' ' || coalesce(last_name,'') || ' ' ||
                                            coalesce(email::text,'') || ' ' || coalesce(company,'') || ' ' || coalesce(phone,''))
                    ) stored,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz
);
create unique index customers_ws_email on customers (workspace_id, email) where email is not null and deleted_at is null;
create index on customers using gin (search);
create index on customers (workspace_id, stage);

create table customer_addresses (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  customer_id   uuid not null references customers(id) on delete cascade,
  label         text,
  name          text,
  line1         text not null,
  line2         text,
  city          text not null,
  region        text,
  postal_code   text,
  country       char(2) not null,
  phone         text,
  is_default_shipping boolean not null default false,
  is_default_billing  boolean not null default false
);

create table crm_activities (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  customer_id   uuid not null references customers(id) on delete cascade,
  kind          text not null,   -- note|call|email|task|order|invoice|form_submission|stage_change
  body          text,
  data          jsonb not null default '{}'::jsonb,
  due_at        timestamptz,     -- for tasks
  completed_at  timestamptz,
  actor_user_id uuid references auth.users(id),
  created_at    timestamptz not null default now()
);
create index on crm_activities (customer_id, created_at desc);

create table form_submissions (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  form_id       uuid not null references forms(id) on delete cascade,
  customer_id   uuid references customers(id) on delete set null,
  data          jsonb not null,
  created_at    timestamptz not null default now()
);

-- =============================================================================
-- 4. Catalog & inventory
-- =============================================================================
create table products (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references workspaces(id) on delete cascade,
  kind              text not null default 'physical' check (kind in ('physical','digital','service')),
  status            app.product_status not null default 'draft',
  handle            citext not null,
  title             text not null,
  description_html  text,
  bullets           text[] not null default '{}',
  vendor            text,
  product_type      text,
  tags              text[] not null default '{}',
  options           jsonb not null default '[]'::jsonb,   -- [{name:'Size', values:['S','M']}]
  seo               jsonb not null default '{}'::jsonb,   -- meta_title, meta_description, og_image
  ai_content        jsonb not null default '{}'::jsonb,   -- ad_copy[], social_posts[] drafts
  is_sample         boolean not null default false,       -- generated starter products
  source            app.import_source,
  source_ref        text,                                 -- external id / URL
  embedding         vector(1536),
  search            tsvector generated always as (
                      setweight(to_tsvector('simple'::regconfig, coalesce(title,'')), 'A') ||
                      setweight(to_tsvector('simple'::regconfig, app.join_tags(tags)), 'B') ||
                      setweight(to_tsvector('simple'::regconfig, coalesce(description_html,'')), 'C')
                    ) stored,
  published_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (workspace_id, handle)
);
create index on products using gin (search);
create index on products (workspace_id, status, updated_at desc);

create table product_translations (
  product_id        uuid not null references products(id) on delete cascade,
  workspace_id      uuid not null references workspaces(id) on delete cascade,
  locale            text not null,
  title             text,
  description_html  text,
  bullets           text[],
  seo               jsonb,
  handle            citext,
  primary key (product_id, locale)
);

create table product_variants (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references workspaces(id) on delete cascade,
  product_id       uuid not null references products(id) on delete cascade,
  title            text not null default 'Default',
  sku              text,
  barcode          text,
  option_values    jsonb not null default '{}'::jsonb,  -- {Size:'M', Color:'Red'}
  price            bigint not null check (price >= 0),
  compare_at_price bigint,
  cost             bigint,
  currency         char(3) not null,
  prices           jsonb not null default '{}'::jsonb,  -- manual per-currency overrides {EUR: 1999}
  weight_grams     integer,
  track_inventory  boolean not null default true,
  allow_backorder  boolean not null default false,
  position         integer not null default 0,
  image_asset_id   uuid references assets(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index variants_ws_sku on product_variants (workspace_id, sku) where sku is not null;
create index on product_variants (product_id);

create table product_media (
  product_id    uuid not null references products(id) on delete cascade,
  asset_id      uuid not null references assets(id) on delete cascade,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  position      integer not null default 0,
  primary key (product_id, asset_id)
);

create table collections (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  handle        citext not null,
  title         text not null,
  description_html text,
  rules         jsonb,                   -- null = manual; else smart rules [{field:'tag',op:'eq',value:'summer'}]
  image_asset_id uuid references assets(id) on delete set null,
  seo           jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  unique (workspace_id, handle)
);

create table collection_products (
  collection_id uuid not null references collections(id) on delete cascade,
  product_id    uuid not null references products(id) on delete cascade,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  position      integer not null default 0,
  primary key (collection_id, product_id)
);

create table inventory_locations (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  name          text not null,
  address       jsonb not null default '{}'::jsonb,
  is_default    boolean not null default false
);

create table inventory_levels (
  variant_id    uuid not null references product_variants(id) on delete cascade,
  location_id   uuid not null references inventory_locations(id) on delete cascade,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  on_hand       integer not null default 0,
  reserved      integer not null default 0,     -- in open checkouts
  low_stock_threshold integer not null default 5,
  updated_at    timestamptz not null default now(),
  primary key (variant_id, location_id)
);

create table inventory_movements (
  id            bigint generated always as identity primary key,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  variant_id    uuid not null references product_variants(id) on delete cascade,
  location_id   uuid not null references inventory_locations(id) on delete cascade,
  delta         integer not null,
  reason        text not null,   -- sale|refund|cancel|restock|adjustment|import|transfer
  reference_id  uuid,
  actor_user_id uuid references auth.users(id),
  created_at    timestamptz not null default now()
);
create index on inventory_movements (variant_id, created_at desc);

-- =============================================================================
-- 5. Commerce: pricing rules, carts, orders, payments, fulfillment
-- =============================================================================
create table tax_rates (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  name          text not null,          -- 'TVA 20%'
  country       char(2),
  region        text,
  rate_bps      integer not null,       -- basis points: 2000 = 20%
  applies_to    text not null default 'all', -- all|physical|digital|service|shipping
  is_inclusive  boolean not null default false,
  priority      integer not null default 0
);

create table shipping_zones (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  name          text not null,
  countries     char(2)[] not null
);

create table shipping_rates (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  zone_id       uuid not null references shipping_zones(id) on delete cascade,
  name          text not null,
  price         bigint not null,
  currency      char(3) not null,
  min_subtotal  bigint,
  max_subtotal  bigint,
  min_weight_grams integer,
  max_weight_grams integer,
  delivery_estimate text
);

create table discounts (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  code          citext,                 -- null = automatic discount
  type          app.discount_type not null,
  value         bigint not null,        -- bps for percentage, minor units for fixed
  currency      char(3),
  min_subtotal  bigint,
  applies_to    jsonb not null default '{"all":true}'::jsonb,  -- product/collection ids
  usage_limit   integer,
  per_customer_limit integer,
  used_count    integer not null default 0,
  starts_at     timestamptz not null default now(),
  ends_at       timestamptz,
  created_at    timestamptz not null default now(),
  unique (workspace_id, code)
);

create table exchange_rates (
  base          char(3) not null,
  quote         char(3) not null,
  rate          numeric(18,8) not null,
  fetched_at    timestamptz not null default now(),
  primary key (base, quote)
);

create table carts (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  site_id       uuid not null references sites(id) on delete cascade,
  customer_id   uuid references customers(id) on delete set null,
  email         citext,
  currency      char(3) not null,
  locale        text,
  items         jsonb not null default '[]'::jsonb,  -- [{variant_id, qty}]; priced server-side
  discount_codes text[] not null default '{}',
  recovered_order_id uuid,
  abandoned_notified_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index on carts (workspace_id, updated_at desc);

create table number_sequences (
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  kind          text not null,           -- order|invoice|quote|credit_note
  prefix        text not null default '',
  next_value    bigint not null default 1,
  padding       integer not null default 4,
  primary key (workspace_id, kind)
);

-- Gap-free per-workspace numbering (row lock serialises concurrent callers).
create or replace function app.next_number(ws uuid, k text) returns text
language plpgsql as $$
declare
  seq number_sequences%rowtype;
begin
  insert into number_sequences (workspace_id, kind, prefix)
  values (ws, k, case k when 'invoice' then 'INV-' when 'quote' then 'QUO-' when 'credit_note' then 'CN-' else '#' end)
  on conflict do nothing;

  update number_sequences set next_value = next_value + 1
  where workspace_id = ws and kind = k
  returning * into seq;

  return seq.prefix || lpad((seq.next_value - 1)::text, seq.padding, '0');
end $$;

create table orders (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references workspaces(id) on delete cascade,
  site_id            uuid references sites(id) on delete set null,
  number             text not null,
  public_token       text not null unique default encode(gen_random_bytes(16), 'hex'), -- tracking page
  customer_id        uuid references customers(id) on delete set null,
  email              citext,
  phone              text,
  status             app.order_status not null default 'open',
  financial_status   app.financial_status not null default 'pending',
  fulfillment_status app.fulfillment_status not null default 'unfulfilled',
  currency           char(3) not null,
  presentment_rate   numeric(18,8) not null default 1,    -- to workspace default currency
  subtotal           bigint not null default 0,
  discount_total     bigint not null default 0,
  shipping_total     bigint not null default 0,
  tax_total          bigint not null default 0,
  total              bigint not null default 0,
  refunded_total     bigint not null default 0,
  shipping_address   jsonb,
  billing_address    jsonb,
  shipping_method    jsonb,
  discount_codes     text[] not null default '{}',
  tax_lines          jsonb not null default '[]'::jsonb,
  source             text not null default 'storefront', -- storefront|manual|quote|import|api
  quote_id           uuid,
  notes              text,
  tags               text[] not null default '{}',
  utm                jsonb not null default '{}'::jsonb, -- attribution
  placed_at          timestamptz not null default now(),
  cancelled_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (workspace_id, number)
);
create index on orders (workspace_id, placed_at desc);
create index on orders (customer_id);
create index on orders (workspace_id, financial_status, fulfillment_status);

create table order_items (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  order_id        uuid not null references orders(id) on delete cascade,
  product_id      uuid references products(id) on delete set null,
  variant_id      uuid references product_variants(id) on delete set null,
  title           text not null,       -- snapshot
  variant_title   text,
  sku             text,
  quantity        integer not null check (quantity > 0),
  unit_price      bigint not null,
  discount_total  bigint not null default 0,
  tax_total       bigint not null default 0,
  total           bigint not null,
  fulfilled_qty   integer not null default 0
);
create index on order_items (order_id);

create table payments (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  order_id        uuid references orders(id) on delete set null,
  invoice_id      uuid,                 -- FK added after invoices
  gateway         text not null,        -- stripe|paypal|manual|bank_transfer|...
  gateway_ref     text,                 -- payment_intent / capture id
  status          app.payment_status not null default 'pending',
  amount          bigint not null,
  currency        char(3) not null,
  fee             bigint,
  method          text,                 -- card|sepa|paypal|cash|...
  raw             jsonb,
  created_at      timestamptz not null default now(),
  unique (gateway, gateway_ref)
);

create table refunds (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  payment_id      uuid not null references payments(id) on delete cascade,
  order_id        uuid references orders(id) on delete set null,
  amount          bigint not null,
  reason          text,
  restock         boolean not null default true,
  gateway_ref     text,
  created_by      uuid references auth.users(id),
  created_at      timestamptz not null default now()
);

create table fulfillments (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  order_id        uuid not null references orders(id) on delete cascade,
  location_id     uuid references inventory_locations(id),
  items           jsonb not null,        -- [{order_item_id, qty}]
  carrier         text,
  tracking_number text,
  tracking_url    text,
  status          app.shipment_status not null default 'label_created',
  estimated_delivery date,
  shipped_at      timestamptz,
  delivered_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index on fulfillments (order_id);
create index on fulfillments (status) where status not in ('delivered','returned');

create table shipment_events (
  id              bigint generated always as identity primary key,
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  fulfillment_id  uuid not null references fulfillments(id) on delete cascade,
  status          app.shipment_status not null,
  description     text,
  location        text,
  occurred_at     timestamptz not null,
  raw             jsonb
);
create index on shipment_events (fulfillment_id, occurred_at desc);

-- =============================================================================
-- 6. Quotes & invoices
-- =============================================================================
create table quotes (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  number          text not null,
  public_token    text not null unique default encode(gen_random_bytes(16), 'hex'),
  customer_id     uuid not null references customers(id),
  status          app.quote_status not null default 'draft',
  currency        char(3) not null,
  subtotal        bigint not null default 0,
  discount_total  bigint not null default 0,
  tax_total       bigint not null default 0,
  total           bigint not null default 0,
  tax_lines       jsonb not null default '[]'::jsonb,
  notes           text,
  terms           text,
  valid_until     date,
  accepted_at     timestamptz,
  accepted_signature jsonb,             -- name, ip, user agent, timestamp
  converted_invoice_id uuid,
  converted_order_id   uuid,
  created_by      uuid references auth.users(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (workspace_id, number)
);

create table invoices (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  number          text,                 -- assigned at issue (drafts unnumbered → gap-free)
  kind            text not null default 'invoice' check (kind in ('invoice','credit_note','deposit')),
  public_token    text not null unique default encode(gen_random_bytes(16), 'hex'),
  customer_id     uuid not null references customers(id),
  order_id        uuid references orders(id) on delete set null,
  quote_id        uuid references quotes(id) on delete set null,
  original_invoice_id uuid references invoices(id),  -- for credit notes
  status          app.invoice_status not null default 'draft',
  currency        char(3) not null,
  exchange_rate   numeric(18,8) not null default 1,  -- to workspace default currency
  subtotal        bigint not null default 0,
  discount_total  bigint not null default 0,
  tax_total       bigint not null default 0,
  total           bigint not null default 0,
  amount_paid     bigint not null default 0,
  amount_due      bigint generated always as (total - amount_paid) stored,
  tax_lines       jsonb not null default '[]'::jsonb,
  seller_snapshot jsonb not null default '{}'::jsonb,  -- legal info frozen at issue
  buyer_snapshot  jsonb not null default '{}'::jsonb,
  notes           text,
  terms           text,
  issue_date      date,
  due_date        date,
  payment_link    text,
  pdf_path        text,
  reminder_policy jsonb not null default '{"offsets_days":[-3,0,7,14]}'::jsonb,
  last_reminder_at timestamptz,
  sent_at         timestamptz,
  paid_at         timestamptz,
  voided_at       timestamptz,
  created_by      uuid references auth.users(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (workspace_id, number)
);
create index on invoices (workspace_id, status, due_date);
create index on invoices (customer_id);

create table document_items (     -- shared by quotes and invoices
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  quote_id        uuid references quotes(id) on delete cascade,
  invoice_id      uuid references invoices(id) on delete cascade,
  product_id      uuid references products(id) on delete set null,
  variant_id      uuid references product_variants(id) on delete set null,
  description     text not null,
  quantity        numeric(12,3) not null default 1,
  unit            text,                 -- hour, piece, day
  unit_price      bigint not null,
  discount_bps    integer not null default 0,
  tax_rate_id     uuid references tax_rates(id),
  tax_rate_bps    integer not null default 0,
  total           bigint not null,
  position        integer not null default 0,
  check ((quote_id is null) <> (invoice_id is null))
);
create index on document_items (quote_id);
create index on document_items (invoice_id);

alter table payments add constraint payments_invoice_fk foreign key (invoice_id) references invoices(id) on delete set null;
alter table orders   add constraint orders_quote_fk    foreign key (quote_id)   references quotes(id)   on delete set null;

create table message_logs (       -- every email/SMS sent (transactional + marketing)
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  channel         app.channel not null,
  template        text not null,       -- order_confirmation|invoice_issued|invoice_reminder|campaign:{id}...
  to_address      text not null,
  customer_id     uuid references customers(id) on delete set null,
  entity_type     text,
  entity_id       uuid,
  provider_ref    text,
  status          text not null default 'queued', -- queued|sent|delivered|opened|clicked|bounced|failed
  opened_at       timestamptz,
  clicked_at      timestamptz,
  created_at      timestamptz not null default now()
);
create index on message_logs (workspace_id, created_at desc);
create index on message_logs (entity_type, entity_id);

-- =============================================================================
-- 7. Import & AI generation
-- =============================================================================
create table import_jobs (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  source          app.import_source not null,
  status          app.job_status not null default 'queued',
  input           jsonb not null,       -- file path / shop url / product urls
  mapping         jsonb,                -- CSV column mapping
  options         jsonb not null default '{}'::jsonb, -- {generate_ai:true, optimize_images:true, status:'draft', markup_bps}
  total_rows      integer,
  processed_rows  integer not null default 0,
  failed_rows     integer not null default 0,
  error           text,
  created_by      uuid references auth.users(id),
  started_at      timestamptz,
  finished_at     timestamptz,
  created_at      timestamptz not null default now()
);

create table import_rows (
  id              bigint generated always as identity primary key,
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  job_id          uuid not null references import_jobs(id) on delete cascade,
  row_index       integer not null,
  raw             jsonb not null,
  product_id      uuid references products(id) on delete set null,
  status          text not null default 'pending', -- pending|imported|skipped|failed
  error           text
);
create index on import_rows (job_id, status);

create table ai_generations (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  task            text not null,        -- product.seo_description, site.section, ad.copy, image.logo ...
  prompt_version  text not null,
  provider        text not null,
  model           text not null,
  entity_type     text,
  entity_id       uuid,
  input           jsonb not null,
  output          jsonb,
  input_tokens    integer,
  output_tokens   integer,
  cost_usd_micros bigint,
  credits         integer not null default 0,
  latency_ms      integer,
  outcome         text,                 -- accepted|edited|regenerated|discarded
  error           text,
  created_by      uuid references auth.users(id),
  created_at      timestamptz not null default now()
);
create index on ai_generations (workspace_id, created_at desc);
create index on ai_generations (entity_type, entity_id);

-- =============================================================================
-- 8. Social media (V2)
-- =============================================================================
create table social_accounts (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  network         app.social_network not null,
  connection_id   uuid references connections(id) on delete set null,
  handle          text,
  external_id     text,
  profile         jsonb not null default '{}'::jsonb,  -- generated bio, avatar asset, cover asset
  setup_status    text not null default 'planned',     -- planned|assets_ready|created|connected|profile_applied
  followers       integer,
  created_at      timestamptz not null default now(),
  unique (workspace_id, network, external_id)
);

create table social_posts (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  caption         text,
  media           jsonb not null default '[]'::jsonb,  -- [{asset_id, kind}]
  product_id      uuid references products(id) on delete set null,
  status          app.post_status not null default 'draft',
  scheduled_at    timestamptz,
  ai_generation_id uuid references ai_generations(id) on delete set null,
  created_by      uuid references auth.users(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index on social_posts (workspace_id, scheduled_at);

create table social_post_targets (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references workspaces(id) on delete cascade,
  post_id           uuid not null references social_posts(id) on delete cascade,
  social_account_id uuid not null references social_accounts(id) on delete cascade,
  caption_override  text,
  status            app.post_status not null default 'scheduled',
  external_post_id  text,
  permalink         text,
  metrics           jsonb not null default '{}'::jsonb,   -- likes, comments, shares, reach
  error             text,
  published_at      timestamptz
);

-- =============================================================================
-- 9. Ads (V2 read, V3 write)
-- =============================================================================
create table ad_accounts (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  network         app.ad_network not null,
  connection_id   uuid references connections(id) on delete set null,
  external_id     text not null,
  name            text,
  currency        char(3),
  timezone        text,
  unique (workspace_id, network, external_id)
);

create table ad_campaigns (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  ad_account_id   uuid not null references ad_accounts(id) on delete cascade,
  external_id     text,
  name            text not null,
  objective       text,                 -- sales|traffic|leads|awareness
  status          app.campaign_status not null default 'draft',
  daily_budget    bigint,
  lifetime_budget bigint,
  targeting       jsonb not null default '{}'::jsonb,
  starts_at       timestamptz,
  ends_at         timestamptz,
  managed_by_cos  boolean not null default false,  -- created in CommerceOS (vs imported)
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table ad_creatives (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  campaign_id     uuid references ad_campaigns(id) on delete cascade,
  product_id      uuid references products(id) on delete set null,
  format          text not null,        -- image|video|carousel
  headline        text,
  primary_text    text,
  description     text,
  cta             text,
  media           jsonb not null default '[]'::jsonb,
  variant_group   text,                 -- A/B group key
  external_id     text,
  ai_generation_id uuid references ai_generations(id) on delete set null,
  created_at      timestamptz not null default now()
);

create table ad_metrics_daily (
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  ad_account_id   uuid not null references ad_accounts(id) on delete cascade,
  campaign_external_id text not null,
  creative_external_id text not null default '',
  date            date not null,
  impressions     bigint not null default 0,
  clicks          bigint not null default 0,
  spend           bigint not null default 0,      -- minor units, account currency
  conversions     numeric(12,2) not null default 0,
  conversion_value bigint not null default 0,
  attributed_revenue bigint not null default 0,   -- from CommerceOS orders via UTM
  primary key (ad_account_id, campaign_external_id, creative_external_id, date)
);
create index on ad_metrics_daily (workspace_id, date);

create table ad_recommendations (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  campaign_id     uuid references ad_campaigns(id) on delete cascade,
  kind            text not null,        -- budget_shift|pause_creative|ab_test|audience
  rationale       text not null,
  payload         jsonb not null,
  status          text not null default 'open', -- open|applied|dismissed
  created_at      timestamptz not null default now()
);

-- =============================================================================
-- 10. SEO
-- =============================================================================
create table seo_audits (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  site_id         uuid not null references sites(id) on delete cascade,
  status          app.job_status not null default 'queued',
  score           integer,
  pages_crawled   integer,
  cwv             jsonb,                -- {lcp, inp, cls} per template
  started_at      timestamptz,
  finished_at     timestamptz,
  created_at      timestamptz not null default now()
);

create table seo_issues (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  audit_id        uuid not null references seo_audits(id) on delete cascade,
  rule            text not null,        -- missing_meta_description, duplicate_title, image_missing_alt ...
  severity        text not null check (severity in ('critical','warning','info')),
  url             text not null,
  entity_type     text,
  entity_id       uuid,
  details         jsonb not null default '{}'::jsonb,
  auto_fixable    boolean not null default false,
  fixed_at        timestamptz
);
create index on seo_issues (audit_id, severity);

create table seo_keywords (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  site_id         uuid references sites(id) on delete cascade,
  keyword         text not null,
  locale          text not null default 'en',
  country         char(2),
  volume          integer,
  difficulty      integer,
  cpc_micros      bigint,
  target_url      text,
  tracked         boolean not null default false,
  created_at      timestamptz not null default now(),
  unique (workspace_id, keyword, locale, country)
);

create table seo_rankings (
  keyword_id      uuid not null references seo_keywords(id) on delete cascade,
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  date            date not null,
  position        integer,
  url             text,
  primary key (keyword_id, date)
);

create table seo_backlinks (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  site_id         uuid not null references sites(id) on delete cascade,
  source_url      text not null,
  target_url      text not null,
  anchor          text,
  domain_rating   integer,
  is_dofollow     boolean,
  first_seen      date,
  last_seen       date,
  lost_at         date,
  unique (site_id, source_url, target_url)
);

-- =============================================================================
-- 11. Marketing (email/SMS)
-- =============================================================================
create table segments (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  name            text not null,
  rules           jsonb not null,       -- [{field:'total_spent',op:'gt',value:10000}, ...]
  cached_count    integer,
  created_at      timestamptz not null default now()
);

create table campaigns (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  channel         app.channel not null,
  name            text not null,
  segment_id      uuid references segments(id) on delete set null,
  subject         text,
  preview_text    text,
  content         jsonb not null default '{}'::jsonb,  -- email block JSON / SMS text
  status          text not null default 'draft',       -- draft|scheduled|sending|sent|cancelled
  scheduled_at    timestamptz,
  sent_at         timestamptz,
  stats           jsonb not null default '{}'::jsonb,  -- sent, delivered, opens, clicks, revenue
  created_at      timestamptz not null default now()
);

create table automations (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  name            text not null,
  trigger         jsonb not null,       -- {event:'cart.abandoned', delay:'1h'}
  steps           jsonb not null,       -- [{type:'email', template}, {type:'wait', duration:'1d'}, {type:'condition',...}]
  is_active       boolean not null default false,
  stats           jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);

-- =============================================================================
-- 12. Analytics
-- =============================================================================
create table events (
  id              bigint generated always as identity,
  workspace_id    uuid not null,
  site_id         uuid not null,
  occurred_at     timestamptz not null default now(),
  name            text not null,        -- page_view|product_view|add_to_cart|checkout_started|purchase
  session_id      text,
  visitor_id      text,
  customer_id     uuid,
  path            text,
  referrer        text,
  utm             jsonb,
  device          text,
  country         char(2),
  props           jsonb,
  primary key (occurred_at, id)
) partition by range (occurred_at);
create table events_default partition of events default;   -- monthly partitions created by pg_cron
create index on events (workspace_id, occurred_at desc);

create table metrics_daily (
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  site_id         uuid,
  date            date not null,
  metric          text not null,        -- sessions|orders|revenue|aov|conversion_rate|ad_spend|roas|followers|engagement
  dimension       text not null default '',  -- '' | channel:organic | network:meta ...
  value           numeric not null,
  primary key (workspace_id, date, metric, dimension)
);

-- =============================================================================
-- 13. Triggers, RLS
-- =============================================================================

-- updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['agencies','profiles','workspaces','brand_kits','sites','pages','customers','products',
                           'product_variants','carts','orders','fulfillments','quotes','invoices','social_posts',
                           'ad_campaigns','connections']
  loop
    execute format('create trigger touch_%1$s before update on %1$I for each row execute function app.touch_updated_at()', t);
  end loop;
end $$;

-- Tenant tables → (table, permission module). One select + one write policy per table.
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('brand_kits','site'), ('sites','site'), ('domains','site'), ('assets','site'), ('pages','site'),
      ('page_versions','site'), ('navigation_menus','site'), ('forms','site'),
      ('customers','customers'), ('customer_addresses','customers'), ('crm_activities','customers'), ('form_submissions','customers'),
      ('products','catalog'), ('product_translations','catalog'), ('product_variants','catalog'), ('product_media','catalog'),
      ('collections','catalog'), ('collection_products','catalog'), ('inventory_locations','catalog'),
      ('inventory_levels','catalog'), ('inventory_movements','catalog'), ('import_jobs','catalog'), ('import_rows','catalog'),
      ('tax_rates','settings'), ('shipping_zones','settings'), ('shipping_rates','settings'), ('discounts','marketing'),
      ('carts','orders'), ('orders','orders'), ('order_items','orders'), ('payments','orders'), ('refunds','orders'),
      ('fulfillments','orders'), ('shipment_events','orders'),
      ('quotes','invoices'), ('invoices','invoices'), ('document_items','invoices'), ('number_sequences','invoices'),
      ('message_logs','marketing'), ('segments','marketing'), ('campaigns','marketing'), ('automations','marketing'),
      ('ai_generations','catalog'),
      ('social_accounts','social'), ('social_posts','social'), ('social_post_targets','social'),
      ('ad_accounts','ads'), ('ad_campaigns','ads'), ('ad_creatives','ads'), ('ad_metrics_daily','ads'), ('ad_recommendations','ads'),
      ('seo_audits','seo'), ('seo_issues','seo'), ('seo_keywords','seo'), ('seo_rankings','seo'), ('seo_backlinks','seo'),
      ('metrics_daily','analytics'), ('events','analytics'),
      ('connections','settings'), ('api_keys','settings'), ('audit_logs','settings'), ('ai_credit_ledger','settings'),
      ('subscriptions','settings')
    ) as v(tbl, module)
  loop
    execute format('alter table %I enable row level security', r.tbl);
    execute format(
      'create policy tenant_read on %I for select to authenticated using (app.has_permission(workspace_id, %L))',
      r.tbl, r.module || '.read');
    execute format(
      'create policy tenant_write on %I for all to authenticated using (app.has_permission(workspace_id, %L)) with check (app.has_permission(workspace_id, %L))',
      r.tbl, r.module || '.write', r.module || '.write');
  end loop;
end $$;

-- Ledger, audit log and billing are written only by the service role (worker/webhooks).
drop policy tenant_write on ai_credit_ledger;
drop policy tenant_write on audit_logs;
drop policy tenant_write on subscriptions;

-- Core tenancy tables
alter table workspaces enable row level security;
create policy ws_read   on workspaces for select to authenticated using (app.is_member(id));
create policy ws_update on workspaces for update to authenticated using (app.has_permission(id, 'settings.write'));
create policy ws_insert on workspaces for insert to authenticated with check (created_by = auth.uid());

alter table workspace_members enable row level security;
create policy wm_read  on workspace_members for select to authenticated using (app.is_member(workspace_id));
create policy wm_write on workspace_members for all    to authenticated
  using (app.has_permission(workspace_id, 'team.write')) with check (app.has_permission(workspace_id, 'team.write'));

alter table invitations enable row level security;
create policy inv_all on invitations for all to authenticated
  using (app.has_permission(workspace_id, 'team.write')) with check (app.has_permission(workspace_id, 'team.write'));

alter table roles enable row level security;
create policy roles_read  on roles for select to authenticated using (workspace_id is null or app.is_member(workspace_id));
create policy roles_write on roles for all to authenticated
  using (workspace_id is not null and app.has_permission(workspace_id, 'team.write'))
  with check (workspace_id is not null and app.has_permission(workspace_id, 'team.write'));

alter table profiles enable row level security;
create policy profile_self on profiles for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table notifications enable row level security;
create policy notif_read on notifications for select to authenticated
  using (app.is_member(workspace_id) and (user_id is null or user_id = auth.uid()));
create policy notif_mark on notifications for update to authenticated
  using (app.is_member(workspace_id) and (user_id is null or user_id = auth.uid()));

alter table agencies enable row level security;
create policy agency_owner on agencies for all to authenticated
  using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());

alter table webhook_events enable row level security;   -- service role only
alter table exchange_rates enable row level security;
create policy fx_read on exchange_rates for select using (true);

-- Client portal: customers (signed in via magic link) read their own documents.
create or replace function app.portal_customer_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from customers where auth_user_id = auth.uid() and deleted_at is null;
$$;

create policy portal_self      on customers     for select to authenticated using (auth_user_id = auth.uid());
create policy portal_orders    on orders        for select to authenticated using (customer_id in (select app.portal_customer_ids()));
create policy portal_items     on order_items   for select to authenticated using (order_id in (select id from orders where customer_id in (select app.portal_customer_ids())));
create policy portal_fulfill   on fulfillments  for select to authenticated using (order_id in (select id from orders where customer_id in (select app.portal_customer_ids())));
create policy portal_invoices  on invoices      for select to authenticated using (customer_id in (select app.portal_customer_ids()) and status <> 'draft');
create policy portal_quotes    on quotes        for select to authenticated using (customer_id in (select app.portal_customer_ids()) and status <> 'draft');
create policy portal_doc_items on document_items for select to authenticated using (
  invoice_id in (select id from invoices where customer_id in (select app.portal_customer_ids()) and status <> 'draft')
  or quote_id in (select id from quotes where customer_id in (select app.portal_customer_ids()) and status <> 'draft'));

-- =============================================================================
-- 14. Storefront public read API (shoppers never touch tables directly)
-- =============================================================================
create or replace function storefront.resolve_host(host text)
returns table (site_id uuid, workspace_id uuid, primary_hostname text)
language sql stable security definer set search_path = public as $$
  select s.id, s.workspace_id,
         coalesce((select d2.hostname::text from domains d2 where d2.site_id = s.id and d2.is_primary and d2.status = 'active'),
                  s.subdomain || '.commerceos.store')
  from sites s
  left join domains d on d.site_id = s.id and d.hostname = host::citext and d.status = 'active'
  where s.status = 'published'
    and (d.id is not null or host = s.subdomain || '.commerceos.store')
  limit 1;
$$;

create or replace function storefront.get_page(p_site uuid, p_path text, p_locale text default null)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'title', p.title, 'content', p.published_content, 'seo', p.seo, 'kind', p.kind)
  from pages p join sites s on s.id = p.site_id
  where p.site_id = p_site and p.path = p_path and p.is_published and s.status = 'published'
    and p.locale = coalesce(p_locale, s.default_locale)
  limit 1;
$$;

create or replace function storefront.get_product(p_site uuid, p_handle text, p_locale text default null)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', pr.id, 'handle', pr.handle,
    'title', coalesce(t.title, pr.title),
    'description_html', coalesce(t.description_html, pr.description_html),
    'bullets', coalesce(t.bullets, pr.bullets),
    'options', pr.options, 'seo', coalesce(t.seo, pr.seo),
    'media', (select coalesce(jsonb_agg(jsonb_build_object('path', a.storage_path, 'alt', a.alt_text, 'w', a.width, 'h', a.height) order by pm.position), '[]')
              from product_media pm join assets a on a.id = pm.asset_id where pm.product_id = pr.id),
    'variants', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', v.id, 'title', v.title, 'options', v.option_values, 'price', v.price,
                    'compare_at_price', v.compare_at_price, 'currency', v.currency, 'prices', v.prices,
                    'available', (not v.track_inventory) or v.allow_backorder or
                                 coalesce((select sum(il.on_hand - il.reserved) from inventory_levels il where il.variant_id = v.id), 0) > 0
                 ) order by v.position), '[]')
                 from product_variants v where v.product_id = pr.id))
  from sites s
  join products pr on pr.workspace_id = s.workspace_id
  left join product_translations t on t.product_id = pr.id and t.locale = p_locale
  where s.id = p_site and s.status = 'published' and pr.status = 'active' and pr.handle = p_handle::citext
  limit 1;
$$;

create or replace function storefront.search_products(p_site uuid, q text, lim int default 24, off int default 0)
returns table (id uuid, handle text, title text, price bigint, currency char(3), image text)
language sql stable security definer set search_path = public as $$
  select pr.id, pr.handle::text, pr.title,
         (select min(v.price) from product_variants v where v.product_id = pr.id),
         (select v.currency from product_variants v where v.product_id = pr.id order by v.position limit 1),
         (select a.storage_path from product_media pm join assets a on a.id = pm.asset_id where pm.product_id = pr.id order by pm.position limit 1)
  from sites s join products pr on pr.workspace_id = s.workspace_id
  where s.id = p_site and s.status = 'published' and pr.status = 'active'
    and (q is null or q = '' or pr.search @@ websearch_to_tsquery('simple', q) or pr.title % q)
  order by case when q is null or q = '' then 0 else ts_rank(pr.search, websearch_to_tsquery('simple', q)) end desc,
           pr.published_at desc nulls last
  limit least(lim, 100) offset off;
$$;

-- Public order tracking by unguessable token (no login required).
create or replace function storefront.track_order(p_token text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'number', o.number, 'status', o.status, 'financial_status', o.financial_status,
    'fulfillment_status', o.fulfillment_status, 'placed_at', o.placed_at, 'total', o.total, 'currency', o.currency,
    'items', (select jsonb_agg(jsonb_build_object('title', oi.title, 'variant', oi.variant_title, 'qty', oi.quantity)) from order_items oi where oi.order_id = o.id),
    'shipments', (select coalesce(jsonb_agg(jsonb_build_object(
        'carrier', f.carrier, 'tracking_number', f.tracking_number, 'tracking_url', f.tracking_url,
        'status', f.status, 'estimated_delivery', f.estimated_delivery,
        'events', (select coalesce(jsonb_agg(jsonb_build_object('status', e.status, 'description', e.description, 'location', e.location, 'at', e.occurred_at) order by e.occurred_at desc), '[]')
                   from shipment_events e where e.fulfillment_id = f.id))), '[]')
      from fulfillments f where f.order_id = o.id))
  from orders o where o.public_token = p_token;
$$;

grant usage on schema storefront to anon, authenticated;
grant execute on all functions in schema storefront to anon, authenticated;
revoke execute on all functions in schema app from public;
grant  execute on function app.is_member(uuid), app.has_permission(uuid, text), app.portal_customer_ids() to authenticated;
grant  execute on function app.join_tags(text[]), app.touch_updated_at() to authenticated, anon;
grant  usage on schema app to authenticated, anon;

-- Shoppers use storefront.* RPCs only: remove Supabase's default anon table grants.
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
