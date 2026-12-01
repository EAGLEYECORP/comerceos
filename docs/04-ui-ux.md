# 4. UI/UX Structure

## 4.1 Design principles

Inspired by **Shopify** (commerce clarity), **Notion** (calm, content-first, slash commands) and **Linear** (speed, keyboard-first, density done right).

1. **Fast feels premium.** Optimistic updates, skeletons instead of spinners, sub-300 ms navigation, everything reachable with ⌘K.
2. **One primary action per screen.** Top right, always the same position.
3. **AI is a teammate, not a gimmick.** AI actions live next to the field they affect (✨ button), always show a preview or diff before applying, display their credit cost and are undoable.
4. **Progressive disclosure.** Beginners see a guided checklist and defaults. Power users get bulk actions, saved views and keyboard shortcuts.
5. **Calm density.** 14 px base text, 8 px grid, neutral palette with one accent, color used only for status.

## 4.2 Design system (`packages/ui`)

| Token | Value |
|---|---|
| Font | Inter (UI), JetBrains Mono (numbers in tables, IDs) |
| Radius | 6 px controls, 10 px cards, 14 px modals |
| Neutrals | Zinc scale. Light: bg `#FFFFFF`, surface `#FAFAFA`, border `#E4E4E7`. Dark: bg `#09090B`, surface `#18181B`, border `#27272A` |
| Accent | Indigo 600 `#4F46E5` (white-label overridable via CSS variables) |
| Status | Success emerald, warning amber, danger rose, info sky. Always paired with icon and text, never color alone |
| Elevation | Borders over shadows. One shadow level for popovers/modals |
| Motion | 150 ms ease-out for UI, 250 ms for panels. Respects `prefers-reduced-motion` |
| Icons | Lucide, 16 px in UI, 20 px in nav |

**Core components:** AppShell, Sidebar, CommandMenu (⌘K), DataTable (TanStack: sort, filter chips, column visibility, saved views, bulk action bar, inline edit, virtualized), EntityHeader, StatusBadge, KPI tile, Chart (Recharts/Tremor style), EmptyState (illustration + one CTA + "Generate with AI" where relevant), Sheet (side panel for quick view/edit), Dialog, Stepper/Wizard, AIButton + AIDiff, MoneyInput (currency-aware), RichText (Tiptap), MediaPicker (upload / library / AI / stock), Timeline, Kanban, Calendar, Toast, ProgressToast (background jobs), FileDropzone.

**Dark mode** and **RTL** (for Arabic markets) are supported from MVP because every component uses logical CSS properties.

## 4.3 App shell & navigation

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ [≡] Luna Skin ▾      🔍 Search or jump to…  ⌘K          ✨ Ask AI   🔔  (JD) │  ← top bar
├───────────────┬──────────────────────────────────────────────────────────────┤
│ 🏠 Home        │  Breadcrumb / Title                         [Secondary] [Primary]│
│ 📦 Orders  12  │  ─────────────────────────────────────────────────────────── │
│ 🏷 Products    │                                                              │
│ 👥 Customers   │                    page content                              │
│ 🧾 Invoices    │                                                              │
│ ─────────────  │                                                              │
│ 🌐 Website     │                                                              │
│ 📣 Marketing ▸ │   (Email · SMS · Automations · Discounts)                    │
│ 💬 Social      │                                                              │
│ 🎯 Ads         │                                                              │
│ 🔎 SEO         │                                                              │
│ 📊 Analytics   │                                                              │
│ ─────────────  │                                                              │
│ 🧩 Apps        │                                                              │
│ ⚙️ Settings    │                                                              │
│ ⓘ Setup 4/7   │  ← onboarding checklist (until done)                          │
└───────────────┴──────────────────────────────────────────────────────────────┘
```

- **Workspace switcher** (top left): workspaces, "Create workspace" and, in V3, the agency console.
- **Sidebar** is collapsible (`[`) with badges for actionable counts (unfulfilled orders, overdue invoices). Modules that aren't enabled on the current plan show a lock and an upgrade sheet.
- **⌘K command menu:** navigate ("go to orders"), search entities (orders by number, customers, products), run actions ("create invoice", "new product", "run SEO audit") and ask AI.
- **"Ask AI" panel** (right drawer): context-aware assistant that knows the current page ("Why did conversion drop this week?", "Write a sale announcement for this product"), with tool calls into the same Server Actions the UI uses, behind confirmations.
- **Keyboard shortcuts:** `g o` orders, `g p` products, `c` create (contextual), `/` focus search, `j/k` move in lists, `e` edit, `?` help.
- **Mobile (< 768 px):** sidebar becomes a bottom tab bar (Home, Orders, Products, Customers, More). Tables become card lists. The editor is view-only with quick text edits. The dashboard is also a PWA with push notifications for new orders.

## 4.4 Route map (dashboard: `app.commerceos.io`)

```
/login /signup /forgot /invite/[token]
/onboarding                          wizard (steps 1–4 + generating + preview)
/w/[ws]/                             Home
/w/[ws]/orders                       list (tabs: All · Unfulfilled · Unpaid · Open · Archived) + saved views
/w/[ws]/orders/new                   manual order
/w/[ws]/orders/[id]                  detail: items, payment, fulfillment, timeline, customer card, invoice
/w/[ws]/products                     list (grid/table), bulk AI, bulk edit
/w/[ws]/products/new|[id]            editor: media, content (✨ per field), variants, inventory, SEO, social/ad copy tabs
/w/[ws]/products/import              source picker → mapping → options → progress → review queue
/w/[ws]/products/collections[/id]
/w/[ws]/inventory                    stock table, movements, low stock
/w/[ws]/customers                    list + segments
/w/[ws]/customers/[id]               profile + timeline
/w/[ws]/customers/pipeline           kanban (V2)
/w/[ws]/invoices                     tabs: Invoices · Quotes · Credit notes · Recurring (V2); aging summary strip
/w/[ws]/invoices/new|[id]            document editor with live PDF preview (split view)
/w/[ws]/quotes/new|[id]
/w/[ws]/website                      sites overview: preview thumbnail, status, domain, pages list, Publish
/w/[ws]/website/editor/[pageId]      full-screen editor (own layout, no sidebar)
/w/[ws]/website/theme | navigation | domains | blog (V2)
/w/[ws]/marketing/email|sms|automations|discounts|segments
/w/[ws]/social                       overview (accounts + setup status), calendar, composer, analytics
/w/[ws]/social/setup                 guided creation wizard
/w/[ws]/ads                          overview (unified KPIs), campaigns, creatives studio, recommendations
/w/[ws]/seo                          score + issues, keywords (V2), rankings (V2), backlinks (V3), local (V3), redirects
/w/[ws]/analytics/[report]
/w/[ws]/settings/[section]
/agency                              (V3) client workspaces console
```

## 4.5 Key screens

### Home
```
Good morning, Jade                                   [Last 30 days ▾]  [Compare ▾]
┌─ Revenue ───┐┌─ Orders ───┐┌─ AOV ──────┐┌─ Conversion ┐┌─ Sessions ──┐
│ €12,480 ▲18%││ 214 ▲9%    ││ €58.3 ▲7%  ││ 2.4% ▼0.2   ││ 8,912 ▲21%  │
└─────────────┘└────────────┘└────────────┘└─────────────┘└─────────────┘
┌─ Revenue over time ────────────────────────┐┌─ Needs attention ─────────────┐
│  ▁▂▃▅▄▆▇▆█  (vs previous, dashed)           ││ ● 8 orders to fulfill   →     │
└────────────────────────────────────────────┘│ ● 3 invoices overdue €1,240 → │
┌─ Funnel ─────────┐┌─ Top products ─────────┐│ ● 5 variants low on stock →   │
│ Sessions  8,912  ││ 1 Vitamin C Serum €3.2k││ ● SEO: 12 pages missing meta →│
│ Product   3,105  ││ 2 Night Cream     €2.1k│└───────────────────────────────┘
│ Cart        702  ││ ...                    │┌─ Live activity ──────────────┐
│ Checkout    310  │└────────────────────────┘│ 🟢 #1214 €84.00 · 2 min ago   │
│ Purchase    214  │                          │ 🧾 INV-0042 paid · 1 h ago    │
└──────────────────┘                          └───────────────────────────────┘
```

### Product editor
Two-column layout. Left (main): title ✨, description (rich text) ✨, bullets ✨, media (drag to reorder, ✨ alt text, ✨ background), variants table, pricing. Right (sidebar cards): Status, Organization (type, vendor, tags, collections), Inventory summary, Sales channels. Tabs on top: **Details · SEO · Marketing copy · Translations (V2) · History**. The SEO tab shows a Google snippet preview with character counters and ✨ generate. Marketing copy shows ad copy variants and social posts with "Send to composer".

### Document editor (invoice/quote)
Split view: form on the left (client, dates, lines table with keyboard-friendly entry, taxes, notes, terms), **live PDF preview** on the right that updates as you type. Footer actions: Save draft · Preview email · **Issue & send**. Once issued, the form locks and the actions become Download PDF · Copy payment link · Record payment · Send reminder · Void · Create credit note.

### Website editor (full-screen)
```
┌ ← Back  Home ▾  [Desktop|Tablet|Mobile]   Undo Redo   Saved ✓   [Preview] [Publish] ┐
├─ Sections ─────┬────────────── iframe preview (live site renderer) ──────────┬─ Settings ──┤
│ ▸ Header       │                                                            │ Hero split  │
│ ▾ Hero split ● │   ┌───────────────── selected outline ──────────────┐      │ Heading     │
│   · Heading    │   │  Glow naturally.             [image]             │      │ [ text ✨ ] │
│   · Button     │   └──────────────────────────────────────────────────┘      │ Image       │
│ ▸ Product grid │                                                            │ Layout ◐◑   │
│ ▸ Testimonials │                                                            │ Background  │
│ + Add section  │                                                            │ ✨ Regenerate│
│ ▸ Footer       │                                                            │ section…    │
├─ Pages · Theme ┘                                                            └─────────────┘
```

### Social calendar
Month/week toggle, network filter chips, posts as cards with network icons and thumbnails, drag to reschedule, empty days show "+" and an "✨ Fill the week" suggestion. Composer opens in a large sheet with per-network preview tabs.

### Ads overview
KPI strip (Spend, Revenue attributed, CommerceOS ROAS, Platform ROAS, CPA). Network split chart. Campaign table with inline sparkline and status toggle (V3). The **Recommendations** card lists AI suggestions with an "Apply" button and its expected impact.

### SEO
A large score dial plus trend, issue groups by severity in accordions with affected URLs, a "Fix with AI" button per group and a "Fix all" in the header. Tabs for Keywords, Rankings, Backlinks, Local and Redirects.

## 4.6 Storefront UX (generated sites)

- Templates share one block system. Brand tokens change the look, and template families change section composition and art direction.
- **Must-haves on every template:** sticky header with search and cart count, mega-menu for collections, product page with gallery (swipe on mobile), variant pickers (swatches for color), sticky add-to-cart on mobile, trust badges, shipping/returns accordion, reviews section (V2: native reviews), related products, breadcrumbs, cart drawer with free-shipping progress bar, locale/currency switcher (V2), accessible focus states, cookie banner.
- **Order tracking page** (`/track/[token]`): status stepper, map-free timeline, items, "Need help?" contact, upsell strip (V2).
- **Client portal** (`/account`, or `portal.{domain}` when white-labelled): magic-link sign-in. Tabs: Orders · Invoices · Quotes · Addresses · Profile. An invoice row shows status, amount due and actions (Download PDF, Pay). A quote shows Accept/Decline with a signature box.

## 4.7 Accessibility & i18n

- WCAG 2.2 AA: contrast checks run on the generated palettes (the generator rejects failing palettes), keyboard navigation throughout, focus rings, ARIA on custom widgets (Radix primitives), reduced motion.
- Dashboard UI languages at launch: English, French, Spanish, Arabic (RTL). Strings go through `next-intl`. Dates, numbers and currency use `Intl`.
- Storefront: any locale. Content is translated per entity, and UI strings (cart, checkout labels) ship in 20+ languages.

## 4.8 Empty states & first-run

Every list has an empty state with (1) one sentence on the value, (2) a primary CTA, and (3) an AI shortcut where it makes sense. Examples: Products, "Import from Shopify or CSV, or let AI draft starter products". Social, "Create your brand's pages in 5 minutes". SEO, "Run your first audit, it takes about 30 seconds". The setup checklist in the sidebar tracks activation milestones and disappears at 100%.
