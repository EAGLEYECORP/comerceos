# CommerceOS

**One dashboard to launch and run an online business.** You get a website and store, social pages, product content, invoicing, ads, SEO, CRM and marketing, all in one multi-tenant workspace.

**Status:** Sprints 1–5 are built: stores can sell (cart, server-priced checkout with discounts, shipping zones and VAT, oversell-proof stock holds, bank transfer / cash on delivery and card payments through Stripe Connect, orders with mark paid, fulfil with tracking and cancel, real revenue on Home), AI website generator (onboarding wizard, durable resumable jobs, AI looks and copy with template fallback, legal pages, sample products, “Rewrite with AI” in the editor), website builder with live-preview editor, themes and publishing, multi-tenant storefront, monorepo, database with RLS, auth, workspaces, team & roles, app shell, products with variants and images, inventory ledger, collections, AI product content with credit metering, CI with SQL and end-to-end tests. See the [implementation plan](docs/05-implementation-plan.md) for what comes next.

## Repository layout

```
apps/
  dashboard/     Next.js 15 merchant app: auth, onboarding, workspaces, team, app shell (⌘K, sidebar, mobile tabs)
  storefront/    Next.js 15 tenant sites: host → site, themed pages, product/collection/search, SEO files, PWA
packages/
  generator/     AI site generator: template families, copy schemas from block fields, AI tasks, legal pages, durable step runner
  blocks/        page-builder sections (fields → schema, editor form, renderer), themes, shared by editor and storefront
  auth/          role/permission matrix (mirrors SQL, with a drift test), slug rules
  ai/            AI gateway: Claude via the Anthropic SDK, task definitions, credit metering, cache
  commerce/      money (minor units, parsing per currency) and variant generation
  db/            Drizzle schema generated from the migrations, forWorkspace() tenancy guard, Supabase types
  ui/            design system: tokens (light/dark), Button, Field, Card, Badge, Dialog, DropdownMenu…
  config/        shared tsconfig + ESLint (blocks service-role access outside packages/db)
supabase/
  migrations/    SQL source of truth: schema, RLS, tenancy RPCs
  tests/         SQL test suites run against a fresh database in CI
docs/            product & engineering specification
```

## Getting started

Requirements: Node 22+, pnpm 10, and a Supabase project (or the Supabase CLI with Docker for a local stack).

```bash
pnpm install

# 1. Database: start the local stack (applies supabase/migrations), or link a hosted project
supabase start -x studio,imgproxy,edge-runtime,logflare,vector,realtime,mailpit,postgres-meta,supavisor

# 2. Hosted projects only: add `storefront` to the exposed schemas in API settings
#    (supabase/config.toml already does this locally).

# 3. Environment
cp .env.example apps/dashboard/.env.local
cp .env.example apps/storefront/.env.local   # fill in URL + anon key from `supabase status`

# 4. Run
pnpm dev                  # dashboard → http://localhost:3000, stores → http://<store-address>.localhost:3001
```

Without `RESEND_API_KEY`, invitation emails aren't sent; the Team page shows the invite link to copy instead.
Without `ANTHROPIC_API_KEY`, AI buttons show “AI isn’t set up” and no credits are charged; the website generator falls back to its templates.
Card payments need `STRIPE_SECRET_KEY` (platform, Connect enabled) in both apps, plus `STRIPE_WEBHOOK_SECRET` and `DATABASE_URL` in the dashboard; point a Connect webhook (`checkout.session.*`, `account.updated`) at `/api/webhooks/stripe`. Without them, stores take orders with manual methods (bank transfer, cash on delivery). To try cards locally, run `pnpm --filter @commerceos/dashboard mock:stripe` and set `STRIPE_API_BASE=http://localhost:4020 STRIPE_SECRET_KEY=sk_test_mock` (see `e2e/mock-stripe.cjs`).
To try the AI paths without a key, run the mock API (`pnpm --filter @commerceos/dashboard mock:anthropic`) and start the dashboard with `ANTHROPIC_BASE_URL=http://localhost:4010 ANTHROPIC_API_KEY=test-key`.

## Checks

| Command | What it runs |
|---|---|
| `pnpm typecheck` | TypeScript across all packages |
| `pnpm lint` | ESLint (Next, React hooks, tenancy import guard) |
| `pnpm test` | Vitest: permissions + SQL parity, slugs, `forWorkspace`, redirects, host parsing |
| `pnpm build` | Production builds of both apps |
| `E2E_BASE_URL=http://localhost:3000 pnpm --filter @commerceos/dashboard e2e` | Browser smoke test against the running dashboard + local Supabase (sign-up → product → inventory → collections → team → viewer access → mobile). Runs in CI |
| `E2E_STORE_URL_TEMPLATE='http://{sub}.localhost:3001' pnpm --filter @commerceos/dashboard e2e:website` | Website builder + storefront: create site, edit in the live preview, theme, publish (measures time to live), store pages, SEO files, forms, draft isolation, menus |
| `E2E_STORE_URL_TEMPLATE='http://{sub}.localhost:3001' pnpm --filter @commerceos/dashboard e2e:launch` | Website generator (build first; starts its own dashboard on :3200 and a mock Anthropic API): template path, publish, AI path, kill the server mid-generation and resume, “Rewrite with AI” |
| `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm --filter @commerceos/dashboard e2e:checkout` | Checkout (build first; starts its own dashboard :3300, storefront :3301 and a mock Stripe API): payments/shipping/VAT/discount setup, bank-transfer order, mark paid, fulfil with tracking, Stripe Connect, card payment via webhook, last unit not sold twice |
| `DATABASE_URL=… bash supabase/tests/concurrency.sh` | 20 parallel buyers race for 1 unit; exactly one may win (run after `db:test`) |
| `DATABASE_URL=… pnpm db:test` | Applies every migration to a fresh database and runs `supabase/tests/*.sql` (RLS isolation, tenancy RPCs, RLS coverage). Needs Postgres 15+ with pgvector |

After adding a migration, regenerate the Drizzle schema: `DATABASE_URL=… pnpm --filter @commerceos/db db:pull`.

## Specification

| # | Document | What it covers |
|---|----------|----------------|
| 0 | [Executive summary & MVP proposal](docs/00-summary-and-mvp.md) | Recommended architecture in one page, MVP scope, key decisions, platform constraints |
| 1 | [System architecture](docs/01-architecture.md) | Monorepo layout, services, multi-tenancy, AI gateway, payments, domains, jobs, realtime, security, observability |
| 2 | [Database schema](docs/02-database-schema.md) | Domain model, ERD, RLS strategy, indexing |
| 3 | [Features & user flows](docs/03-features-and-flows.md) | Every module: features, flows, edge cases, acceptance criteria |
| 4 | [UI/UX structure](docs/04-ui-ux.md) | Navigation, page inventory, layouts, design system, storefront & client portal |
| 5 | [Implementation plan](docs/05-implementation-plan.md) | Step-by-step build order, sprint by sprint, with definitions of done |
| 6 | [Roadmap](docs/06-roadmap.md) | MVP → V2 → V3, pricing tiers, success metrics |

## Stack

Next.js 15 (App Router, RSC, Server Actions) · TypeScript · Tailwind v4 · Supabase (Postgres, Auth, Storage, RLS) · Drizzle ORM · Anthropic SDK (Claude) · sharp · Tiptap · Turborepo + pnpm. Later sprints add Stripe Connect, Resend and Vercel Domains.
