# 1. System Architecture

## 1.1 Monorepo layout

```
commerceos/
├── apps/
│   ├── dashboard/          # Next.js 15: merchant app (app.commerceos.io) + marketing site
│   ├── storefront/         # Next.js 15: all tenant sites, client portal, checkout return pages
│   └── worker/             # Inngest functions (deployed as a Next.js route handler or standalone)
├── packages/
│   ├── db/                 # Drizzle schema (mirrors supabase/migrations), typed queries, tenant helpers
│   ├── auth/               # session helpers, role/permission matrix, workspace resolution
│   ├── ui/                 # shadcn/ui-based design system (dashboard)
│   ├── blocks/             # page-builder block registry: schema (zod) + React renderers + editor controls
│   ├── ai/                 # AI gateway: providers, task router, prompt registry, metering, moderation
│   ├── payments/           # PaymentGateway interface + stripe, paypal, local adapters
│   ├── integrations/       # shopify, woocommerce, meta, google-ads, tiktok, linkedin, x, pinterest, gbp
│   ├── commerce/           # pricing, tax, discounts, inventory, order state machine (pure TS, unit-tested)
│   ├── invoicing/          # numbering, tax calc, PDF templates (@react-pdf/renderer)
│   ├── seo/                # meta builder, JSON-LD builders, sitemap, audit rules engine
│   ├── email/              # React Email templates + Resend client
│   ├── events/             # typed Inngest event catalog (shared by every app)
│   └── config/             # eslint, tsconfig, tailwind preset
├── supabase/
│   ├── migrations/         # SQL source of truth (schema, RLS, functions, triggers)
│   ├── seed.sql
│   └── tests/              # pgTAP RLS tests
└── turbo.json
```

**Rule:** domain logic (`commerce`, `invoicing`, `seo`) is framework-free TypeScript. Apps only orchestrate. That keeps the hardest logic unit-testable and lets the dashboard, storefront and worker share it.

## 1.2 Runtime components

| Component | Tech | Responsibility | Scaling |
|---|---|---|---|
| Dashboard | Next.js 15 on Vercel (Node runtime) | Authenticated merchant UI, Server Actions for mutations, Route Handlers for webhooks & public API | Serverless, auto |
| Storefront | Next.js 15 on Vercel (Edge middleware + ISR) | Resolve host → site, render pages from block JSON, cart, checkout redirect, client portal | ISR + CDN, on-demand revalidation by tag (`site:{id}`, `product:{id}`) |
| Worker | Inngest functions | Long-running/async work, crons, fan-out, retries | Inngest concurrency keys per `workspace_id` (fairness) |
| Database | Supabase Postgres 15 | System of record, RLS, triggers, `pg_cron` for light housekeeping | Vertical + read replicas; Supavisor pooling |
| Auth | Supabase Auth | Merchant users (email/password, magic link, Google), client-portal customers (magic link, separate audience) | Managed |
| Storage | Supabase Storage (S3) + image CDN | Product images, brand assets, invoice PDFs, imports | Buckets per class, paths prefixed by `workspace_id` |
| Realtime | Supabase Realtime (Postgres changes + broadcast) | New orders, job progress, notifications, collaborative editor presence | Managed |
| Cache / rate-limit | Upstash Redis | Cart sessions, rate limits, idempotency keys, domain → site lookup cache | Serverless |
| Search | Postgres FTS (`tsvector`) → Typesense (V2) | Storefront product search, dashboard global search (⌘K) | — |
| Analytics | `events` table + rollups → Tinybird (V2) | Storefront pageviews, add-to-cart, checkout funnel | — |
| Email / SMS | Resend / Twilio | Transactional & marketing | — |
| Observability | Sentry, Axiom (logs), OpenTelemetry, Inngest dashboard, Checkly (synthetic) | Errors, traces, job health, uptime | — |

## 1.3 Multi-tenancy model

```
agency (optional, white-label)            ← V3
  └── workspace  (the tenant: one business)
        ├── members (user ↔ role)
        ├── sites (1..n; MVP = 1)  ── domains
        ├── catalog, orders, customers, invoices, ...
        └── connections (OAuth tokens for Shopify, Meta, Google, ...)
```

**Isolation**

1. Every tenant table has `workspace_id uuid not null` + an FK to `workspaces`, plus a composite index leading with `workspace_id`.
2. **RLS is enabled on every table.** Policies call `app.is_member(workspace_id)` / `app.has_permission(workspace_id, 'orders.write')`. Both are `security definer` SQL functions that read `workspace_members` for `auth.uid()`.
3. Server code that uses the service role (worker, webhooks) **must** go through `db.forWorkspace(workspaceId)`, a Drizzle wrapper that injects `where workspace_id = $1` and fails closed when it's missing. A lint rule forbids importing the raw service client outside `packages/db`.
4. Storage paths are `/{workspace_id}/...`, and storage RLS checks the first path segment.
5. Inngest events always carry `workspaceId`. Concurrency is keyed `event.data.workspaceId` so one tenant can't starve the rest.
6. Public storefront reads go through **security-definer RPCs / views** that expose only published, non-sensitive columns (`storefront.products_v`). Shoppers never get table access.
7. CI runs pgTAP tests that create two workspaces and assert every table refuses cross-tenant select/insert/update/delete.

**Active workspace resolution (dashboard):** the URL is `/w/{workspaceSlug}/...`. Middleware resolves slug → id, checks membership and puts `workspaceId` into request context. Users with several workspaces get a switcher.

**Host resolution (storefront):**

```
request host ─▶ middleware
   ├─ *.commerceos.store  → subdomain → site
   ├─ custom domain       → Redis cache (domain → site_id, 5 min) → fallback DB `domains`
   ├─ portal.{domain}     → client portal routes
   └─ unknown             → 404 "store not found"
rewrite to /_sites/{siteId}/{path}   (ISR keyed per site)
```

## 1.4 Page builder & site generation architecture

**Data model:** `pages.content` is JSON:

```jsonc
{
  "version": 3,
  "sections": [
    { "id": "s_1", "type": "hero.split", "props": { "heading": "...", "image": {"assetId": "..."}, "cta": {...} },
      "blocks": [ { "id": "b_1", "type": "button", "props": {...} } ],
      "style": { "padding": "lg", "background": "surface", "visibility": { "mobile": true } } }
  ]
}
```

- `@commerceos/blocks` exports a **registry**: `{ type, zodSchema, defaultProps, Render, EditorPanel, aiHints }`.
- The editor in the dashboard renders the site inside an **iframe** that uses the same renderers, and talks to it over `postMessage` (selection, hover, inline text edits). Undo/redo uses an immutable patch history (Immer patches). Autosave goes to `page_versions` every 5 s while there are edits. Publish copies draft → published and revalidates `site:{id}`.
- The theme lives in `sites.theme` (design tokens: colors, fonts, radius, spacing scale) and compiles to CSS variables, so blocks never hard-code colors.
- **Drag-and-drop:** dnd-kit for reordering sections and blocks inside the section tree (MVP). A free-form grid inside sections comes in V2.
- **AI generation** produces JSON that has to pass the zod schemas. Invalid output gets repaired once with the validation errors, then the generator falls back to a template.

**Generation pipeline (Inngest `site/generate`):**

```
1. brief      ← niche, business name, description, location, tone, language, currency
2. brand      → AI: palette (checked for WCAG contrast), font pair from curated list, tagline, voice guide
3. logo       → AI image model: wordmark/monogram, 4 variants → user picks (can skip)
4. sitemap    → choose template family for niche; pages: Home, Shop, Product, About, Contact (+ Services/Booking for service niches)
5. sections   → AI fills each page's sections (structured output against block schemas), in parallel steps
6. products   → AI drafts 6–12 starter products (optional; flagged "sample") with generated images or stock
7. seo        → meta per page, Organization JSON-LD, sitemap
8. persist    → write site, pages, products in one transaction; emit progress via Realtime after each step
```

Each step is an Inngest `step.run`, so a failed image generation retries on its own without re-running the copy.

## 1.5 AI gateway (`@commerceos/ai`)

> **As built (Sprint 2):** one provider adapter, Claude via the official `@anthropic-ai/sdk`, using structured outputs (`client.beta.messages.parse` + zod) and server-side refusal fallbacks (`fallbacks: "default"`). Every task currently routes to `claude-opus-5-5`; the router (`packages/ai/src/router.ts`) is where individual tasks move to other models. Other vendors join as adapters built on their own official SDKs. Metering runs through the `ai_reserve` / `ai_settle` / `ai_cache_lookup` SQL functions: credits are reserved before the call and refunded in full on any failure.

```
feature code ──▶ ai.run({ task: 'product.seo_description', workspaceId, input, brand })
                    │
                    ├─ prompt registry  (versioned templates, per-task output zod schema)
                    ├─ router           (task → provider/model policy, fallback chain)
                    ├─ context          (brand voice, language, banned words, product facts)
                    ├─ guardrails       (input moderation, PII scrub, claim checker for health/finance niches)
                    ├─ metering         (estimate → reserve credits → settle on actual tokens)
                    ├─ cache            (hash(task, input, promptVersion) → result, 7 days)
                    └─ telemetry        (ai_generations row: tokens, latency, cost, model, accepted?)
```

**Default routing policy** (configurable, and changeable without a deploy via `ai_routes` config):

| Task class | Primary | Fallback | Notes |
|---|---|---|---|
| Long-form copy, SEO descriptions, site sections, brand voice | Claude (latest Sonnet-class) | OpenAI | Structured output via tool/JSON schema |
| Short copy at scale (titles, alt text, bullets) in bulk | Small/fast model (Claude Haiku-class / GPT mini-class) | — | Batched; cheapest per item |
| Ad copy variants, hooks, trend-aware social posts | Claude or Grok (A/B by acceptance rate) | OpenAI | Grok optional where trend context helps |
| Images (logos, covers, ad creatives, product backgrounds) | OpenAI image model | Other image provider | Stored to Storage, never hot-linked |
| Video ad creatives (V3) | Video generation provider via adapter | — | Async job, credits-heavy |
| Vision (alt text, product attribute extraction from images) | Claude or OpenAI vision | — | — |
| Embeddings (semantic search, product dedupe) | OpenAI embeddings | — | `pgvector` |

**Metering:** each plan includes monthly AI credits. Every task has a credit cost table (for example, 1 bulk title = 1 credit, 1 image = 20 credits). Bulk jobs reserve credits up front and refund what they don't use. Workspaces can buy top-ups. Hard stop at 0 with a friendly upsell, and never a half-finished bulk job (jobs are chunked and checked per chunk).

**Quality loop:** every generation records whether the user accepted, edited or regenerated it. Acceptance rate per prompt version drives prompt iteration and the A/B routing.

## 1.6 Payments architecture

```ts
interface PaymentGateway {
  id: 'stripe' | 'paypal' | 'mollie' | 'razorpay' | 'paystack' | 'flutterwave' | 'cmi' | 'manual';
  onboard(workspace): Promise<OnboardingLink>;          // KYC / connect flow
  createCheckout(order, opts): Promise<CheckoutSession>; // hosted page or client secret
  createPaymentLink(invoice): Promise<string>;
  refund(payment, amount): Promise<Refund>;
  parseWebhook(req): Promise<NormalizedPaymentEvent>;   // payment.succeeded | failed | refunded | dispute
  capabilities: { currencies: string[]; methods: string[]; recurring: boolean; payouts: boolean };
}
```

- **Stripe Connect (Express accounts by default, Standard as an option):** destination charges with `application_fee_amount` (the platform fee per plan tier). This supports cards, Apple Pay, Google Pay, SEPA, iDEAL, Bancontact, Klarna, etc. through Payment Element / Checkout.
- **PayPal Commerce Platform:** partner referrals for onboarding, Orders v2 API.
- **Local gateways** plug into the adapter (V2+). Pick them by target market.
- **Webhooks** land at `/api/webhooks/{gateway}`. Signatures are verified, the event is stored raw in `webhook_events` (deduped by provider event id), and an Inngest event (`payment/succeeded`) is emitted. **All state changes happen in the worker, idempotently.**
- **SaaS billing:** a separate Stripe account context (the platform's own customers), Stripe Billing with metered prices for AI credit overage, and the customer portal for plan changes.

## 1.7 Domains

1. The user enters `shop.example.com` (or the apex domain).
2. Call the Vercel Domains API to add the domain to the storefront project. The UI shows the DNS records (CNAME `cname.commerceos.store` for subdomains, an A record for apex domains, plus a TXT record for verification).
3. Inngest `domain/verify` polls with backoff (1 min → 24 h). Realtime updates the status badge: `pending_dns → verifying → issuing_cert → active`.
4. When it goes active, set it as primary (optional) and redirect the subdomain to it with a 301. Canonical URLs follow the primary domain.

## 1.8 Background jobs (event catalog excerpt)

| Event | Trigger | Function(s) |
|---|---|---|
| `site/generate.requested` | Onboarding wizard | `generateSite` (multi-step, see §1.4) |
| `import/started` | User uploads CSV / connects Shopify | `runImport` → chunks of 50 → `import/chunk` fan-out → `import/completed` |
| `ai/bulk.requested` | Bulk "Generate content" | `bulkGenerate` (chunked, credit-checked) |
| `payment/succeeded` | Gateway webhook | `markOrderPaid` → `decrementInventory` → `createInvoice` → `sendOrderConfirmation` → `upsertCustomer` |
| `order/fulfilled` | Merchant adds tracking | `sendShippingEmail`, `startTrackingPoll` |
| `tracking/poll` | cron every 4 h per active shipment | Carrier aggregator (e.g. AfterShip / 17TRACK API) → update `shipment_events` |
| `invoice/issued` | Invoice finalized | `renderInvoicePdf` → `emailInvoice` → schedule reminders |
| `invoice/reminder.due` | `step.sleepUntil(due - 3d, due, due + 7d, ...)` | `sendReminder` (cancelled when paid) |
| `social/post.scheduled` | Scheduler (V2) | `step.sleepUntil(publishAt)` → `publishToNetwork` |
| `ads/sync` | cron hourly per connected ad account (V2) | Pull insights → `ad_metrics_daily` |
| `seo/audit.requested` | Manual / weekly cron | Crawl site (internal renderer), run rules, store `seo_issues` |
| `analytics/rollup` | cron hourly + nightly | Aggregate `events` → `metrics_daily` |

## 1.9 Realtime

| Channel | Source | Consumer |
|---|---|---|
| `workspace:{id}:orders` | Postgres changes on `orders` (RLS-filtered) | Dashboard order list, home feed, toast "New order €84.00" |
| `workspace:{id}:jobs` | Broadcast from worker | Progress bars (imports, bulk AI, site generation) |
| `workspace:{id}:notifications` | Postgres changes on `notifications` | Bell icon |
| `page:{id}:presence` | Presence | Editor: who else is editing (V2: soft locking per section) |
| `order:{publicToken}` | Broadcast | Customer tracking page live status |

## 1.10 Public API & webhooks (V2)

- REST API at `api.commerceos.io/v1`, authenticated with workspace API keys (hashed, scoped) and documented in OpenAPI.
- Outgoing webhooks (`order.created`, `invoice.paid`, …): HMAC-signed, retried for 3 days with exponential backoff, plus a delivery log UI.
- Zapier / Make apps sit on top of the same API.

## 1.11 Security & compliance

- **AuthN:** Supabase Auth. MFA (TOTP) is required for Owner/Admin on paid plans. Sessions are httpOnly cookies via `@supabase/ssr`.
- **AuthZ:** a role → permission matrix (`packages/auth/permissions.ts`), mirrored in SQL as `app.has_permission`. UI hides actions, server re-checks, and RLS enforces.
- **Secrets:** OAuth tokens for third parties are encrypted at rest with **pgsodium / Supabase Vault** (`connections.secret_id` → vault). Only the worker decrypts them.
- **Storefront:** CSP with per-request nonces, rate limiting on cart and checkout endpoints, bot protection (Turnstile) on forms, no PII in client bundles.
- **Card data** never touches our servers. Hosted fields and checkout keep us at PCI SAQ-A.
- **GDPR:** data export and delete per customer (from the CRM), per workspace (on account deletion), a DPA, EU-region Supabase project option, a cookie consent banner on storefronts (configurable per region), and the analytics pixel respects consent.
- **Audit log:** `audit_logs` for every privileged mutation (who, what, before/after diff).
- **Backups:** Supabase PITR (7–30 days), plus weekly logical dump to a separate cloud account.

## 1.12 Performance budgets

| Surface | Budget |
|---|---|
| Storefront LCP (p75 mobile) | < 2.0 s |
| Storefront JS (product page) | < 90 KB gz |
| Storefront TTFB (cached) | < 100 ms |
| Dashboard route transition | < 300 ms (RSC streaming + optimistic UI) |
| API p95 | < 300 ms |
| Site generation end-to-end | < 3 min (without logo), progress visible within 2 s |

Techniques: ISR with tag revalidation, `next/image` through an image CDN with AVIF, block-level code splitting, edge middleware kept tiny (just the cached domain lookup), and RSC by default. Client components appear only in the cart and interactive blocks.

## 1.13 Environments & delivery

- **Environments:** `local` (Supabase CLI + Inngest dev server), `preview` (per-PR Vercel deploy + Supabase branch), `staging`, `production`.
- **CI (GitHub Actions):** typecheck, lint, unit (Vitest), RLS tests (pgTAP), e2e (Playwright: onboarding → publish → buy → invoice), migration dry-run, bundle-size check.
- **Migrations:** SQL-first in `supabase/migrations`. Drizzle schema is introspected from it (`drizzle-kit pull`) so there's one source of truth.
- **Feature flags:** a `feature_flags` table + PostHog for gradual rollout per workspace and per plan.
