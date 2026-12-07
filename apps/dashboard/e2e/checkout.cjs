/**
 * Checkout end-to-end test (Sprint 5): a merchant sets up payments, shipping, VAT and a discount;
 * shoppers buy with bank transfer and with card (mock Stripe); the merchant marks paid and fulfils;
 * the last unit can't be sold twice.
 *
 * Starts its own dashboard (:3300) and storefront (:3301) with `next start` (build both first),
 * plus e2e/mock-stripe.cjs (:4020), against local Supabase. DATABASE_URL = the Supabase Postgres URL.
 *
 *   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres node e2e/checkout.cjs
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium, devices } = require('playwright');

const PORT = Number(process.env.E2E_CHECKOUT_PORT ?? 3300);
const STORE_PORT = PORT + 1;
const STRIPE_PORT = Number(process.env.MOCK_STRIPE_PORT ?? 4020);
const B = `http://localhost:${PORT}`;
const OUT = process.env.E2E_OUT ?? path.join(__dirname, '.artifacts');
fs.mkdirSync(OUT, { recursive: true });
const ROOT = path.join(__dirname, '..', '..', '..');
const stamp = Date.now().toString(36);
const slug = `shop-${stamp}`;
const sub = `tote-${stamp}`;
const store = (p = '/') => `http://${sub}.localhost:${STORE_PORT}${p}`;
const errors = [];
const step = (name) => console.log(`✓ ${name}`);
const children = new Set();

const STRIPE_ENV = { STRIPE_SECRET_KEY: 'sk_test_mock', STRIPE_API_BASE: `http://localhost:${STRIPE_PORT}`, STRIPE_WEBHOOK_SECRET: 'whsec_e2e' };

function start(cmd, args, cwd, env, label) {
  const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const logFile = fs.createWriteStream(path.join(OUT, `${label}.log`), { flags: 'w' });
  child.stdout.pipe(logFile);
  child.stderr.pipe(logFile);
  children.add(child);
  return child;
}
const kill = (child) => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } };
process.on('exit', () => children.forEach(kill));

async function waitFor(url, timeoutMs = 60_000) {
  const t = Date.now();
  while (Date.now() - t < timeoutMs) {
    try { const r = await fetch(url); if (r.status < 500) return; } catch { /* not up */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`${url} did not come up`);
}

function watch(page, label) {
  page.on('pageerror', (e) => errors.push(`${label} pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|fonts\.(googleapis|gstatic)|net::ERR/.test(m.text()) && errors.push(`${label} console: ${m.text()}`));
}

const text = async (page, sel = 'main') => (await page.locator(sel).first().textContent()) ?? '';
const shopper = async (browser, label, opts = { viewport: { width: 1280, height: 900 } }) => {
  const p = await (await browser.newContext(opts)).newPage();
  watch(p, label);
  return p;
};
async function addToCart(page, qty = 1) {
  await page.goto(store('/products/linen-tote'));
  for (let i = 1; i < qty; i++) await page.click('button[aria-label="Increase quantity"]');
  await page.click('button:has-text("Add to cart")');
  await page.locator('[data-testid="added-to-cart"]').waitFor();
}
async function fillCheckout(page, who) {
  await page.fill('input[name=email]', `${who}@buyer.test`);
  await page.fill('input[name=name]', `${who[0].toUpperCase()}${who.slice(1)} Martin`);
  await page.fill('input[name=line1]', '12 rue des Lilas');
  await page.fill('input[name=postal_code]', '69001');
  await page.fill('input[name=city]', 'Lyon');
}

(async () => {
  assert.ok(process.env.DATABASE_URL, 'set DATABASE_URL to the local Supabase Postgres URL');
  start('node', ['e2e/mock-stripe.cjs'], __dirname + '/..', { MOCK_STRIPE_PORT: String(STRIPE_PORT), MOCK_STRIPE_WEBHOOK_URL: `${B}/api/webhooks/stripe`, STRIPE_WEBHOOK_SECRET: STRIPE_ENV.STRIPE_WEBHOOK_SECRET }, 'checkout-mock-stripe');
  start(path.join(ROOT, 'apps/dashboard/node_modules/.bin/next'), ['start', '-p', String(PORT)], path.join(ROOT, 'apps/dashboard'), { ...STRIPE_ENV, STOREFRONT_INTERNAL_URL: `http://localhost:${STORE_PORT}` }, 'checkout-dashboard');
  start(path.join(ROOT, 'apps/storefront/node_modules/.bin/next'), ['start', '-p', String(STORE_PORT)], path.join(ROOT, 'apps/storefront'), STRIPE_ENV, 'checkout-storefront');
  await Promise.all([waitFor(`http://localhost:${STRIPE_PORT}/health`), waitFor(`${B}/login`), waitFor(`http://localhost:${STORE_PORT}/`)]);

  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  watch(page, 'dashboard');

  // --- Merchant: workspace (France, EUR), one product with 3 in stock, a published store -------------
  await page.goto(`${B}/signup`);
  await page.fill('#fullName', 'Camille Owner');
  await page.fill('#email', `camille+${stamp}@tote.test`);
  await page.fill('#password', 'correct-horse-9');
  await page.click('button:has-text("Create account")');
  await page.waitForURL('**/onboarding');
  await page.fill('#name', 'Atelier Tote');
  await page.fill('#slug', slug);
  await page.selectOption('#country', 'FR');
  await page.click('button:has-text("Create workspace")');
  await page.waitForURL(`**/w/${slug}/launch`);
  await page.goto(`${B}/w/${slug}/products/new`);
  await page.fill('#title', 'Linen Tote');
  await page.fill('#price', '25');
  await page.fill('#stock', '3');
  await page.selectOption('[aria-label="Status"]', 'active');
  await page.click('button:has-text("Save")');
  await page.waitForURL(/\/products\/[0-9a-f-]{36}$/);
  await page.goto(`${B}/w/${slug}/website`);
  await page.fill('#subdomain', sub);
  await page.click('button:has-text("Create my website")');
  await page.locator('h2:text-is("Pages")').waitFor({ timeout: 15000 });
  await page.locator('main button:has-text("Publish")').first().click();
  await page.locator('[data-sonner-toast]:has-text("Your store is live")').waitFor({ timeout: 20000 });
  await page.goto(`${B}/w/${slug}`);
  assert.match(await text(page), /Your store is live but can’t take orders yet/);
  step('merchant: product with stock, store published, home warns that orders are off');

  // --- Before payments are set up the store explains it can't take orders --------------------------
  const early = await shopper(browser, 'early');
  await addToCart(early);
  assert.equal(await early.locator('[data-testid="cart-count"]').textContent(), '1');
  await early.goto(store('/checkout'));
  assert.match(await text(early), /isn’t taking online orders yet/);
  assert.ok(await early.locator('[data-testid="place-order"]').isDisabled());
  step('shopper: add to cart works; checkout says the store isn’t taking orders yet');

  // --- Merchant: bank transfer, shipping zone, VAT, discount code -----------------------------------
  await page.goto(`${B}/w/${slug}/settings/payments`);
  assert.match(await text(page), /Connect Stripe/);
  await page.click('button:has-text("Bank transfer")');
  await page.fill('textarea[id^="pm-ins-bank-transfer"]', 'IBAN FR76 3000 4000 0500 0012 3456 789\nReference: your order number');
  await page.click('button:text-is("Save")');
  await page.locator('[data-sonner-toast]:has-text("Payment methods saved")').waitFor();

  await page.goto(`${B}/w/${slug}/settings/shipping`);
  await page.click('button:has-text("Add zone")');
  assert.match(await text(page, '[data-testid="shipping-zone"]'), /France/);
  await page.fill('#r-0-0', 'Colissimo');
  await page.fill('#rp-0-0', '4.90');
  await page.locator('#rp-0-0').blur();
  await page.locator('[data-testid="shipping-zone"]').locator('..').locator('button:text-is("Save")').click();
  await page.locator('[data-sonner-toast]:has-text("Shipping saved")').waitFor();
  await page.click('button:has-text("TVA 20%")');
  await page.locator('[data-testid="tax-rate"]').locator('..').locator('button:text-is("Save")').click();
  await page.locator('[data-sonner-toast]:has-text("Taxes saved")').waitFor();

  await page.goto(`${B}/w/${slug}/settings/discounts`);
  await page.fill('#d-code', 'welcome10');
  await page.fill('#d-percent', '10');
  await page.click('button:has-text("Create code")');
  await page.locator('[data-testid="discount-row"]:has-text("WELCOME10")').waitFor();
  await page.goto(`${B}/w/${slug}`);
  assert.doesNotMatch(await text(page), /can’t take orders yet/);
  step('merchant: bank transfer, France shipping 4.90 €, TVA 20% (included) and WELCOME10 set up');

  // --- Shopper 1: 2 totes, code, bank transfer -------------------------------------------------------
  const ana = await shopper(browser, 'ana');
  await addToCart(ana, 2);
  assert.equal(await ana.locator('[data-testid="cart-count"]').textContent(), '2');
  await ana.click('[data-testid="cart-link"]');
  await ana.waitForURL('**/cart');
  await ana.fill('#discount-code', 'welcome10');
  await ana.click('button:has-text("Apply")');
  await ana.locator('[data-testid="totals"]:has-text("WELCOME10")').waitFor();
  assert.match(await text(ana, '[data-testid="totals"]'), /−€5\.00/);
  await ana.click('[data-testid="go-checkout"]');
  await ana.waitForURL('**/checkout');
  assert.equal(await ana.locator('select[name=country]').inputValue(), 'FR');
  await fillCheckout(ana, 'ana');
  const totals = await text(ana, '[data-testid="totals"]');
  assert.match(totals, /Colissimo/);
  assert.match(totals, /€4\.90/);
  assert.match(totals, /Includes €8\.32 TVA 20%/); // (50 − 5 + 4.90) × 20/120
  assert.equal(await ana.locator('[data-testid="total"]').textContent(), '€49.90');
  await ana.screenshot({ path: `${OUT}/c1-checkout.png`, fullPage: true });
  await ana.click('[data-testid="place-order"]');
  await ana.waitForURL(/\/orders\/[0-9a-f]{32}$/);
  assert.equal(await ana.locator('[data-testid="order-title"]').textContent(), 'Thank you! Order #0001 is confirmed.');
  assert.match(await text(ana, '[data-testid="payment-instructions"]'), /IBAN FR76 3000/);
  await ana.waitForFunction(() => !document.querySelector('[data-testid="cart-count"]'));
  await ana.screenshot({ path: `${OUT}/c2-order-bank.png`, fullPage: true });
  const anaOrderUrl = ana.url();
  step('shopper: 2 × tote with WELCOME10 → €49.90 incl. €8.32 VAT; bank transfer order #0001 with instructions');

  // --- Merchant: sees it, marks paid, fulfils with tracking ------------------------------------------
  await page.goto(`${B}/w/${slug}`);
  assert.equal(await page.locator('[data-testid="kpi-orders"]').textContent(), '1');
  assert.equal(await page.locator('[data-testid="kpi-unpaid"]').textContent(), '1');
  assert.equal(await page.locator('[data-testid="kpi-revenue"]').textContent(), '€0.00');
  await page.goto(`${B}/w/${slug}/orders`);
  await page.click('a:text-is("#0001")');
  await page.waitForURL(/\/orders\/[0-9a-f-]{36}$/);
  assert.equal(await page.locator('[data-testid="order-total"]').textContent(), '€49.90');
  assert.match(await text(page), /Ana Martin/);
  page.once('dialog', (d) => d.accept());
  await page.click('button:has-text("Mark as paid")');
  await page.locator('[data-testid="payment-badge"]:text-is("Paid")').waitFor();
  await page.click('button:has-text("Fulfill")');
  await page.fill('#f-carrier', 'Colissimo');
  await page.fill('#f-tracking', '6A12345678901');
  await page.fill('#f-url', 'https://www.laposte.fr/outils/suivre-vos-envois?code=6A12345678901');
  await page.click('button:has-text("Mark as fulfilled")');
  await page.locator('[data-testid="fulfillment-badge"]:text-is("Fulfilled")').waitFor();
  await page.screenshot({ path: `${OUT}/c3-dashboard-order.png`, fullPage: true });
  await ana.goto(anaOrderUrl);
  assert.equal(await ana.locator('[data-testid="order-title"]').textContent(), 'Order #0001 is on its way');
  assert.match(await text(ana), /6A12345678901/);
  await page.goto(`${B}/w/${slug}/inventory`);
  assert.equal(await page.locator('input[aria-label^="Stock for Linen Tote"]').inputValue(), '1');
  step('merchant: order in dashboard → marked paid → fulfilled; customer page shows tracking; stock 3 → 1');

  // --- Merchant connects Stripe (mock onboarding) ---------------------------------------------------
  await page.goto(`${B}/w/${slug}/settings/payments`);
  await page.click('button:has-text("Connect Stripe")');
  await page.waitForURL(`**/w/${slug}/settings/payments?stripe=return`);
  await page.locator('[data-testid="stripe-status"]:has-text("Card payments on")').waitFor();
  step('merchant: Stripe Connect onboarding → card payments on');

  // --- Two shoppers want the last tote; one pays by card first --------------------------------------
  const late = await shopper(browser, 'late');
  await addToCart(late);
  const ben = await shopper(browser, 'ben', { ...devices['iPhone 13'] });
  await addToCart(ben);
  await ben.goto(store('/checkout'));
  await fillCheckout(ben, 'ben');
  await ben.click('label:has-text("Credit or debit card")');
  assert.equal(await ben.locator('[data-testid="place-order"]').textContent(), 'Pay €29.90');
  await ben.screenshot({ path: `${OUT}/c4-checkout-mobile.png`, fullPage: true });
  await ben.click('[data-testid="place-order"]');
  await ben.waitForURL(`http://localhost:${STRIPE_PORT}/pay/**`);
  assert.equal(await ben.locator('[data-testid="amount"]').textContent(), '29.90 EUR');
  await ben.click('button:has-text("Pay now")');
  await ben.waitForURL(/\/orders\/[0-9a-f]{32}$/);
  await ben.locator('[data-testid="order-title"]:text-is("Thank you! Order #0002 is confirmed.")').waitFor({ timeout: 15000 });
  const reqs = await (await fetch(`http://localhost:${STRIPE_PORT}/requests`)).json();
  const session = reqs.find((r) => r.path === '/v1/checkout/sessions');
  assert.match(session.account, /^acct_mock_/);
  assert.equal(session.body.line_items[0].price_data.unit_amount, '2990');
  assert.equal(session.body.line_items[0].price_data.currency, 'eur');
  assert.ok(reqs.some((r) => r.webhook === 'checkout.session.completed' && r.status === 200));
  step('shopper (mobile): card checkout on the store’s Stripe account → webhook → order #0002 confirmed');

  await late.goto(store('/checkout'));
  assert.match(await text(late), /Sold out/);
  assert.ok(await late.locator('[data-testid="place-order"]').isDisabled());
  await late.goto(store('/products/linen-tote'));
  assert.match(await text(late), /Sold out/);
  step('the last unit can’t be sold twice: the other cart shows it sold out and checkout is blocked');

  await page.goto(`${B}/w/${slug}/orders`);
  assert.equal(await page.locator('[data-testid="orders-table"] tbody tr').count(), 2);
  await page.goto(`${B}/w/${slug}`);
  assert.equal(await page.locator('[data-testid="kpi-revenue"]').textContent(), '€79.80');
  assert.equal(await page.locator('[data-testid="kpi-fulfill"]').textContent(), '1');
  await page.screenshot({ path: `${OUT}/c5-dashboard-home.png`, fullPage: true });
  step('dashboard: 2 orders, €79.80 paid revenue, 1 to fulfill');

  await browser.close();
  if (errors.length) {
    console.error(errors.join('\n'));
    throw new Error(`${errors.length} browser errors`);
  }
  console.log('checkout e2e passed');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
