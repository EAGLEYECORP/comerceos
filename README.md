# CommerceOS

**One dashboard to launch and run an online business.** You get a website and store, social pages, product content, invoicing, ads, SEO, CRM and marketing, all in one multi-tenant workspace.

**Status:** Sprint 1 (Foundation) is built: monorepo, database schema with RLS, auth, workspaces, team & roles, app shell, CI. See the [implementation plan](docs/05-implementation-plan.md) for what comes next.

## Repository layout

```
apps/
  dashboard/     Next.js 15 merchant app: auth, onboarding, workspaces, team, app shell (⌘K, sidebar, mobile tabs)
  storefront/    Next.js 15 tenant sites: host → site resolution (page renderer arrives in Sprint 3)
packages/
  auth/          role/permission matrix (mirrors SQL, with a drift test), slug rules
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

# 1. Database: apply the migrations
supabase start            # local stack, or link a hosted project
supabase db reset         # applies supabase/migrations

# 2. In Supabase → API settings, add `storefront` to the exposed schemas
#    (the storefront app reads published data through storefront.* RPCs).

# 3. Environment
cp .env.example apps/dashboard/.env.local
cp .env.example apps/storefront/.env.local   # fill in URL + anon key from `supabase status`

# 4. Run
pnpm dev                  # dashboard → http://localhost:3000, storefront → http://localhost:3001
```

Without `RESEND_API_KEY`, invitation emails aren't sent; the Team page shows the invite link to copy instead.

## Checks

| Command | What it runs |
|---|---|
| `pnpm typecheck` | TypeScript across all packages |
| `pnpm lint` | ESLint (Next, React hooks, tenancy import guard) |
| `pnpm test` | Vitest: permissions + SQL parity, slugs, `forWorkspace`, redirects, host parsing |
| `pnpm build` | Production builds of both apps |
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

Next.js 15 (App Router, RSC, Server Actions) · TypeScript · Tailwind v4 · Supabase (Postgres, Auth, RLS) · Drizzle ORM · Turborepo + pnpm. Later sprints add Inngest, Stripe Connect, Resend, the AI gateway (Claude / OpenAI / Grok) and Vercel Domains.
