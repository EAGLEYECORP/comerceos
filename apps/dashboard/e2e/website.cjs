/**
 * Website builder + storefront end-to-end test (Sprint 3).
 * Needs: local Supabase, dashboard (E2E_BASE_URL) and storefront (E2E_STORE_URL_TEMPLATE) running,
 * with the dashboard configured to revalidate the storefront (STOREFRONT_INTERNAL_URL + REVALIDATE_SECRET).
 *
 *   E2E_BASE_URL=http://localhost:3000 E2E_STORE_URL_TEMPLATE=http://{sub}.localhost:3001 node e2e/website.cjs
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');
const sharp = require('sharp');

const B = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
const STORE_TPL = process.env.E2E_STORE_URL_TEMPLATE ?? 'http://{sub}.localhost:3001';
const OUT = process.env.E2E_OUT ?? path.join(__dirname, '.artifacts');
fs.mkdirSync(OUT, { recursive: true });

const stamp = Date.now().toString(36);
const slug = `site-${stamp}`;
const sub = `luna-${stamp}`;
const store = (p = '/') => STORE_TPL.replace('{sub}', sub) + p;
const errors = [];
let current;
const step = (name) => console.log(`✓ ${name}`);

function watch(page, label) {
  current = page;
  page.on('pageerror', (e) => errors.push(`${label} pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|fonts\.(googleapis|gstatic)/.test(m.text()) && errors.push(`${label} console: ${m.text()}`));
}

async function waitForText(page, url, text, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await page.goto(url);
    if (res && res.ok() && (await page.content()).includes(text)) return Date.now() - start;
    await page.waitForTimeout(250);
  }
  throw new Error(`"${text}" did not appear at ${url} within ${timeoutMs}ms`);
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  watch(page, 'dashboard');

  // Setup: account, workspace, one active product with a photo
  await page.goto(`${B}/signup`);
  await page.fill('#fullName', 'Ana Builder');
  await page.fill('#email', `ana+${stamp}@luna.test`);
  await page.fill('#password', 'correct-horse-9');
  await page.click('button:has-text("Create account")');
  await page.waitForURL('**/onboarding');
  await page.fill('#name', 'Luna Skin');
  await page.fill('#slug', slug);
  await page.click('button:has-text("Create workspace")');
  await page.waitForURL(`**/w/${slug}/launch`);
  await page.goto(`${B}/w/${slug}/products/new`);
  await page.fill('#title', 'Rose Face Oil');
  await page.fill('#price', '34');
  await page.setInputFiles('input[type=file]', [{ name: 'oil.jpg', mimeType: 'image/jpeg', buffer: await sharp({ create: { width: 1200, height: 1200, channels: 3, background: '#e8a0a8' } }).jpeg().toBuffer() }]);
  await page.waitForSelector('[aria-label="Alt text for image 1"]', { timeout: 30000 });
  await page.fill('[aria-label="Alt text for image 1"]', 'Rose face oil bottle');
  await page.selectOption('[aria-label="Status"]', 'active');
  await page.click('button:has-text("Save")');
  await page.waitForURL(/\/products\/[0-9a-f-]{36}$/);
  step('setup: workspace with an active product');

  // Create the site
  await page.goto(`${B}/w/${slug}/website`);
  await page.fill('#subdomain', sub);
  await page.click('label:has-text("Fresh")');
  await page.click('button:has-text("Create my website")');
  await page.locator('h2:text-is("Pages")').waitFor({ timeout: 15000 });
  assert.equal(await page.locator('li:has-text("/about")').count(), 1);
  assert.match(await page.locator('text=Not published yet').first().textContent(), /Not published/);
  const pre = await (await browser.newContext()).newPage();
  await pre.goto(store('/'));
  assert.match(await pre.content(), /Store not found/);
  step('site created with starter pages; store not live before publishing');

  // Editor: preview renders the draft
  await page.click('a:has-text("Edit site")');
  await page.waitForURL(/\/website\/editor\/[0-9a-f-]{36}/);
  const frame = page.frameLocator('iframe[title="Page preview"]');
  await frame.locator('h1:has-text("Made to be lived in")').waitFor({ timeout: 20000 });
  await frame.locator('text=Rose Face Oil').first().waitFor();
  await page.screenshot({ path: `${OUT}/w1-editor.png` });
  step('editor preview renders the draft with real products');

  // Edit the hero heading from the settings panel → preview updates live
  await page.locator('ul[aria-label="Sections"] button:has-text("Hero: centered")').click();
  const heading = page.locator('aside[aria-label="Hero: centered settings"] input').nth(1);
  await heading.fill('Glow, naturally');
  await frame.locator('h1:has-text("Glow, naturally")').waitFor();
  step('settings panel edits update the preview live');

  // Inline edit inside the preview (double-click, type, Enter)
  const sub2 = frame.locator('[data-cos-field="subheading"]').first();
  await sub2.dblclick();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('Clean skincare made in small batches.');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => [...document.querySelectorAll('aside textarea')].some((t) => t.value === 'Clean skincare made in small batches.'));
  step('inline text edit in the preview syncs to the settings panel');

  // Add a section, reorder, undo/redo
  const count = () => page.locator('ul[aria-label="Sections"] > li').count();
  const before = await count();
  await page.click('button:has-text("Add section")');
  await page.click('[role=dialog] button:has-text("FAQ")');
  assert.equal(await count(), before + 1);
  await frame.locator('h2:has-text("Frequently asked questions")').waitFor();
  await page.click('button[aria-label="Undo"]');
  assert.equal(await count(), before);
  await page.click('button[aria-label="Redo"]');
  assert.equal(await count(), before + 1);
  const order = async () => (await page.locator('ul[aria-label="Sections"] > li button[aria-current], ul[aria-label="Sections"] > li button:not([aria-label])').allTextContents()).map((t) => t.trim());
  await page.locator('ul[aria-label="Sections"] button:has-text("Hero: centered")').click();
  const idxBefore = (await order()).findIndex((t) => t.startsWith('Hero: centered'));
  await page.click('button[aria-label="Move section down"]');
  const idxAfter = (await order()).findIndex((t) => t.startsWith('Hero: centered'));
  assert.equal(idxAfter, idxBefore + 1);
  await page.click('button[aria-label="Move section up"]');
  step('add section, undo/redo, and reorder work');

  // Theme: switch preset → preview CSS variables change
  await page.click('[role=tab]:has-text("theme")');
  await page.click('button[title="Midnight"]');
  await page.waitForFunction(() => {
    const doc = document.querySelector('iframe[title="Page preview"]').contentDocument;
    return doc && getComputedStyle(doc.querySelector('.cos-root')).getPropertyValue('--c-bg').trim() === '#0f1115';
  });
  await page.locator('[role=status]:has-text("Saved")').waitFor({ timeout: 15000 });
  await page.screenshot({ path: `${OUT}/w2-editor-theme.png` });
  step('theme preset applies live; changes autosaved');

  // Publish → live within seconds
  const t0 = Date.now();
  await page.click('header button:has-text("Publish")');
  await page.locator('[data-sonner-toast]:has-text("Your store is live")').waitFor({ timeout: 20000 });
  const shopper = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  watch(shopper, 'store');
  await waitForText(shopper, store('/'), 'Glow, naturally', 10000);
  const liveMs = Date.now() - t0;
  assert.ok(liveMs < 5000, `store took ${liveMs}ms to show the published page`);
  step(`published; store showed the change ${liveMs}ms after clicking Publish`);

  // Storefront content and theme
  const html = await shopper.content();
  assert.match(html, /Clean skincare made in small batches\./);
  assert.match(html, /Frequently asked questions/);
  assert.match(html, /Rose Face Oil/);
  assert.equal(await shopper.evaluate(() => getComputedStyle(document.querySelector('.cos-root')).getPropertyValue('--c-bg').trim()), '#0f1115');
  const ldTypes = await shopper.$$eval('script[type="application/ld+json"]', (els) => els.map((e) => JSON.parse(e.textContent)['@type']));
  assert.ok(ldTypes.includes('FAQPage') && ldTypes.includes('Organization'), `structured data types: ${ldTypes}`);
  assert.match(await shopper.title(), /Luna Skin/);
  await shopper.screenshot({ path: `${OUT}/w3-store-home.png`, fullPage: true });
  step('store home: published content, theme, products, FAQ structured data');

  // Product, collection, search pages
  await shopper.click('a[href="/products/rose-face-oil"] >> nth=0');
  await shopper.waitForURL('**/products/rose-face-oil');
  assert.equal(await shopper.locator('h1').textContent(), 'Rose Face Oil');
  assert.match(await shopper.locator("main").textContent(), /\$34\.00/); // workspace currency (USD default)
  assert.match(await shopper.locator("main").textContent(), /Sold out/); // saved with 0 stock
  const ld = (await shopper.$$eval('script[type="application/ld+json"]', (els) => els.map((e) => JSON.parse(e.textContent)))).find((x) => x['@type'] === 'Product');
  assert.equal(ld.offers.lowPrice, '34.00');
  assert.equal(await shopper.locator('link[rel=canonical]').getAttribute('href'), `https://${sub}.commerceos.store/products/rose-face-oil`);
  await shopper.screenshot({ path: `${OUT}/w4-store-product.png`, fullPage: true });
  await shopper.goto(store('/collections/all'));
  assert.equal(await shopper.locator('a[href="/products/rose-face-oil"]').count() > 0, true);
  await shopper.goto(store('/search?q=rose'));
  assert.match(await shopper.locator('main').textContent(), /1 result/);
  assert.equal((await shopper.goto(store('/products/does-not-exist'))).status(), 404);
  step('product page (price, JSON-LD, canonical), collection, search, 404');

  // SEO + PWA files (fetched from the page: only the browser resolves *.localhost)
  await shopper.goto(store('/'));
  const get = (p) => shopper.evaluate(async (u) => { const r = await fetch(u); return { status: r.status, type: r.headers.get('content-type'), body: await r.text() }; }, p);
  const sitemap = await get('/sitemap.xml');
  assert.match(sitemap.type, /xml/);
  assert.match(sitemap.body, /<loc>https:\/\/[^<]+\/products\/rose-face-oil<\/loc>/);
  assert.match(sitemap.body, /<loc>https:\/\/[^<]+\/about<\/loc>/);
  assert.match((await get('/robots.txt')).body, /Sitemap: https:\/\/.+\/sitemap\.xml/);
  const manifest = await get('/manifest.webmanifest');
  assert.match(manifest.type, /manifest\+json/);
  assert.equal(JSON.parse(manifest.body).name, 'Luna Skin');
  assert.match((await get('/sw.js')).body, /addEventListener\('fetch'/);
  assert.equal(await shopper.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())), true);
  step('sitemap.xml, robots.txt, web manifest and service worker');

  // Newsletter form → CRM lead
  await shopper.goto(store('/'));
  await shopper.fill('input[name=email]', `fan+${stamp}@example.com`);
  await shopper.click('button:has-text("Subscribe")');
  await shopper.locator('text=You’re on the list').waitFor({ timeout: 10000 });
  step('newsletter signup on the store succeeds');

  // Draft isolation: edit without publishing → store unchanged
  await page.click('[role=tab]:has-text("sections")');
  await page.locator('ul[aria-label="Sections"] button:has-text("Hero: centered")').click();
  await page.locator('aside[aria-label="Hero: centered settings"] input').nth(1).fill('Unpublished draft heading');
  await page.locator('[role=status]:has-text("Saved")').waitFor({ timeout: 15000 });
  await shopper.waitForTimeout(1500);
  await shopper.goto(store('/'));
  assert.match(await shopper.content(), /Glow, naturally/);
  assert.doesNotMatch(await shopper.content(), /Unpublished draft heading/);
  step('unpublished draft edits never reach the live store');

  // Navigation menu → live after publish
  current = page;
  await page.goto(`${B}/w/${slug}/website/navigation`);
  const headerRows = await page.locator('input[aria-label="Label"]').count() - 2; // footer has 2 starter links
  await page.locator('button:has-text("Add link") >> nth=0').click();
  await page.locator('input[aria-label="Label"]').nth(headerRows).fill('Journal');
  await page.locator('input[aria-label="Link"]').nth(headerRows).fill('/about');
  await page.click('button:has-text("Save menus")');
  await page.locator('[data-sonner-toast]:has-text("Menus saved")').waitFor();
  await page.goto(`${B}/w/${slug}/website`);
  await page.click('main button:has-text("Publish")');
  await page.locator('[data-sonner-toast]:has-text("Your store is live")').waitFor({ timeout: 20000 });
  await waitForText(shopper, store('/'), '>Journal<', 10000);
  assert.match(await shopper.content(), /Unpublished draft heading/); // the draft went live with this publish
  step('menu edits go live on publish');

  // Mobile store
  const mobile = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
  await mobile.goto(store('/'));
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await mobile.screenshot({ path: `${OUT}/w5-store-mobile.png` });
  await mobile.goto(store('/products/rose-face-oil'));
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  step('store is responsive (no horizontal overflow on mobile)');

  assert.deepEqual(errors, [], 'browser console/page errors');
  step('no browser errors');
  console.log(`STORE ${store('/')}`);
  await browser.close();
})().catch(async (e) => {
  console.error(`\n✗ ${e.message.split('\n').slice(0, 6).join('\n  ')}`);
  if (current) {
    console.error('  at', current.url());
    await current.screenshot({ path: `${OUT}/w-failure.png`, fullPage: true }).catch(() => {});
  }
  if (errors.length) console.error('  browser errors:', errors);
  process.exit(1);
});
