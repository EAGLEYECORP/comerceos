# 3. Full Feature List & User Flows

Each module lists **features** (tagged with the release they ship in: `MVP`, `V2` or `V3`), then the **key user flows**, then **edge cases & acceptance criteria**.

---

## 3.0 Onboarding: "Launch in 15 minutes" `MVP`

The flagship flow. Every other module is reachable from the resulting workspace.

```
Sign up (email / Google)
  → Step 1  "What do you sell?"        niche picker (40 niches, searchable) + free text
                                        business type: products / services / both
  → Step 2  "About your business"       name, one-line description, country, currency, language
                                        optional: existing website URL / Instagram handle (to extract brand cues)
  → Step 3  "Pick a look"               3 AI-generated brand directions (palette + fonts + mood image) → choose / shuffle
  → Step 4  "Add products"              ◯ Generate sample products (AI)  ◯ Import (CSV/Shopify/URL)  ◯ I'll add later
  → Generating…                         live checklist via Realtime: Brand ✓ Pages ✓ Products ✓ SEO ✓  (< 3 min)
  → Preview                             full-screen site preview, device toggle, "Edit" / "Regenerate section" / "Publish"
  → Publish                             live at {slug}.commerceos.store → confetti → "Next steps" checklist:
                                        [ ] Connect payments (Stripe)   [ ] Add your domain   [ ] Replace sample products
                                        [ ] Set shipping & taxes        [ ] Invite your team  [ ] Create social pages (V2)
```

**Acceptance:** the median user reaches a published site in under 15 min. Generation failures degrade to template defaults, never to an error screen. The user can leave and return mid-generation because the job is durable.

---

## 3.1 Website Builder + Store

### Features

| Feature | Release |
|---|---|
| AI site generator (niche → brand → pages → products → SEO) | MVP |
| 12 template families (fashion, beauty, electronics, food, home, fitness, services/agency, restaurant, coaching, local business, digital products, B2B) | MVP: 6, V2: 12 |
| Section-based editor: add, remove, reorder (drag), duplicate, hide per device | MVP |
| Inline text editing, image replace (upload / AI generate / stock), link picker | MVP |
| "Regenerate with AI" per section with an instruction ("make it more playful") | MVP |
| Theme editor: colors, fonts, radius, button style, spacing → live preview | MVP |
| 40+ section types (hero variants, product grid, featured product, collection list, testimonials, FAQ, pricing, features, gallery, newsletter, contact form, map, rich text, video, logo cloud, countdown, booking CTA) | MVP: 25, V2: 40+ |
| Undo/redo, autosave, version history with restore | MVP |
| Page management: create, duplicate, SEO settings per page, legal pages generator (terms, privacy, returns) | MVP |
| Navigation editor (header/footer menus) | MVP |
| Free-form grid layout inside sections, global reusable sections, custom code block | V2 |
| Blog (posts, categories, AI article writer tied to SEO keywords) | V2 |
| Real-time collaborative editing (presence + section locks) | V2 |
| Product catalog, variants (up to 3 options), collections (manual + smart) | MVP |
| Cart (drawer + page), discount codes, order notes | MVP |
| Checkout: Stripe Checkout (hosted) with Apple/Google Pay, guest checkout, shipping rate selection, tax calc | MVP |
| Embedded one-page checkout (Stripe Payment Element), PayPal, local gateways | V2 |
| Abandoned cart recovery email | MVP (single email), V2 (sequence) |
| Digital products (secure download links), services (bookable / quote-request CTA) | MVP: digital, V2: booking |
| Multi-language: translations per page/product, AI translate, `hreflang`, locale switcher | V2 (model in MVP) |
| Multi-currency: auto FX with rounding rules, manual price overrides, currency switcher, geo-default | V2 (model in MVP) |
| Mobile responsive (all blocks), PWA (manifest, icons, offline shell, add-to-home-screen) | MVP |
| Custom domain with auto TLS, `www`/apex redirect, primary domain | MVP |
| Password-protected "coming soon" mode | MVP |

### Flow: edit a page

1. Dashboard → **Website** → page list → click "Home".
2. The editor opens: left panel shows the section tree, the center shows the iframe preview, the right panel shows the selected section's settings.
3. The user clicks the hero heading in the preview and edits it inline. The right panel shows that section's props.
4. "+ Add section" opens a gallery grouped by purpose. Choose "Testimonials" and it's inserted below the selected section with AI-written placeholder content in the brand voice.
5. Drag "FAQ" above "Newsletter" in the tree.
6. Section menu → "Regenerate with AI" → type "focus on free shipping" → see the diff preview → Accept.
7. Autosave shows a "Saved" indicator. **Publish** revalidates the live site in under 5 s and records a version.

### Flow: checkout (shopper)

`Product page → Add to cart (drawer) → Checkout → (Stripe Checkout: email, address, shipping rate, pay) → Return to /orders/{token}/thank-you → Confirmation email with tracking link + invoice PDF`

Server-side: the cart is re-priced on the server (prices are never trusted from the client), inventory is **reserved** for 30 min, a Stripe Checkout Session is created via Connect with the application fee. The webhook marks the order paid, converts the reservation to a decrement and runs the post-payment pipeline (invoice, emails, CRM upsert, analytics `purchase` event).

### Edge cases & acceptance

- Stock runs out between cart and payment: the conditional decrement fails, so the order is flagged `needs_attention`, the merchant is notified, and the system auto-refunds if the merchant has enabled that.
- A product is deleted while it's in carts: the cart line shows "no longer available" and is excluded from the total.
- Domain DNS is misconfigured: show the exact failing record and a "Check again" button, plus a help article. The site stays live on the subdomain.
- Lighthouse on generated sites: Performance ≥ 90, Accessibility ≥ 95, SEO ≥ 95 (CI checks each template).

---

## 3.2 Social Media Pages Creator `V2`

### Features

| Feature | Notes |
|---|---|
| Brand social kit generation | For each network: 5 handle suggestions with an availability hint, bio (network-specific length and style), profile picture (logo adapted to a circle/square safe zone), cover/banner at the network's exact dimensions, link-in-bio page (hosted on the store domain `/links`) |
| First posts pack | 9-post Instagram grid (cohesive), 3 TikTok scripts (hook, beats, CTA, on-screen text), 3 LinkedIn posts, 5 tweets, 5 Pins, all built from real products and brand voice |
| Guided creation | Per-network checklist with a deep link to the sign-up/page-creation screen, copy buttons for every field, downloadable assets. Typically 60 s per network |
| One-click connect (OAuth) | Facebook Pages + Instagram Business (Meta Graph), TikTok (Content Posting API), LinkedIn (Organization pages), X (API v2), Pinterest (API v5) |
| Auto-apply profile | Where the API allows it (e.g. some Page fields, X profile fields). Otherwise the field is shown as "apply manually" with a copy button |
| Content calendar | Month/week view, drag to reschedule, per-network previews, best-time suggestions |
| Composer | One post → many networks with per-network overrides, AI caption variants, hashtag suggestions, product tagging, UTM auto-append |
| Scheduling & publishing | Inngest `sleepUntil` → publish. Retry with backoff, failure notification with reason |
| Product → post automation | "When a new product is published, draft a post for each connected network" |
| Engagement analytics | Followers, reach, engagement rate per post and per network, rolled into the unified dashboard |
| Unified inbox (comments/DMs) | V3 |

### Flow: create social presence

1. **Social** → "Set up social pages" → pick networks (Instagram, Facebook, TikTok preselected).
2. CommerceOS generates the kit (credits shown up front). A gallery shows avatar, cover, bio and handle per network.
3. For each network the user can tweak, regenerate or accept, then click **"Create on Instagram ↗"**. That opens the official flow in a new tab while CommerceOS shows a side-by-side checklist ("1. Choose username → `@lunaskin.co` [copy]").
4. Back in CommerceOS: **Connect** (OAuth) → CommerceOS applies any profile fields the API supports and marks `profile_applied` or "apply manually: 2 fields left".
5. "Schedule first posts?" opens the calendar with the 9-post pack pre-placed over the next 3 weeks at suggested times. Review, then confirm.

### Edge cases

- Instagram publishing requires a Business/Creator account linked to a Facebook Page, so the connect flow detects this and walks the user through it.
- Token expiry: connection status goes to `expired`, scheduled posts are held (not dropped), and the owner gets a "Reconnect" banner.
- Network rejects media (aspect ratio, duration): validate before scheduling using a per-network rules table.

---

## 3.3 Product Import & Content Generation

### Features

| Feature | Release |
|---|---|
| CSV / XLSX import with column auto-mapping (AI-assisted), preview of the first 10 rows, validation report | MVP |
| Shopify: public `products.json` (no auth) or Admin API (OAuth) incl. variants, images, collections, inventory | MVP |
| URL import: any product page → parse JSON-LD/OpenGraph/microdata → AI fallback extraction from HTML | MVP |
| WooCommerce (REST API keys) | V2 |
| AliExpress (Open Platform / dropshipping API), Amazon (SP-API for own listings) | V2 |
| Import options: status (draft/active), price markup rule (e.g. ×2.5, round to .99), tag, collection, dedupe by SKU/handle/embedding similarity | MVP |
| Image re-hosting to our storage + optimization (resize, AVIF/WebP, strip EXIF) | MVP |
| AI content per product: title, SEO description (HTML), 5 bullets, meta title (≤ 60 chars), meta description (≤ 155), alt text per image, 1 ad copy set (headline, primary text, description), 3 social posts | MVP |
| Bulk generation over a selection or filter, with credit estimate, progress bar, per-field review queue | MVP |
| Background removal, lifestyle background generation, image upscaling | V2 |
| AI translation of all product content | V2 |
| Brand voice controls (tone, audience, banned words, reading level) applied to every generation | MVP |
| Claim guardrails: health/finance/children niches flag risky claims ("cures", "guaranteed") | MVP |

### Flow: bulk import + generate

1. **Products → Import** → choose source.
2. *CSV:* upload → AI suggests the column mapping → user confirms → set options (markup, status = draft, "Generate AI content", "Optimize images") → preview the first 10 rows → **Import 342 products** (credit estimate: 342 × 8 = 2,736 credits).
3. The job runs in chunks of 50. Realtime progress shows "212 / 342 · 3 failed".
4. When it finishes, the summary shows imported, skipped (duplicates) and failed rows with a downloadable error CSV, plus a **"Review AI content"** button.
5. Review queue: a table where each row shows a product and each column a generated field. The user can accept all, edit inline or regenerate a field. Accepted content moves from `ai_content` drafts into the live fields, and the product status changes when the user confirms.

### Acceptance

- 1,000-row CSV import with AI generation finishes in under 10 min, and partial failures never roll back successful rows.
- Re-running an import with "update existing" matches on SKU, then handle, and is idempotent.
- Every AI output is validated (length limits, no empty fields, language matches the target locale) before it's saved as a draft.

---

## 3.4 Invoicing & Order Tracking (Facture + Suivi)

### Features

| Feature | Release |
|---|---|
| Auto invoice on paid order: PDF rendered, emailed, attached to the order and visible in the portal | MVP |
| Manual invoices for service businesses: line items (product picker or free text), units (hour, day, piece), discounts, per-line tax | MVP |
| Quote → Invoice → Payment: send quote → client views/accepts with e-signature → converts to invoice (full or deposit %) → payment link (Stripe/PayPal) → auto "paid" | MVP |
| Legal compliance: gap-free numbering per workspace, numbers assigned at issue, seller/buyer snapshot, mandatory mentions per country (e.g. FR: SIRET, VAT number, payment terms, late-payment penalty clause) | MVP (FR, EU generic, US, UK, MA); more in V2 |
| Credit notes (avoir) for refunds/corrections | MVP |
| Multi-currency invoices with the exchange rate recorded at issue | MVP |
| Taxes: multiple rates, inclusive/exclusive, per-line, reverse-charge mention (EU B2B), tax summary table | MVP |
| Payment reminders: configurable schedule (default −3, 0, +7, +14 days), templates per step, auto-stop when paid | MVP |
| Overdue management: nightly status update, overdue dashboard (aging buckets 0–30/31–60/60+), late fee line option | MVP |
| Partial payments, manual payment recording (bank transfer, cash, cheque) | MVP |
| Recurring invoices (retainers, subscriptions) | V2 |
| E-invoicing formats (Factur-X / UBL / Peppol) for EU mandates | V2 |
| Accounting exports (CSV, FEC for France), Xero/QuickBooks sync | V2 |
| Order tracking: fulfillment with carrier + tracking number (auto-detect carrier), shipping email, tracking page with timeline, carrier event polling | MVP |
| Shipping label purchase (Shippo/EasyPost/Sendcloud) | V2 |
| Branded tracking page with product recommendations | V2 |
| Client portal: magic link login, orders + tracking, invoices (download/pay), quotes (accept/decline), addresses, re-order | MVP |

### Flow: service business, quote to payment

1. **Invoices → New quote** → pick or create a client (CRM autocomplete) → add lines ("Website design, 3 days × €450") → tax TVA 20% → validity 30 days → **Send**.
2. The client gets an email ("View quote QUO-0007") → portal page → reviews → **Accept** (types their name and ticks the terms checkbox; IP and timestamp are recorded) or **Decline** with a reason.
3. The merchant gets a realtime notification. The quote changes to `accepted` and shows "Convert to invoice" (full amount or a deposit %).
4. The invoice is **issued**: number `INV-0042` assigned, snapshots frozen, PDF rendered, emailed with a "Pay now" link.
5. The client pays by card. The webhook sets the invoice to `paid`, records the payment, cancels reminders and sends the receipt. The CRM timeline shows the whole history.
6. If unpaid: reminder emails at −3, 0, +7 and +14 days. At +1 day the status becomes `overdue`, which shows in the aging report.

### Flow: e-commerce order, fulfillment to delivery

1. **Orders** → the order shows `Paid · Unfulfilled` → **Fulfill** → select items, paste the tracking number (carrier auto-detected) → Save.
2. The shopper gets a "Your order is on its way" email with a link to `/{domain}/track/{token}`.
3. A poll every 4 h (or carrier webhooks where available) writes `shipment_events`. The tracking page updates live and sends emails on `out_for_delivery` and `delivered`.
4. When fully delivered and paid, the order status becomes `completed`.

### Acceptance

- An issued invoice can never be edited, only voided (if unpaid) or credited.
- The PDF is rendered within 10 s of issue and stored at `/{workspace}/invoices/{id}.pdf`. Re-renders always produce identical output from the snapshots.
- Numbering stays gap-free under concurrent issuance (load-tested with 50 parallel issues).

---

## 3.5 Ads Management

### Features

| Feature | Release |
|---|---|
| Connect Meta Ads, Google Ads, TikTok Ads accounts (OAuth) | V2 |
| Unified performance dashboard: spend, impressions, clicks, CTR, CPC, conversions, platform ROAS **and CommerceOS ROAS** (attributed revenue from real orders via UTM + click IDs) | V2 |
| Per-campaign/ad-set/creative drill-down, date ranges, network comparison | V2 |
| AI creative studio: from a product, generate ad copy variants (hook-led, benefit-led, social proof, urgency), image creatives (product on generated scenes, text overlays at network sizes), **video** (UGC-style scripts → V2; generated video → V3) | V2 / V3 |
| Server-side conversion tracking: Meta Conversions API, Google enhanced conversions, TikTok Events API, sent from the order pipeline | V2 |
| A/B test suggestions: detect creative fatigue (CTR decay), low-sample variants, propose new variants with rationale | V2 |
| Campaign creation wizard (objective → product(s) → audience → budget → creatives → review → launch) | V3 |
| Budget management: caps, pacing alerts, daily spend guardrails | V3 |
| Smart budget allocation: recommend (then optionally auto-apply within limits) shifting budget to higher-ROAS campaigns | V3 |
| Approval workflow: Staff can draft, only Admin/Owner can launch or increase spend | V3 |

### Flow: launch a campaign (V3)

`Ads → New campaign → Objective: Sales → Product: "Vitamin C Serum" → Networks: Meta + TikTok → Audience: AI suggests (women 25–44, skincare interests, FR/BE) → Budget €30/day, 14 days → Creatives: 4 AI variants generated, pick 3 → Review (preview per placement, policy pre-check) → Launch (requires ads.launch permission) → campaign appears in dashboard as pending_review → active`

### Guardrails

- Spend changes > 20% or > €X/day need confirmation, and every change is logged in `audit_logs`.
- Auto-allocation is opt-in, bounded by min/max per campaign, never exceeds the account cap, and can be undone.
- Creative policy pre-check (prohibited claims, text-heavy images) runs before submission.

---

## 3.6 SEO Suite

### Features

| Feature | Release |
|---|---|
| Automatic technical SEO: meta tags, canonical, Open Graph/Twitter cards, JSON-LD (Organization, WebSite+SearchAction, Product+Offer+AggregateRating, BreadcrumbList, FAQPage, LocalBusiness), `sitemap.xml` (index + per-type, auto-updated), `robots.txt` (editable), clean URLs, 301 redirect manager, `hreflang` | MVP (hreflang V2) |
| On-page audit: crawls the site with 40+ rules (missing/duplicate titles & descriptions, title length, H1 count, thin content, missing alt, broken links, orphan pages, slow images, missing schema, noindex mistakes) → score 0–100 → issues by severity | MVP |
| **Fix with AI / Fix all** for auto-fixable issues (generate meta, alt text, compress images, add schema) | MVP |
| Google Search Console connection: impressions, clicks, CTR, position per page/query, indexing status, auto sitemap submission | V2 |
| Keyword research: seed → ideas with volume, difficulty, CPC, intent (via SEO data provider API) → add to tracking → map to a target page | V2 |
| Content optimization: score a page/product against a target keyword (coverage, headings, length, entities), with suggestions and AI rewrite | V2 |
| Rank tracking (daily/weekly) | V2 |
| Core Web Vitals: field data (CrUX API) + lab (Lighthouse runs in worker), per-template recommendations | V2 |
| Backlink monitoring: new/lost links, referring domains, anchor distribution, toxic link flags | V3 |
| Local SEO: Google Business Profile connect, NAP consistency, posts, reviews (reply with AI), hours, local schema | V3 |
| AI blog writer tied to keyword clusters (brief → outline → article → internal links) | V2 |

### Flow: audit & fix

`SEO → Run audit → progress → Score 72/100 → Critical (3): "14 products missing meta description" → Fix all with AI (credits shown) → review diff list → Apply → Re-run audit → 91/100`

---

## 3.7 Unified Dashboard & Analytics `MVP` → `V2`

- **Home:** greeting + period selector. KPI tiles: revenue, orders, AOV, conversion rate, sessions, (V2) ad spend, ROAS, social followers, email revenue.
- Revenue over time chart (compare to previous period), sales funnel (sessions → product views → add to cart → checkout → purchase), top products, traffic sources (UTM/referrer), recent orders (live), tasks ("3 invoices overdue", "5 products out of stock", "SEO score dropped").
- **Analytics** section with reports: Sales, Products, Customers (new vs returning, cohorts in V2), Traffic, Marketing (attribution per channel in V2), Invoices (aging), Inventory.
- First-party tracking: lightweight script (< 2 KB) on storefronts → `/api/e` edge endpoint → `events`. Consent-aware. Optional GA4 / Meta Pixel / TikTok Pixel injection via site settings.
- Exports (CSV) and scheduled email reports (V2).

---

## 3.8 CRM `MVP` → `V2`

- Customer list with saved views (filters: stage, tags, spent, orders, last order, location, source, marketing consent).
- Customer profile: contact info, addresses, stats (LTV, AOV, orders), timeline (orders, invoices, quotes, emails, form submissions, notes, stage changes), tasks with due dates, tags, custom fields.
- Leads from storefront forms, newsletter blocks, social/ads lead forms (V2), manual entry, CSV import.
- Pipeline (kanban) of deals/leads for service businesses: lead → contacted → quote sent → won/lost (V2).
- GDPR: export customer data, anonymize/delete.

## 3.9 Email + SMS Marketing `V2` (transactional email is `MVP`)

- **Transactional (MVP):** order confirmation, shipping, delivered, invoice issued, reminders, quote sent, portal magic link, abandoned cart (1 email). Branded with the brand kit, editable subject/intro text, sent from `orders@{merchant-domain}` after DNS verification (DKIM/SPF via Resend) or from a shared domain by default.
- **Campaigns (V2):** drag-and-drop email builder (block JSON, same principles as the page builder), AI writer ("announce summer sale 20%"), product blocks, segments, A/B subject lines, send-time optimization, stats (opens, clicks, revenue attributed).
- **Automations (V2):** welcome series, abandoned cart (3-step), browse abandonment, post-purchase review request, win-back, birthday, invoice overdue escalation. Visual flow editor (trigger → wait → condition → action).
- **SMS (V3):** Twilio with per-country sender rules, compliance (opt-in, STOP handling, quiet hours), credit-based pricing.

## 3.10 Inventory `MVP` → `V2`

- Stock per variant per location. MVP has one default location, V2 adds multiple locations and transfers.
- Movements ledger with reasons. Manual adjustments with notes.
- Low-stock threshold per variant, plus alerts (notification + daily digest email).
- Out-of-stock behavior per product: hide, show "sold out", or allow backorder.
- V2: purchase orders to suppliers, incoming stock, demand forecast ("runs out in ~9 days"), barcode scanning (PWA camera).

## 3.11 Team Roles & Permissions

| Permission area | Owner | Admin | Staff | Viewer |
|---|:-:|:-:|:-:|:-:|
| Billing & plan, delete workspace, transfer ownership | ✅ | — | — | — |
| Team management | ✅ | ✅ | — | — |
| Settings (payments, domains, taxes, shipping, integrations) | ✅ | ✅ | — | — |
| Ads: launch / change budget (V3) | ✅ | ✅ | draft only | — |
| Website, catalog, orders, invoices, customers, marketing, social, SEO | ✅ | ✅ | ✅ | read |
| Analytics | ✅ | ✅ | read | read |
| Refunds above threshold | ✅ | ✅ | request | — |

V3: custom roles with a per-permission matrix, per-site access (agencies), and SSO (SAML) on the Agency plan.

## 3.12 White-label for Agencies `V3`

- Agency account → create and manage many client workspaces from an agency console (health overview: revenue, alerts, tasks per client).
- Branding: agency logo, colors, product name, favicon, support email, custom dashboard domain (`app.agency.com`), branded emails and client portal, "Powered by" removed.
- Client access: invite client users with restricted roles. Agency staff get cross-workspace access.
- Billing: wholesale pricing per workspace. The agency can resell with its own Stripe (rebilling) or pass costs through.
- Templates: agencies save their own site templates and brand kits and reuse them across clients.

## 3.13 Settings (cross-cutting) `MVP`

General (business info, legal identity, timezone, units) · Payments (Stripe Connect onboarding status, PayPal in V2, manual methods) · Checkout (guest checkout, required fields, terms) · Shipping (zones, rates) · Taxes (rates, inclusive pricing, tax IDs) · Domains · Notifications (templates, sender) · Invoicing (numbering prefix, legal mentions, default terms, reminder schedule, logo) · Brand kit · Team · Billing & plan · AI (brand voice, default language, credit usage) · Integrations · API keys (V2) · Data export / delete.
