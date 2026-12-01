# CommerceOS

**One dashboard to launch and run an online business.** You get a website and store, social pages, product content, invoicing, ads, SEO, CRM and marketing, all in one multi-tenant workspace.

This repository holds the product and engineering specification. Code will follow the implementation plan.

## Specification

| # | Document | What it covers |
|---|----------|----------------|
| 0 | [Executive summary & MVP proposal](docs/00-summary-and-mvp.md) | Recommended architecture in one page, MVP scope, key decisions, platform constraints |
| 1 | [System architecture](docs/01-architecture.md) | Monorepo layout, services, multi-tenancy, AI gateway, payments, domains, jobs, realtime, security, observability |
| 2 | [Database schema](docs/02-database-schema.md) | Domain model, ERD, RLS strategy, indexing, plus the SQL in [`supabase/migrations`](supabase/migrations/20261201000000_init.sql) |
| 3 | [Features & user flows](docs/03-features-and-flows.md) | Every module: features, flows, edge cases, acceptance criteria |
| 4 | [UI/UX structure](docs/04-ui-ux.md) | Navigation, page inventory, layouts, design system, storefront & client portal |
| 5 | [Implementation plan](docs/05-implementation-plan.md) | Step-by-step build order, sprint by sprint, with definitions of done |
| 6 | [Roadmap](docs/06-roadmap.md) | MVP → V2 → V3, pricing tiers, success metrics |

## Stack at a glance

Next.js 15 (App Router, RSC) · TypeScript · Tailwind v4 + shadcn/ui · Supabase (Postgres, Auth, Storage, Realtime, RLS) · Drizzle ORM · Inngest (durable jobs) · Vercel (hosting, edge, custom domains) · Stripe Connect + Billing · PayPal · Resend · Twilio · Claude / OpenAI / Grok behind one AI gateway · Turborepo + pnpm.
