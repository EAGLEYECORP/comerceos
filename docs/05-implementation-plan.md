# 5. Step-by-Step Implementation Plan

**Team assumption for the timeline:** 4 full-stack engineers, 1 product designer, 1 PM/founder (with fractional QA from week 8). Sprints are 2 weeks.
**MVP target:** 8 sprints (16 weeks) to public beta, then 2 hardening sprints to GA.

Each step lists its deliverables and a **definition of done (DoD)**. Steps within a sprint can run in parallel. Steps across sprints are mostly sequential.

---

## Phase 0: Week 0 (before sprint 1): accounts & long-lead items

These have external lead times, so start them on day 1 even though the features come later.

| Item | Why now |
|---|---|
| Stripe platform account + Connect application (Express) | Platform review + risk review |
| Meta app (Pages, Instagram, Marketing API) → submit for Advanced Access | App review takes 2–6 weeks, needed for V2 |
| Google Cloud project: Ads API developer token (apply for Standard), Search Console API, Business Profile API access request | Approval queues |
| TikTok for Developers (Content Posting + Marketing API), LinkedIn Marketing Developer Platform, X API (Basic tier), Pinterest app | App reviews |
| Shopify Partner account + public app (for Admin API import) | Required for OAuth import |
| Vercel team (Pro), Supabase org (Pro, EU + US projects), Inngest, Resend (domain), Upstash, Sentry, PostHog | Infra |
| Trademark/domain: `commerceos.io`, `commerceos.store` (wildcard DNS) | Storefront subdomains |
| Legal: Terms, Privacy, DPA, AUP (prohibited products), cookie policy | Needed before taking payments |

---

## Sprint 1 (W1–2): Foundation

> **Status: done.** Deferred: Sentry/PostHog wiring (needs accounts).

1. **Monorepo scaffold**
   ```bash
   pnpm dlx create-turbo@latest commerceos --package-manager pnpm
   # apps: dashboard, storefront (create-next-app@15, TS, Tailwind, App Router, src/)
   # packages: ui (shadcn init), db, auth, config, events, blocks, ai, commerce, invoicing, seo, email, payments, integrations
   ```
   Shared `tsconfig` (strict, `noUncheckedIndexedAccess`), ESLint (with a custom rule banning the raw service-role client outside `packages/db`), Prettier, Vitest, Playwright.
2. **Supabase**: `supabase init`. Apply `20261201000000_init.sql`. `supabase gen types typescript`. `drizzle-kit pull` → `packages/db`. Seed script (demo workspace with products, orders, invoices).
3. **CI** (GitHub Actions): install → typecheck → lint → unit → spin up Supabase (CLI) → apply migrations → SQL test suites in `supabase/tests` (Postgres + pgvector service container) → build. Preview deploys per PR on Vercel with Supabase branching.
4. **Auth & tenancy**: signup/login (email + Google), `@supabase/ssr` cookies, middleware resolving `/w/[ws]` → membership check, workspace creation (creates the owner membership, default location, number sequences and subscription row in one transaction), workspace switcher, invitations (email via Resend, accept flow), roles.
5. **App shell**: sidebar, top bar, ⌘K skeleton (navigation only), theme (light/dark), toasts, empty states, `DataTable` v1.
6. **Observability**: Sentry (both apps), Axiom log drain, PostHog (product analytics + feature flags).

**DoD:** a user can sign up, create a workspace, invite a teammate with the Viewer role, and the teammate can't mutate anything (UI and RLS). CI is green with RLS tests.

## Sprint 2 (W3–4): Catalog, media, AI gateway v1

> **Status: done**, with these deviations:
> - Images are processed with sharp inside the upload action (EXIF orientation, metadata stripped, max 2048px, WebP), not in a worker. The **Inngest worker** moves to Sprint 4, where site generation is its first real user.
> - The AI gateway uses the official Anthropic SDK rather than the Vercel AI SDK (see architecture §1.5). Moderation is covered by the provider's refusals and a claims/banned-words check that triggers one rewrite.
> - Products list is table-only (no grid view yet).
> - The DoD's "under 15 s" for AI generation needs an API key to measure; without one, the flow is verified end to end up to the provider call (refund on failure included).

1. **Assets**: Storage buckets (`public-media`, `private`), upload via signed URLs, image pipeline (sharp in worker: resize set, AVIF/WebP, EXIF strip), MediaPicker component.
2. **Products**: list (table + grid, filters, search via FTS), editor (title, rich text, bullets, media, options & variants generator, pricing, SEO tab), collections (manual + smart rules), inventory levels on variants, movements ledger, low-stock threshold.
3. **AI gateway** (`packages/ai`): provider adapters (Anthropic, OpenAI, xAI) via the Vercel AI SDK, task registry with zod output schemas, router config, credit metering (reserve → settle), `ai_generations` logging, response cache, moderation hook, brand-voice context builder.
4. **Product AI actions**: ✨ per field + "Generate all", diff preview, accept/edit/regenerate tracking, alt text (vision).
5. **Inngest** setup in `apps/worker`: event catalog in `packages/events`, local dev server, per-workspace concurrency keys, failure → Sentry + notification.

**DoD:** create a product with 3 variants and 4 images, generate all AI fields in under 15 s, credits deducted correctly, and the generation logged with its outcome.

## Sprint 3 (W5–6): Page builder & storefront renderer

> **Status: done.** Measured: publish → live store in ~3 s; Lighthouse (mobile) on product, home, collection, about and contact pages: Performance 92–99, Accessibility 100, Best Practices 100, SEO 100. Deviations:
> - 20 of the 25 planned sections (no countdown, map, custom code, spacer, blog list yet).
> - Undo/redo keeps full snapshots (pages are small) rather than Immer patches; autosave writes the draft only, and a version is recorded on each publish (restore from the editor's Page tab).
> - Starter pages come from a fixed template until the AI generator (Sprint 4). Euro-specific sample copy was removed in Sprint 4.
> - Lessons: tenant routes live in `app/tenant` (folders starting with `_` are private in the App Router); the storefront sets `htmlLimitedBots: /.*/` so metadata is always in `<head>`.

1. **`packages/blocks`**: block registry contract, 25 MVP sections with zod schemas + renderers + editor panels, theme tokens → CSS variables.
2. **Storefront app**: middleware host resolution (Redis-cached `storefront.resolve_host`), `/_sites/[siteId]/[[...path]]` rewrite, pages from `get_page`, product and collection templates, search, ISR with `revalidateTag`, image CDN, SEO head builder, `sitemap.xml`/`robots.txt` routes, PWA manifest + service worker.
3. **Editor**: full-screen layout, section tree with dnd-kit, iframe preview with the `postMessage` protocol (select/hover/inline edit), right settings panel auto-generated from zod schemas (with custom controls), undo/redo (Immer patches), autosave → `page_versions`, publish → revalidate.
4. **Theme editor & navigation editor.**

**DoD:** edit the homepage, reorder sections, change theme colors, publish, and the live subdomain reflects the change in under 5 s. Product page Lighthouse mobile scores Performance ≥ 90 and SEO ≥ 95.

## Sprint 4 (W7–8): AI site generator & onboarding

1. **Template families** (6): section compositions + art direction per niche, stored as JSON templates.
2. **`site/generate` workflow** (multi-step Inngest): brief → brand (palette with WCAG check, font pair, tagline, voice) → optional logo (image model, 4 variants) → page plans → section copy (structured output against block schemas, parallel steps, repair-on-invalid) → sample products with images → SEO meta → persist. Realtime progress broadcast.
3. **Onboarding wizard** (steps 1–4 + generating screen + preview + publish), plus "Regenerate section with instruction" in the editor.
4. **Legal pages generator** (terms, privacy, returns, imprint) from business info + country.
5. **Setup checklist** in the sidebar.

**DoD:** 20 test runs across 6 niches give a publishable site every time (manual quality rubric ≥ 4/5 on 80%). Median generation time is under 3 min. Killing the worker mid-run resumes correctly.

> **Status: done**, verified end to end (`e2e/launch.cjs`, in CI): a new workspace lands in the wizard, the generated site publishes with its pages, legal pages and sample products live on the store; the dashboard is killed mid-generation and the job resumes from its last finished step with no duplicate site, products or AI calls. The template path takes about 3 s including the wizard; resuming after a crash waits out the 45 s heartbeat window. Deviations:
> - **Durable jobs without Inngest** (needs a cloud account): a `jobs` table with per-step outputs, `claim_job` (row lock, 45 s heartbeat staleness, attempt cap) and a runner started with `after()` that acts as the signed-in user, so RLS applies. The wizard polls and re-claims a stale job. Steps are idempotent at their side effects (site creation reuses a site created before a crash; products skip existing handles). Inngest can replace the runner later; the step functions don't change.
> - **The look is chosen interactively** (step 2 of the wizard: three AI directions, contrast-checked with one repair; designer presets when AI is unavailable), so the job starts with the brand decided. Steps run in sequence, not in parallel, to keep progress readable and credits predictable.
> - **No logo or product images**: there is no image model yet. The store name is the wordmark; sample products have no photos.
> - **The model writes copy, never layout**: a per-page output schema is derived from the blocks' field declarations (text, link labels, list items, icons), merged into the family template and clamped to field limits. Testimonials, figures and prices stay as editable examples, never generated.
> - **Legal pages are deterministic templates** (EN/FR; EU withdrawal right, GDPR, French legal notice), not AI-written. Missing details are [placeholders] the setup checklist flags.
> - **Without AI** every step falls back to the family templates (English copy) and the wizard says so; after a `not_configured`/no-credits error the remaining steps skip the model.
> - **Not verified here:** real-model copy quality (the 20-run rubric) and median time with real latency; both need an API key. The mock Anthropic server (`e2e/mock-anthropic.cjs`) checks the plumbing, schemas and fallbacks.
> - Setup checklist is on the Home page (with generate, publish and legal-page items), not in the sidebar.

## Sprint 5 (W9–10): Checkout, payments, orders

1. **`packages/commerce`**: cart pricing engine (variants, discounts, shipping rates by zone/weight/subtotal, tax rates incl./excl.), with 100% unit-test coverage on pricing.
2. **Cart** (Redis-backed session + `carts` table persistence), cart drawer/page blocks, discount code entry.
3. **Stripe Connect onboarding** in Settings → Payments (Express account link, status sync via `account.updated`).
4. **Checkout**: server-side reprice → inventory reservation → Stripe Checkout Session (destination charge + `application_fee_amount`) → return page. Webhook handler (signature verify, `webhook_events` dedupe) → `payment/succeeded` → order pipeline (mark paid, commit inventory, upsert customer, analytics event, confirmation email).
5. **Orders UI**: list with tabs and saved views, detail page (items, payment, timeline), manual orders, cancel (restock + refund), refunds (full/partial, restock toggle), realtime new-order toast + feed.
6. **Shipping & tax settings** UIs. Discounts CRUD.
7. **Abandoned cart email** (single, 1 h after last update, if email captured).

> **Status: done**, verified end to end (`e2e/checkout.cjs`, in CI, against a mock Stripe API): a merchant sets up bank transfer, a shipping zone, VAT and a discount code; a shopper buys 2 items with the code by bank transfer (€49.90 incl. €8.32 VAT, priced on the server); the merchant marks it paid and fulfils it with tracking that shows on the customer's order page; the merchant connects Stripe; a second shopper pays the last unit by card (webhook → order placed, stock committed) while a third shopper's cart shows it sold out and checkout refuses. `supabase/tests/concurrency.sh` races 20 parallel buyers for 1 unit: exactly one wins (oversell-safe by a conditional `UPDATE … where on_hand - reserved >= qty`). Deviations:
> - **Pricing lives in SQL** (`app.price_cart`), not `packages/commerce`: the same function prices the cart page, the checkout and the order, so the browser can never set a price. Covered by `supabase/tests/009_checkout.sql` (discount allocation, product-scoped and free-shipping codes, min subtotal, expiry, zones/weight/subtotal rates, inclusive VAT, stock).
> - **Manual payment methods added** (bank transfer, cash on delivery, pay at pickup): stores can sell on day one without a Stripe account. Orders are placed at once with stock held; stock leaves the shelf when marked paid or fulfilled.
> - **Stripe**: Standard accounts with **direct charges** (no platform fee yet) and a dependency-free REST client (`@commerceos/commerce/stripe`). Unpaid card checkouts expire after 35 min and give stock back lazily (no cron). Webhooks: `/api/webhooks/stripe` (signature, `webhook_events` dedupe, ignores sessions CommerceOS didn't create).
> - **Cart** is a DB row behind an httpOnly cookie (no Redis); cart page instead of a drawer.
> - **Not yet:** confirmation and abandoned-cart emails (no email provider configured; the order page says "bookmark this page"), refunds, manual orders, realtime toast, saved views → Sprint 6. Store cache refreshes immediately when an order sells something out; otherwise stock shown on cached pages can lag up to 60 s (checkout always re-checks).

**DoD:** end-to-end Playwright test: shopper buys 2 items with a discount on a test card → order `paid`, inventory decremented, customer created, confirmation email sent (Resend test mode), merchant sees a realtime toast. Concurrent purchase of the last unit oversells 0 times in 100 runs.

## Sprint 6 (W11–12): Invoicing, quotes, fulfillment & tracking, client portal

1. **`packages/invoicing`**: totals & tax engine (per-line rates, inclusive/exclusive, rounding per line vs per document, configurable), country legal-mention packs (FR, EU generic, UK, US, MA), state machine.
2. **PDF templates** (@react-pdf/renderer): 3 designs using brand kit colors and logo. Deterministic render from snapshots, stored in private storage.
3. **Invoices & quotes UI**: split-view editor with live PDF preview, issue (numbering via `app.next_number` at issue), send email with PDF + payment link, record manual payment, void, credit note, quote accept → convert (full/deposit).
4. **Auto-invoice on paid order** (step in the order pipeline).
5. **Reminders**: Inngest workflow per issued invoice using `sleepUntil` per reminder offset, cancelled on `invoice/paid`. Nightly overdue job. Aging report.
6. **Fulfillment**: fulfill dialog (partial supported), carrier auto-detect, shipping email, tracking poller (aggregator API) → `shipment_events`, delivered email, public tracking page `/track/[token]` with Realtime.
7. **Client portal**: magic-link auth for customers (separate redirect domain), orders/invoices/quotes/addresses, pay invoice, accept/decline quote with signature capture.

**DoD:** the service flow (quote → accept → invoice → card payment → paid → reminders cancelled) and the commerce flow (order → auto invoice → fulfill → tracking → delivered → completed) both pass in e2e tests. Numbering stays gap-free under 50 parallel issues.

## Sprint 7 (W13–14): Import, bulk AI, SEO basics, CRM-lite

1. **Import framework**: `import_jobs` + chunked fan-out + row-level status + error CSV + idempotent upsert (SKU → handle).
2. **Sources**: CSV/XLSX (AI-assisted column mapping), Shopify (public `products.json` + OAuth Admin API), URL (JSON-LD/OG/microdata parser, AI extraction fallback). Image re-hosting.
3. **Bulk AI generation** over a selection/filter: credit estimate, chunked jobs, progress toast, **review queue** UI.
4. **SEO**: JSON-LD builders (Organization, WebSite, Product/Offer, BreadcrumbList, FAQPage), meta defaults + per-entity overrides, redirect manager (auto-301 on handle change), **audit engine** (crawler using the storefront renderer, 40 rules), score, issues UI, "Fix with AI / Fix all".
5. **CRM-lite**: customer list with filters & saved views, profile with timeline (orders, invoices, quotes, emails, notes), tags, notes, tasks, form submissions → leads, CSV import/export, GDPR export/delete.

**DoD:** importing a 1,000-row Shopify store with AI generation finishes in under 10 min. The SEO audit on a generated site scores ≥ 90 after "Fix all". The customer timeline shows every related event.

## Sprint 8 (W15–16): Dashboard, domains, billing, polish → **Public beta**

1. **Analytics**: storefront tracking script (< 2 KB, consent-aware) → edge ingest → `events` (partitioned), hourly/nightly rollups → `metrics_daily`, Home dashboard (KPIs, revenue chart, funnel, top products, needs-attention, live activity), reports (Sales, Products, Customers, Traffic, Invoices aging, Inventory), CSV export.
2. **Custom domains**: Vercel Domains API integration, DNS instructions UI, verification workflow with Realtime status, primary domain + redirects, canonical updates.
3. **SaaS billing**: plans in Stripe Billing, checkout + customer portal, plan gating (feature flags per tier), monthly AI credit grants (cron), top-up purchase, usage page.
4. **⌘K** full (entity search + actions). Keyboard shortcuts. Mobile layouts pass. Dark mode pass. i18n of the dashboard (EN, FR).
5. **Hardening**: rate limits (cart, checkout, forms, AI), Turnstile on forms, CSP nonces, security headers, audit log on privileged actions, backup/restore drill, load test (k6: 200 rps storefront, 50 rps dashboard API).

**DoD / beta exit:** the full happy path (signup → generate → publish → connect Stripe → custom domain → first real order → invoice → fulfill) works for 20 beta merchants. Error rate < 0.5%. p95 latencies within budget.

## Sprints 9–10 (W17–20): Beta feedback & GA hardening

- Fix the top issues from beta (weekly triage of PostHog funnels + session replays + interviews).
- Onboarding funnel optimization (target: signup → published ≥ 60%).
- Docs/help center, in-app tours, status page, support tooling (impersonation with consent + audit log).
- Pen test (external), DPA/GDPR review, SOC 2 readiness kickoff (Vanta/Drata).
- **GA launch.**

---

## V2 build order (≈ 6 sprints after GA)

1. **Social** (connect, guided creation, social kit generation, composer, calendar, scheduler, analytics). App reviews were started in week 0.
2. **Email marketing** (block email builder reusing `packages/blocks` patterns, segments, campaigns, automations engine on Inngest, abandoned-cart sequence).
3. **Multi-currency & multi-language** UI (switchers, FX job, AI translate, hreflang), PayPal + embedded checkout, first local gateway.
4. **Ads read-only** (Meta/Google/TikTok insights sync, unified dashboard, CommerceOS ROAS via UTM + server-side conversions, AI creative studio for copy and images, A/B suggestions).
5. **SEO V2** (Search Console, keyword research via data provider, content optimizer, rank tracking, CWV monitoring, AI blog writer).
6. WooCommerce/AliExpress/Amazon import, recurring invoices, e-invoicing (Factur-X), accounting exports, labels, multi-location inventory, public API + webhooks, Zapier.

## V3 build order

Ads write (campaign wizard, budgets, smart allocation, approvals) → white-label/agency console → SMS → custom roles + SSO → local SEO (GBP) + backlinks → AI video creatives → unified social inbox → app marketplace.

---

## Engineering practices (all phases)

- **Testing pyramid:** pure domain packages ≥ 90% unit coverage. Integration tests for Server Actions and webhooks against local Supabase. Playwright e2e for the 6 critical journeys. pgTAP RLS tests for **every** table (CI fails if a new table has no RLS test).
- **Migrations:** SQL-first, reviewed, backwards-compatible (expand → migrate → contract). Never edit an applied migration.
- **Feature flags** for every new module and for gradual rollout (by plan, by workspace).
- **AI evals:** a golden set per prompt (50–200 inputs) scored by rubric + LLM judge in CI when prompts change. Regression blocks the merge.
- **Definition of done** for any feature: tests, RLS, permissions checked in UI + server, audit log for privileged actions, analytics event, empty/loading/error states, mobile layout, i18n strings, docs entry.
