# 0. Executive Summary & MVP Proposal

## 0.1 The product in one sentence

CommerceOS lets a merchant or service business pick a niche and get a **live, selling store with products, content, invoices and SEO in under 15 minutes**. They then grow it from the same dashboard with social, ads, email and a CRM.

## 0.2 Recommended architecture (one page)

```
                         ┌───────────────────────────────────────────────┐
  merchant / team ──────▶│ apps/dashboard  (Next.js 15, app.commerceos.io)│
                         │  RSC + Server Actions + Route Handlers         │
                         └──────────┬────────────────────────┬───────────┘
                                    │ Drizzle (service role, │ Supabase JS (user JWT,
                                    │ tenant-scoped helpers) │ RLS enforced) + Realtime
  shoppers ────────────▶ ┌──────────▼───────────┐   ┌────────▼─────────────────┐
  (custom domains,       │ apps/storefront       │   │ Supabase                  │
   *.commerceos.store)   │ Next.js 15, ISR/edge  │──▶│ Postgres + RLS · Auth     │
                         │ host → site resolver  │   │ Storage · Realtime        │
  clients ─────────────▶ │ + client portal       │   └────────▲─────────────────┘
  (invoices, tracking)   └──────────┬────────────┘            │
                                    │ events                  │
                         ┌──────────▼────────────────────────┴───────────┐
                         │ apps/worker  (Inngest functions)               │
                         │ imports · AI bulk gen · PDFs · emails/SMS ·     │
                         │ social publish · ads sync · SEO crawl · reminders│
                         └──┬─────────┬─────────┬──────────┬──────────┬───┘
                            ▼         ▼         ▼          ▼          ▼
                       AI gateway  Stripe/   Resend/   Meta/Google/  Vercel
                      (Claude,     PayPal/   Twilio    TikTok/LinkedIn Domains
                       OpenAI,     local                /X/Pinterest   API
                       Grok)       gateways
```

**Core decisions**

| Decision | Choice | Why |
|---|---|---|
| Repo | Turborepo + pnpm monorepo | Dashboard, storefront and worker share schema, UI, page-builder blocks and the AI layer |
| Tenancy | Shared Postgres, `workspace_id` on every tenant row, RLS everywhere | Cheapest to run, simplest to migrate, and good up to tens of thousands of tenants. Large tenants can move to their own Supabase project later |
| Storefront | **Separate** Next.js app from the dashboard | Different caching (ISR/edge), different security surface, and it can scale on its own |
| Page builder | JSON block tree (`sections → blocks`) rendered by a shared `@commerceos/blocks` package | One renderer for the editor preview and the live site. AI writes the same JSON |
| Background work | Inngest | Durable steps, retries, fan-out, cron and per-tenant concurrency keys, with no queue infrastructure to run |
| AI | Provider-agnostic gateway (`@commerceos/ai`) calling each vendor through its official SDK (Anthropic SDK for Claude) | Route each task to the best or cheapest model, meter credits per workspace, swap providers without touching features |
| Payments | Stripe Connect (merchant payments) + Stripe Billing (our SaaS) + PayPal + gateway adapter | Platform fees, payouts and compliance are handled by Stripe. Local gateways plug into one interface |
| Domains | Vercel Domains API + middleware host resolution | Automatic TLS, so custom domains need no ops work |
| Analytics | Postgres event table + daily rollups (MVP), Tinybird/ClickHouse (V2) | Ship quickly and move when volume calls for it |

## 0.3 MVP scope ("Launch & Sell")

The MVP is the shortest path to the core promise: **a business can go from signup to first paid order and first invoice without leaving CommerceOS.**

### In the MVP

| Module | MVP slice |
|---|---|
| Workspaces & team | Sign up, create workspace, invite members, 4 fixed roles (Owner, Admin, Staff, Viewer) |
| AI website generator | Niche + business info → brand kit (palette, fonts, logo mark) + 5-page site + 6 to 12 starter products |
| Page builder | Section-based editor: add, reorder and remove sections, inline-edit text and images, theme settings. No free-position canvas |
| Store | Products with variants, collections, cart, Stripe Checkout (Connect), shipping zones and flat rates, basic tax rates, discount codes |
| Custom domain | Free `*.commerceos.store` subdomain + connect your own domain with auto TLS |
| Product import | CSV, Shopify (public `/products.json` + Admin API), single product URL (via OpenGraph/JSON-LD) |
| AI content | Per product and in bulk: title, SEO description, bullets, meta title and description, alt text, 1 ad copy, 3 social posts |
| Orders & tracking | Order lifecycle, fulfillment with carrier and tracking number, customer tracking page, email notifications |
| Invoicing | Auto invoice per order (PDF + email), manual invoices, quote → invoice → payment link, reminders on a schedule, overdue status, tax lines |
| Client portal | Magic-link portal: orders, tracking, invoices, quotes (accept/decline), pay |
| SEO basics | Auto meta tags, JSON-LD (Product, Organization, BreadcrumbList), sitemap.xml, robots.txt, on-page audit with fix suggestions |
| CRM-lite | Customers created from orders and forms, notes, tags, order history, lifetime value |
| Inventory | Stock per variant, low-stock alerts, decrement on payment, restock on refund or cancel |
| Dashboard | Revenue, orders, AOV, conversion, sessions, top products, recent activity. Realtime new-order feed |
| Billing (SaaS) | Stripe Billing plans + AI credit metering |
| PWA | Installable storefront (manifest + service worker for asset caching) |

### Deferred (and why)

| Deferred to | Feature | Reason |
|---|---|---|
| V2 | Social pages creator & scheduler | Every network needs OAuth app review, which takes weeks. Start the reviews in sprint 1 so they're through by V2 |
| V2 | Ads dashboard (read + AI creatives) | Meta Marketing API advanced access and the Google Ads developer token both need approval |
| V2 | Email marketing campaigns, segments, automations | MVP sends transactional email only |
| V2 | Multi-currency & multi-language storefront | Data model supports it from day 1, UI ships in V2 |
| V2 | WooCommerce, AliExpress, Amazon import | Shopify + CSV + URL cover most of the demand at launch |
| V2 | Keyword research, content optimizer, Core Web Vitals monitoring | Needs a third-party SEO data provider contract |
| V3 | Ads campaign creation, smart budget allocation, automated A/B | Write access to ad spend is high-risk. It ships after read-only has proven itself |
| V3 | White-label/agency mode, SMS marketing, backlinks, local SEO (GBP), AI video creatives, custom roles, app marketplace | Scale and expansion features |

## 0.4 Platform constraints the spec designs around

These limits come from third-party platforms, and the product must stay honest about them:

1. **Social accounts can't be created through an API.** Instagram, TikTok, X, LinkedIn and Pinterest don't allow programmatic account creation, and creating Facebook Pages through the API is restricted. CommerceOS therefore *generates* every asset (handle suggestions, bio, avatar, cover, first 9 posts), *guides* the user through a 60-second creation step with deep links, then *connects* over OAuth and applies what each API allows: profile fields where supported, then posting and scheduling.
2. **Amazon and AliExpress import.** Use official channels only: Amazon SP-API for the merchant's own listings, the AliExpress Dropshipping/Open Platform API, or a licensed product-data provider. Scraping marketplace pages raw breaks their terms of service and is fragile.
3. **Ads APIs** need app review and per-account authorization: Meta Marketing API (Advanced Access), Google Ads (developer token, Standard access) and TikTok Marketing API.
4. **Google Business Profile API** needs an approved access request.
5. **Payments.** Merchants go through Stripe Connect onboarding (KYC). CommerceOS is never the merchant of record.

## 0.5 Success criteria for the MVP

- Time from signup to published store: **under 15 minutes (median)**
- Activation (store published + first product live within 7 days): **≥ 40%**
- Storefront LCP **< 2.0 s** at p75 on mobile; Lighthouse SEO **≥ 95** on generated sites
- Zero cross-tenant data access, verified by automated RLS tests in CI
