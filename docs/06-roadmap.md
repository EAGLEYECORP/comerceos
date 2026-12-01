# 6. Priority Roadmap: MVP → V2 → V3

## 6.1 Timeline overview

```
2027   Q1                    Q2                    Q3                    Q4                   2028 H1
       ├── MVP build (S1–S8) ─┤ beta ├ GA ┤
                                       ├────────── V2 (6 sprints) ──────────┤
                                                                            ├──────── V3 ─────────────┤
Long-lead: platform app reviews (Meta, Google Ads, TikTok, LinkedIn, X, Pinterest, GBP) start week 0 ──▶ ready for V2
```

## 6.2 MVP: "Launch & Sell" (weeks 1–20)

**Goal:** a business goes from signup to first paid order and first invoice in one place, in one sitting.

| Priority | Capability |
|---|---|
| P0 | Workspaces, auth, 4 roles, RLS-tested multi-tenancy |
| P0 | AI site generator (6 template families) + section editor + theme |
| P0 | Store: products/variants/collections, cart, Stripe Connect checkout, shipping, taxes, discounts |
| P0 | Orders, fulfillment, tracking page, transactional emails |
| P0 | Invoices (auto + manual), quotes → invoice → payment, credit notes, reminders, overdue |
| P0 | Client portal |
| P0 | Subdomain + custom domains, PWA |
| P1 | Product import: CSV, Shopify, URL + bulk AI content + review queue |
| P1 | SEO basics: auto meta/schema/sitemap/robots + audit + Fix with AI |
| P1 | CRM-lite, inventory basics, home dashboard + core reports |
| P1 | SaaS billing + AI credits |
| P2 | Abandoned cart (single email), legal pages generator, ⌘K actions |

**Exit criteria:** 20 beta merchants with real orders · median time-to-publish < 15 min · activation ≥ 40% · error rate < 0.5% · zero cross-tenant incidents.

## 6.3 V2: "Grow" (≈ 12 weeks after GA)

**Goal:** bring customers in. Social, email, ads insight and deeper SEO, plus international selling.

| Priority | Capability |
|---|---|
| P0 | Social pages creator (kit generation + guided creation + OAuth connect) + composer + calendar + scheduler + analytics |
| P0 | Email marketing: builder, segments, campaigns, automations (welcome, abandoned cart ×3, post-purchase, win-back) |
| P0 | Multi-currency & multi-language storefront, AI translation, hreflang |
| P1 | Ads dashboard (Meta, Google, TikTok, read-only), CommerceOS ROAS, server-side conversions, AI creative studio (copy + image), A/B suggestions |
| P1 | SEO: Search Console, keyword research, content optimizer, rank tracking, Core Web Vitals, AI blog writer |
| P1 | PayPal, embedded checkout, first local gateways (by market demand) |
| P2 | WooCommerce, AliExpress, Amazon import · recurring invoices · Factur-X/UBL e-invoicing · accounting exports · shipping labels · multi-location inventory · CRM pipeline · public API + webhooks + Zapier · blog · collaborative editing · native reviews |

**Exit criteria:** ≥ 50% of active workspaces connect at least one social or ad account · email drives ≥ 10% of merchant revenue on average · net revenue retention ≥ 100%.

## 6.4 V3: "Scale & Automate" (≈ 2 quarters)

**Goal:** autopilot growth and the agency channel.

| Priority | Capability |
|---|---|
| P0 | Ads write: campaign creation wizard, budget management, guardrails, approval workflow |
| P0 | White-label / agency console: client workspaces, branding, custom dashboard domain, rebilling |
| P1 | Smart budget allocation (recommend → bounded auto-apply), automated A/B creative rotation |
| P1 | SMS marketing (Twilio) with compliance tooling |
| P1 | Custom roles, per-site access, SAML SSO, audit log UI |
| P1 | Local SEO (Google Business Profile: posts, reviews with AI replies, NAP), backlink monitoring |
| P2 | AI video ad creatives, unified social inbox, demand forecasting & purchase orders, booking/appointments for service businesses, app marketplace, dedicated databases for enterprise tenants |

## 6.5 Pricing & packaging (proposal)

| Plan | Price / mo | For | Includes |
|---|---|---|---|
| **Free** | €0 | Trying it out | 1 site on subdomain, 10 products, 100 AI credits, CommerceOS branding, 5% platform fee |
| **Starter** | €29 | New businesses | Custom domain, unlimited products, invoicing & quotes, client portal, 1,000 AI credits, 2 seats, 2% fee |
| **Growth** | €79 | Scaling stores | + Social, email marketing (5k contacts), SEO suite, ads dashboard, multi-currency/language, 5,000 credits, 5 seats, 1% fee |
| **Pro** | €199 | Established brands | + Ads management & smart allocation, automations, API, advanced reports, 15,000 credits, 15 seats, 0.5% fee |
| **Agency** | from €499 | Agencies | White-label, client workspaces (10 included, then per-workspace pricing), SSO, priority support, 0% fee |

AI credit top-ups: €10 / 1,000 credits. Email beyond the plan is billed per 1,000 contacts.

## 6.6 North-star & KPIs

| Layer | Metric |
|---|---|
| North star | **Weekly merchants with ≥ 1 paid order** |
| Activation | Signup → published site (target ≥ 60%), → first order within 30 days (≥ 25%) |
| Engagement | Weekly active workspaces · modules used per workspace (target ≥ 3 by month 3) |
| AI | Acceptance rate of AI outputs (≥ 70% accepted or lightly edited) · credits per active workspace |
| Revenue | MRR, ARPA, platform-fee revenue (GMV × fee), NRR |
| Quality | Storefront LCP p75, uptime 99.95%, support tickets per 100 workspaces |

## 6.7 Key risks & mitigations

| Risk | Mitigation |
|---|---|
| Social/ads API approvals delayed or scopes denied | Applications start week 0. The guided flows work without auto-apply. Ads read-only ships before write |
| AI output quality inconsistent across niches/languages | Template-constrained generation, schema validation + repair, golden-set evals in CI, user acceptance telemetry, per-task model routing |
| AI cost overruns | Credit metering with reservations, caching, small models for bulk tasks, per-plan quotas |
| Scope creep (the "all-in-one" trap) | Strict MVP exit criteria. Every module is behind a flag. Only one new major module per V2 sprint pair |
| Payment fraud / prohibited merchants | Stripe Connect KYC + Radar, AUP enforcement, risk review on first payouts, automated content screening of generated sites |
| Tax/invoice compliance across countries | Country legal packs, snapshots, gap-free numbering, e-invoicing roadmap (EU mandates 2026–2028), accountant review per launch country |
| Multi-tenant data leak | RLS on every table with CI-enforced tests, scoped data access layer, quarterly pen tests |
