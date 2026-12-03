/**
 * End-to-end smoke test against a running dashboard + local Supabase stack.
 *
 *   supabase start -x studio,imgproxy,edge-runtime,logflare,vector,realtime,mailpit,postgres-meta,supavisor
 *   pnpm --filter @commerceos/dashboard build && pnpm --filter @commerceos/dashboard start
 *   E2E_BASE_URL=http://localhost:3000 pnpm --filter @commerceos/dashboard e2e
 *
 * Covers Sprint 1–2: sign-up, onboarding, product with images + variants, persistence,
 * AI without credentials (friendly error, no charge), list/filters, inventory ledger,
 * collections, settings, team invite and a viewer's read-only access, mobile layout.
 * Screenshots land in E2E_OUT (default e2e/.artifacts).
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');
const sharp = require('sharp');

const B = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
const OUT = process.env.E2E_OUT ?? path.join(__dirname, '.artifacts');
fs.mkdirSync(OUT, { recursive: true });

const stamp = Date.now().toString(36);
const owner = { name: 'Jade Martin', email: `jade+${stamp}@luna.test`, pass: 'correct-horse-9' };
const viewer = { name: 'Sam Viewer', email: `sam+${stamp}@luna.test`, pass: 'correct-horse-9' };
const slug = `luna-${stamp}`;
const errors = [];
let current; // page used for failure diagnostics
const inflight = new Map();

const step = (name) => console.log(`✓ ${name}`);

function watch(page, label) {
  current = page;
  page.on('pageerror', (e) => errors.push(`${label} pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(`${label} console: ${m.text()}`));
  page.on('request', (r) => inflight.set(r, Date.now()));
  page.on('requestfinished', (r) => inflight.delete(r));
  page.on('requestfailed', (r) => inflight.delete(r));
}

async function signUp(page, u, next) {
  await page.goto(B + '/signup' + (next ? `?next=${encodeURIComponent(next)}` : ''));
  await page.fill('#fullName', u.name);
  await page.fill('#email', u.email);
  await page.fill('#password', u.pass);
  await page.click('button:has-text("Create account")');
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await ctx.newPage();
  watch(page, 'owner');

  // Sign-up → onboarding → workspace
  await signUp(page, owner);
  await page.waitForURL('**/onboarding');
  await page.fill('#name', 'Luna Skin');
  await page.fill('#slug', slug);
  await page.selectOption('#country', 'FR');
  await page.click('button:has-text("Create workspace")');
  await page.waitForURL(`**/w/${slug}/launch`); // new workspaces start in the website generator
  await page.waitForSelector('text=Let’s create your website');
  await page.goto(`${B}/w/${slug}`);
  await page.waitForSelector('text=Set up your business');
  assert.match(await page.locator('aside').textContent(), /100 AI credits/);
  await page.screenshot({ path: `${OUT}/01-home.png` });
  step('sign-up, onboarding and workspace (100 AI credits)');

  // Create a product: description, 2 images, Size option with 3 variants, prices, stock
  await page.goto(`${B}/w/${slug}/products`);
  await page.waitForSelector('text=Add your first product');
  await page.click('a:has-text("Add product") >> nth=0');
  await page.waitForURL('**/products/new');
  await page.fill('#title', 'Vitamin C Serum');
  await page.click('.ProseMirror');
  await page.keyboard.type('A 15% vitamin C serum in a 30 ml bottle. Apply every morning before moisturiser.');
  await page.fill('#bullets', 'Brightens skin tone\nLightweight texture');
  const img1 = await sharp({ create: { width: 1600, height: 1600, channels: 3, background: '#f59e0b' } }).jpeg().toBuffer();
  const img2 = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#4f46e5' } }).png().toBuffer();
  await page.setInputFiles('input[type=file]', [
    { name: 'front.jpg', mimeType: 'image/jpeg', buffer: img1 },
    { name: 'side.png', mimeType: 'image/png', buffer: img2 },
  ]);
  await page.waitForSelector('[aria-label="Alt text for image 2"]', { timeout: 30000 });
  await page.fill('[aria-label="Alt text for image 1"]', 'Amber serum bottle, front view');
  await page.click('button:has-text("Add options like size or color")');
  const values = page.locator('[aria-label="Values for Size"]');
  for (const v of ['15 ml', '30 ml', '50 ml']) {
    await values.fill(v);
    await values.press('Enter');
  }
  await page.fill('[aria-label="Price for all variants"]', '29,90');
  await page.click('button:has-text("Apply to all")');
  await page.fill('[aria-label="Price for 50 ml"]', '49');
  await page.fill('[aria-label="Stock for 15 ml"]', '12');
  await page.fill('[aria-label="Stock for 30 ml"]', '3');
  await page.fill('#product_type', 'Serums');
  await page.fill('#tags', 'vitamin c');
  await page.press('#tags', 'Enter');
  await page.fill('#meta_title', 'Vitamin C Serum 15% | Luna Skin');
  await page.selectOption('[aria-label="Status"]', 'active');
  await page.click('button:has-text("Save")');
  await page.waitForURL(/\/products\/[0-9a-f-]{36}$/, { timeout: 20000 });
  const productUrl = page.url();
  step('product created with 2 images and 3 variants');

  // Persistence after reload
  await page.reload();
  await page.waitForSelector('#title');
  assert.equal(await page.inputValue('#title'), 'Vitamin C Serum');
  assert.equal(await page.locator('tbody tr').count(), 3);
  assert.equal(await page.inputValue('[aria-label="Price for 15 ml"]'), '29.90');
  assert.equal(await page.inputValue('[aria-label="Price for 50 ml"]'), '49.00');
  assert.equal(await page.inputValue('[aria-label="Stock for 30 ml"]'), '3');
  assert.equal(await page.inputValue('[aria-label="Alt text for image 1"]'), 'Amber serum bottle, front view');
  assert.equal(await page.locator('[aria-label^="Alt text for image"]').count(), 2);
  await page.screenshot({ path: `${OUT}/02-editor.png`, fullPage: true });
  step('product data persisted (prices, stock, alt text, images)');

  // AI without credentials: friendly message, and the credit balance is unchanged
  if (!process.env.E2E_EXPECT_AI) {
    await page.click('button:has-text("Generate with AI")');
    await page.locator('[data-sonner-toast]').filter({ hasText: 'AI isn’t set up' }).first().waitFor({ timeout: 30000 });
    await page.goto(`${B}/w/${slug}/settings/ai`);
    assert.match(await page.locator('text=credits left').textContent(), /^\s*100 credits left/);
    step('AI without credentials shows a friendly error and charges nothing');
  }

  // Products list and low-stock filter
  await page.goto(`${B}/w/${slug}/products`);
  const row = (await page.locator('tbody tr').first().textContent()).replace(/\s+/g, ' ');
  assert.match(row, /Vitamin C Serum/);
  assert.match(row, /15 in stock · 3 variants/);
  assert.match(row, /€29\.90 – €49\.00/);
  await page.goto(`${B}/w/${slug}/products?status=low`);
  assert.equal(await page.locator('tbody tr').count(), 1);
  step('product list shows stock, variants and price range; low-stock filter works');

  // Inventory: set stock once (Enter + blur must not double-apply), then history
  await page.goto(`${B}/w/${slug}/inventory`);
  const stock30 = page.locator('[aria-label="Stock for Vitamin C Serum 30 ml"]');
  await stock30.fill('20');
  await stock30.press('Enter');
  await page.locator('h1').click(); // blur
  await page.waitForTimeout(1500);
  await page.reload();
  assert.equal(await page.inputValue('[aria-label="Stock for Vitamin C Serum 30 ml"]'), '20');
  await page.locator('tr:has-text("30 ml") button[aria-label="Stock history"]').click();
  await page.waitForSelector('text=Manual adjustment');
  const history = await page.locator('tr:has-text("Manual adjustment") li').allTextContents();
  assert.equal(history.filter((h) => h.includes('Manual adjustment')).length, 1, `expected one adjustment, got ${JSON.stringify(history)}`);
  assert.match(history[0], /\+17/);
  await page.screenshot({ path: `${OUT}/03-inventory.png` });
  step('inventory edit applied exactly once and recorded in history');

  // Collections: manual (add product) and automatic (by tag)
  await page.goto(`${B}/w/${slug}/products/collections`);
  await page.fill('#title', 'Bestsellers');
  await page.click('button:has-text("Create collection")');
  await page.waitForURL(/collections\/[0-9a-f-]{36}$/);
  await page.fill('[aria-label="Search products to add"]', 'serum');
  await page.locator('li:has-text("Vitamin C Serum") button:has-text("Add")').click();
  await page.waitForSelector('button[aria-label="Remove Vitamin C Serum"]');
  await page.goto(`${B}/w/${slug}/products/collections`);
  await page.fill('#title', 'Vitamin C');
  await page.click('text=Automatically');
  await page.fill('[aria-label="Condition 1 value"]', 'vitamin c');
  await page.click('button:has-text("Create collection")');
  await page.waitForURL(/collections\/[0-9a-f-]{36}$/);
  assert.match(await page.locator('h2:has-text("Products")').textContent(), /Products · 1/);
  step('manual and automatic collections');

  // AI settings persist
  await page.goto(`${B}/w/${slug}/settings/ai`);
  await page.selectOption('#language', 'fr');
  await page.fill('#tone', 'Calm, precise, no hype');
  await page.fill('#banned_words', 'cheap, miracle');
  await page.click('button:has-text("Save")');
  await page.locator('form [role=status]:has-text("AI settings saved")').waitFor({ timeout: 15000 });
  await page.reload();
  assert.equal(await page.inputValue('#language'), 'fr');
  assert.equal(await page.inputValue('#banned_words'), 'cheap, miracle');
  step('AI settings saved and persisted');

  // Team: invite a viewer
  await page.goto(`${B}/w/${slug}/settings/team`);
  await page.fill('#invite-email', viewer.email);
  await page.selectOption('#invite-role', 'viewer');
  await page.click('button:has-text("Send invite")');
  const link = await page.locator('code').textContent({ timeout: 15000 });
  await page.waitForSelector(`text=${viewer.email}`); // pending list refreshed
  step('viewer invited; pending invitation listed');

  // Viewer: accept invite; read-only everywhere
  const vctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const vp = await vctx.newPage();
  watch(vp, 'viewer');
  const invitePath = new URL(link).pathname;
  await signUp(vp, viewer, invitePath);
  await vp.waitForURL('**' + invitePath);
  await vp.click('button:has-text("Accept invitation")');
  await vp.waitForURL(`**/w/${slug}`);
  await vp.goto(productUrl);
  await vp.waitForSelector('#title');
  assert.equal(await vp.locator('#title').isDisabled(), true);
  assert.equal(await vp.locator('button:has-text("Save")').count(), 0);
  assert.equal(await vp.locator('button:has-text("Generate with AI")').count(), 0);
  await vp.goto(`${B}/w/${slug}/products`);
  assert.equal(await vp.locator('[aria-label="Select all products"]').count(), 0);
  assert.equal(await vp.locator('a:has-text("Add product")').count(), 0);
  assert.equal((await vp.goto(`${B}/w/${slug}/products/new`)).status(), 404);
  await vp.goto(`${B}/w/${slug}/settings/team`);
  assert.equal(await vp.locator('#invite-email').count(), 0);
  step('viewer has read-only access (no save, AI, bulk actions, new product or invites)');

  // Mobile (dark): no horizontal overflow, bottom tab bar visible
  current = page;
  const m = await browser.newContext({ ...devices['iPhone 13'], colorScheme: 'dark', storageState: await ctx.storageState() });
  const mp = await m.newPage();
  await mp.goto(`${B}/w/${slug}/products`);
  await mp.waitForSelector('tbody tr');
  assert.equal(await mp.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  assert.equal(await mp.locator('nav[aria-label="Main"]:visible').count(), 1);
  await mp.screenshot({ path: `${OUT}/04-mobile-products.png` });
  await mp.goto(productUrl);
  await mp.waitForSelector('#title');
  assert.equal(await mp.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  step('mobile layout: no horizontal overflow, tab bar visible');

  assert.deepEqual(errors, [], 'browser console/page errors');
  step('no browser errors');
  await browser.close();
})().catch(async (e) => {
  console.error(`\n✗ ${e.message.split('\n').slice(0, 6).join('\n  ')}`);
  if (current) {
    console.error('  at', current.url());
    await current.screenshot({ path: `${OUT}/failure.png`, fullPage: true }).catch(() => {});
    console.error('  busy buttons:', await current.locator('button[aria-busy=true]').count().catch(() => '?'));
    console.error('  alerts:', await current.locator('[role=alert],[role=status]').allTextContents().catch(() => []));
  }
  for (const [r, t] of inflight) console.error(`  in flight ${Math.round((Date.now() - t) / 1000)}s: ${r.method()} ${r.url()}`);
  if (errors.length) console.error('  browser errors:', errors);
  process.exit(1);
});
