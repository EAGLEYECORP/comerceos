# 2. Database Schema

The SQL source of truth is **[`supabase/migrations/20261201000000_init.sql`](../supabase/migrations/20261201000000_init.sql)**: 70+ tables, 20 enums, RLS policies, helper functions and the public storefront RPCs. It applies cleanly on Postgres 16 with pgvector. The tenancy RPCs live in [`20261202000000_tenancy_rpcs.sql`](../supabase/migrations/20261202000000_tenancy_rpcs.sql). Isolation is enforced by the SQL suites in [`supabase/tests`](../supabase/tests), which run in CI.

This document explains the model. It doesn't repeat the SQL.

## 2.1 Conventions

| Convention | Rule |
|---|---|
| Keys | `uuid` PKs (`gen_random_uuid()`). Append-only, high-volume tables use `bigint identity` |
| Tenancy | Every tenant table has `workspace_id uuid not null` → `workspaces(id) on delete cascade`, even child tables (so RLS never needs a join) |
| Money | `bigint` minor units + `char(3)` currency. **Never floats.** Percentages are basis points (`2000` = 20%) |
| Time | `timestamptz` everywhere. Workspace `timezone` is used only for display and reporting buckets |
| Soft delete | Only where legally or UX-relevant (`workspaces`, `customers`): `deleted_at` |
| Snapshots | Orders, order items and invoices **copy** titles, prices, addresses and seller/buyer legal info at creation. Later edits to products or settings never change historical documents |
| JSONB | Used for flexible, schema-validated-in-app structures: page content, theme, rules, metadata. Anything filtered or joined on gets a real column |
| Search | Generated `tsvector` columns + GIN. `pg_trgm` for fuzzy matching. `pgvector` for semantic product search and dedupe |
| Numbering | `app.next_number(ws, kind)` gives gap-free, per-workspace sequences (`INV-0001`, `QUO-0001`, `#1001`). Invoices get their number only when **issued**, so drafts never burn numbers (a legal requirement in France and many other countries) |

## 2.2 Domain map (ERD)

```mermaid
erDiagram
  agencies ||--o{ workspaces : "white-labels"
  workspaces ||--o{ workspace_members : has
  roles ||--o{ workspace_members : grants
  workspaces ||--|| subscriptions : billed
  workspaces ||--o{ ai_credit_ledger : meters
  workspaces ||--o{ connections : "OAuth to"

  workspaces ||--o{ sites : owns
  sites ||--o{ domains : "served at"
  sites ||--o{ pages : contains
  pages ||--o{ page_versions : history
  sites }o--|| brand_kits : styled_by
  sites ||--o{ forms : has

  workspaces ||--o{ products : catalogs
  products ||--o{ product_variants : has
  products ||--o{ product_media : shows
  product_media }o--|| assets : uses
  products ||--o{ product_translations : localized
  collections ||--o{ collection_products : groups
  products ||--o{ collection_products : in
  product_variants ||--o{ inventory_levels : stocked
  inventory_locations ||--o{ inventory_levels : at
  product_variants ||--o{ inventory_movements : ledger

  customers ||--o{ customer_addresses : has
  customers ||--o{ crm_activities : timeline
  customers ||--o{ orders : places
  orders ||--o{ order_items : contains
  orders ||--o{ payments : paid_by
  payments ||--o{ refunds : reversed_by
  orders ||--o{ fulfillments : shipped_in
  fulfillments ||--o{ shipment_events : tracked_by

  customers ||--o{ quotes : receives
  customers ||--o{ invoices : billed
  quotes ||--o{ document_items : lines
  invoices ||--o{ document_items : lines
  quotes |o--o| invoices : converts_to
  orders |o--o{ invoices : invoiced_by
  invoices ||--o{ payments : settled_by

  import_jobs ||--o{ import_rows : processes
  import_rows }o--o| products : creates

  social_accounts ||--o{ social_post_targets : publishes
  social_posts ||--o{ social_post_targets : to
  ad_accounts ||--o{ ad_campaigns : runs
  ad_campaigns ||--o{ ad_creatives : uses
  ad_accounts ||--o{ ad_metrics_daily : reports

  sites ||--o{ seo_audits : audited
  seo_audits ||--o{ seo_issues : finds
  seo_keywords ||--o{ seo_rankings : ranks
  sites ||--o{ seo_backlinks : earns

  segments ||--o{ campaigns : targets
```

## 2.3 Table catalogue by module

| Module | Tables | Notes |
|---|---|---|
| **Tenancy & access** | `agencies`, `workspaces`, `profiles`, `roles`, `workspace_members`, `invitations` | System roles (`owner`, `admin`, `staff`, `viewer`) have `workspace_id = null`. Custom roles (V3) are per-workspace rows. Permissions are strings like `orders.write`, with `module.*` and `*` wildcards |
| **Platform** | `subscriptions`, `ai_credit_ledger`, `api_keys`, `connections`, `webhook_events`, `audit_logs`, `notifications` | The credit balance is `sum(delta)` over the append-only ledger. OAuth tokens live in Supabase Vault, referenced by `connections.vault_secret_id`. `webhook_events (provider, external_id)` is unique, so it doubles as an idempotency guard |
| **Sites** | `brand_kits`, `sites`, `domains`, `assets`, `pages`, `page_versions`, `navigation_menus`, `forms` | `pages.draft_content` and `published_content` are separate, so editing never affects the live site until publish. A partial unique index enforces one primary domain per site |
| **CRM** | `customers`, `customer_addresses`, `crm_activities`, `form_submissions` | A lead and a customer are the same record with a different `stage`. `auth_user_id` links a customer to a portal login. `orders_count`, `total_spent` and `last_order_at` are denormalized for list views and segments |
| **Catalog & inventory** | `products`, `product_translations`, `product_variants`, `product_media`, `collections`, `collection_products`, `inventory_locations`, `inventory_levels`, `inventory_movements` | `collections.rules = null` means a manual collection, otherwise a smart one. `inventory_levels.reserved` holds stock during checkout. Every stock change writes an `inventory_movements` row (the audit trail) |
| **Commerce** | `tax_rates`, `shipping_zones`, `shipping_rates`, `discounts`, `exchange_rates`, `carts`, `number_sequences`, `orders`, `order_items`, `payments`, `refunds`, `fulfillments`, `shipment_events` | Orders carry three independent status axes (`status`, `financial_status`, `fulfillment_status`) like Shopify. `public_token` powers the login-free tracking page |
| **Quotes & invoices** | `quotes`, `invoices`, `document_items`, `message_logs` | `document_items` is shared by quotes and invoices (an XOR check). `invoices.kind` covers invoice, credit note and deposit. `amount_due` is a generated column. `seller_snapshot` and `buyer_snapshot` freeze legal identities at issue |
| **Import & AI** | `import_jobs`, `import_rows`, `ai_generations` | Every row keeps its raw source payload for re-runs and error reporting. `ai_generations.outcome` feeds the prompt quality loop |
| **Social** (V2) | `social_accounts`, `social_posts`, `social_post_targets` | One post goes to many networks, each with its own caption override, status and metrics. `setup_status` tracks the guided page-creation flow |
| **Ads** (V2/V3) | `ad_accounts`, `ad_campaigns`, `ad_creatives`, `ad_metrics_daily`, `ad_recommendations` | `ad_metrics_daily.attributed_revenue` joins platform spend with CommerceOS orders via UTM, giving **true ROAS** that doesn't depend on platform-reported conversions |
| **SEO** | `seo_audits`, `seo_issues`, `seo_keywords`, `seo_rankings`, `seo_backlinks` | `seo_issues.auto_fixable` drives the "Fix all" button |
| **Marketing** (V2) | `segments`, `campaigns`, `automations` | Automations are a JSON step graph executed by Inngest |
| **Analytics** | `events` (partitioned by month), `metrics_daily` | Raw events are append-only and partitioned. Dashboards read rollups only |

## 2.4 State machines

**Order**

```
financial:   pending ──▶ authorized ──▶ paid ──▶ partially_refunded ──▶ refunded
                  └──────────────▶ voided
fulfillment: unfulfilled ──▶ partial ──▶ fulfilled ──▶ returned
status:      open ──▶ completed (paid ∧ fulfilled)   open ──▶ cancelled (restock + void/refund)
```

**Shipment:** `label_created → in_transit → out_for_delivery → delivered`, with `exception` and `returned` as side exits.

**Quote:** `draft → sent → viewed → accepted → converted` (into an invoice and/or order) · `declined` · `expired`. A cron job expires quotes when `valid_until < today`.

**Invoice:** `draft → issued (number assigned, PDF rendered, snapshot frozen) → sent → viewed → partially_paid → paid`. `overdue` is set by a nightly job when `due_date < today ∧ amount_due > 0`. `void` only from the unpaid states. A paid invoice is corrected with a **credit note**, never edited.

The transitions are pure functions in `packages/commerce` / `packages/invoicing`, which reject illegal moves. The database stores the result.

## 2.5 Row-Level Security

1. **Members:** each tenant table gets two policies, generated in a loop:
   - `tenant_read`: `for select using (app.has_permission(workspace_id, '<module>.read'))`
   - `tenant_write`: `for all using/with check (app.has_permission(workspace_id, '<module>.write'))`
2. **`app.has_permission`** is `security definer` (so it doesn't recurse into RLS on `workspace_members`). It resolves the caller's role in the workspace and matches the exact permission, `module.*` or `*`.
3. **Service-only tables:** `ai_credit_ledger`, `audit_logs`, `subscriptions` and `webhook_events` have no write policy, so only the service role can write them.
4. **Client portal:** extra `select` policies let a signed-in customer read **their own** orders, items, fulfillments and non-draft quotes and invoices through `app.portal_customer_ids()`.
5. **Shoppers (anon):** no table grants at all. The storefront calls `storefront.*` security-definer RPCs, which return only published data: `resolve_host`, `get_page`, `get_product`, `search_products`, `track_order(token)`.
6. **Storage:** the bucket policy requires `(storage.foldername(name))[1]::uuid` to be a workspace the caller is a member of. Public product images live in a separate public bucket under the same path scheme.

### Verified by test (`supabase/tests/001_rls_isolation.sql`)

| Scenario | Result |
|---|---|
| Owner of A lists products | Sees only A's |
| Owner of B inserts a product into A | `violates row-level security policy` |
| Viewer of A updates a product | 0 rows changed |
| Viewer of A inserts | Rejected |
| Anon resolves `alpha.commerceos.store` and searches | Gets A's published products only |
| Anon requests B's product through A's site | `null` |
| Anon or member queries the `events_default` partition directly | Denied (partitions don't inherit the parent's RLS, so it has its own) |

`002_tenancy_rpcs.sql` covers workspace creation, invitations (hashed tokens, email match, single use), role changes and owner protection. `003_rls_coverage.sql` fails CI if any table lacks RLS or policies, or if `anon` holds a table grant.

## 2.6 Indexing & scale notes

- Every hot list query has an index that leads with `workspace_id` (`orders (workspace_id, placed_at desc)`, `products (workspace_id, status, updated_at desc)`, `invoices (workspace_id, status, due_date)`).
- `events` is partitioned monthly. `pg_cron` creates the next partition and drops raw events older than 13 months once they're rolled up. Move this to Tinybird/ClickHouse past about 50M events/month.
- `inventory_levels` is updated with `update … set on_hand = on_hand - $qty where … and on_hand - reserved >= $qty` (an atomic conditional decrement that can't oversell).
- `number_sequences` row locks serialize numbering per workspace and kind. That holds up well into thousands of invoices per minute per tenant.
- Partial index `fulfillments (status) where status not in ('delivered','returned')` keeps the tracking poller's scan small.
- Large tenants can later move to their own Supabase project. Nothing in the schema assumes a shared database except `exchange_rates`, which is global by design.

## 2.7 Drizzle mapping

`packages/db` holds the Drizzle schema, generated with `drizzle-kit pull` from the migrated database, plus:

```ts
export const forWorkspace = (workspaceId: string) => ({
  products: {
    list: (opts) => db.select().from(products).where(and(eq(products.workspaceId, workspaceId), ...)),
    // ... every accessor injects workspaceId; there is no unscoped accessor
  },
});
```

The dashboard prefers the **user-JWT Supabase client** (RLS enforced) for reads. Server Actions use `forWorkspace` after an explicit permission check. The worker only ever uses `forWorkspace`.
