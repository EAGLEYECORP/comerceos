/**
 * AI site generator end-to-end test (Sprint 4). Runs its own dashboard
 * (`next start`, so build first) and a mock Anthropic API, against local Supabase:
 *
 *   1. Without AI: the wizard falls back to designer themes and template copy,
 *      and still produces a complete site (pages, legal pages, sample products).
 *   2. With AI (mock): AI looks, AI copy in the editor; the dashboard is killed
 *      mid-generation and restarted, and the job resumes from its last finished
 *      step without duplicating the site or the products.
 *   3. "Rewrite with AI" in the editor: review the changes, apply, undo.
 *
 *   pnpm --filter @commerceos/dashboard build
 *   node e2e/launch.cjs        # E2E_LAUNCH_PORT (default 3200), MOCK_PORT (default 4010)
 */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const PORT = Number(process.env.E2E_LAUNCH_PORT ?? 3200);
const MOCK_PORT = Number(process.env.MOCK_PORT ?? 4010);
const B = `http://localhost:${PORT}`;
const STORE_TPL = process.env.E2E_STORE_URL_TEMPLATE ?? 'http://{sub}.localhost:3001';
const OUT = process.env.E2E_OUT ?? path.join(__dirname, '.artifacts');
fs.mkdirSync(OUT, { recursive: true });
const DIR = path.join(__dirname, '..');
const stamp = Date.now().toString(36);
const errors = [];
const step = (name) => console.log(`✓ ${name}`);
const children = new Set();

function start(cmd, args, env, label) {
  const merged = { ...process.env, ...env };
  for (const [k, v] of Object.entries(merged)) if (v === null) delete merged[k];
  const child = spawn(cmd, args, { cwd: DIR, env: merged, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const logFile = fs.createWriteStream(path.join(OUT, `${label}.log`), { flags: 'a' });
  child.stdout.pipe(logFile);
  child.stderr.pipe(logFile);
  children.add(child);
  child.on('exit', () => children.delete(child));
  return child;
}
const kill = (child) => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ } };
process.on('exit', () => children.forEach(kill));

async function waitFor(url, timeoutMs = 60_000) {
  const t = Date.now();
  while (Date.now() - t < timeoutMs) {
    try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`${url} did not come up`);
}

async function startDashboard(ai) {
  const env = ai
    ? { ANTHROPIC_BASE_URL: `http://localhost:${MOCK_PORT}`, ANTHROPIC_API_KEY: 'test-key' }
    : { ANTHROPIC_BASE_URL: null, ANTHROPIC_API_KEY: null };
  const child = start('pnpm', ['exec', 'next', 'start', '-p', String(PORT)], env, 'launch-dashboard');
  await waitFor(`${B}/login`);
  return child;
}

function watch(page, label) {
  page.on('pageerror', (e) => errors.push(`${label} pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|fonts\.(googleapis|gstatic)|net::ERR/.test(m.text()) && errors.push(`${label} console: ${m.text()}`));
}

async function signUpToWizard(browser, who) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  watch(page, who);
  await page.goto(`${B}/signup`);
  await page.fill('#fullName', 'Lune Owner');
  await page.fill('#email', `${who}+${stamp}@lune.test`);
  await page.fill('#password', 'correct-horse-9');
  await page.click('button:has-text("Create account")');
  await page.waitForURL('**/onboarding');
  await page.fill('#name', 'Maison Lune');
  const slug = `${who}-${stamp}`;
  await page.fill('#slug', slug);
  await page.selectOption('#country', 'FR');
  await page.click('button:has-text("Create workspace")');
  await page.waitForURL(`**/w/${slug}/launch`);
  await page.waitForSelector('text=Let’s create your website');
  return { page, slug };
}

async function answerWizard(page, sub, { expectLook }) {
  await page.fill('#l-niche', 'candle'); // suggestions filter as you type
  await page.click('button:has-text("Candles & home fragrance")');
  await page.fill('#l-desc', 'We hand-pour soy candles in small batches in Lyon.');
  await page.fill('#l-sub', sub);
  await page.click('button:has-text("Continue")');
  await page.locator('[data-testid="look"]').nth(2).waitFor({ timeout: 30_000 });
  assert.equal(await page.locator('[data-testid="look"]').count(), 3);
  await page.locator(`[data-testid="look"]:has-text("${expectLook}")`).waitFor();
  await page.locator('[data-testid="look"]').nth(1).click();
  assert.equal(await page.locator('[data-testid="look"]').nth(1).getAttribute('aria-checked'), 'true');
  await page.screenshot({ path: `${OUT}/l-looks-${sub}.png` });
  await page.click('button:has-text("Continue")');
  await page.click('summary:has-text("Details for your contact and legal pages")');
  await page.fill('#l-legal', 'Maison Lune SAS');
  await page.click('button:has-text("Generate my website")');
  await page.waitForURL(/\?job=[0-9a-f-]{36}/);
}

const statuses = (page) => page.locator('[data-testid="progress"] li').evaluateAll((els) => els.map((e) => e.getAttribute('data-status')));

(async () => {
  const mock = start('node', ['e2e/mock-anthropic.cjs'], { MOCK_PORT: String(MOCK_PORT), MOCK_DELAY_MS: '2500' }, 'mock-anthropic');
  await waitFor(`http://localhost:${MOCK_PORT}/health`);
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

  // ---------------------------------------------------------------------------
  // 1. Without AI: designer themes + template copy, still a complete site
  // ---------------------------------------------------------------------------
  let dashboard = await startDashboard(false);
  {
    const { page, slug } = await signUpToWizard(browser, 'plain');
    step('new workspace lands in the website generator');
    const t0 = Date.now();
    await answerWizard(page, `plain-${stamp}`, { expectLook: 'Elegant' });
    await page.locator('h1:has-text("Your website is ready")').waitFor({ timeout: 60_000 });
    const took = Date.now() - t0;
    assert.ok((await statuses(page)).every((s) => s === 'done' || s === 'skipped'), 'all steps finished');
    assert.ok(await page.locator('text=Some content comes from our templates').isVisible());
    await page.screenshot({ path: `${OUT}/l-ready-plain.png` });
    step(`template path: site generated in ${(took / 1000).toFixed(1)}s (incl. wizard)`);

    await page.click('button:has-text("Review and edit")');
    await page.waitForURL(/\/website\/editor\/[0-9a-f-]{36}/);
    const frame = page.frameLocator('iframe[title="Page preview"]');
    await frame.locator('text=Make yourself at home').first().waitFor({ timeout: 20_000 });
    await frame.locator('text=Stoneware Mug').first().waitFor();
    await frame.locator('footer >> text=Terms of sale').waitFor();
    step('editor shows the home template with sample products and legal links in the footer');

    await page.goto(`${B}/w/${slug}/website`);
    for (const p of ['/', '/about', '/contact', '/terms', '/privacy', '/returns', '/legal-notice']) {
      assert.equal(await page.locator(`li:has-text("${p}")`).count() >= 1, true, `page ${p} exists`);
    }
    await page.locator('[data-testid="sample-notice"]:has-text("6 sample products")').waitFor();
    step('pages incl. FR legal notice; sample-products notice');

    await page.click('button:has-text("Publish")');
    await page.locator('text=Your store is live').waitFor({ timeout: 20_000 });
    const store = (p) => STORE_TPL.replace('{sub}', `plain-${stamp}`) + p;
    const shopper = await (await browser.newContext()).newPage();
    for (const [p, text] of [['/', 'Make yourself at home'], ['/terms', 'Right of withdrawal'], ['/legal-notice', 'Maison Lune SAS'], ['/products/stoneware-mug', 'Stoneware Mug']]) {
      const res = await shopper.goto(store(p));
      assert.equal(res.status(), 200, `${p} is live`);
      assert.ok((await shopper.content()).includes(text), `${p} shows "${text}"`);
    }
    assert.ok((await shopper.locator('footer a[href="/privacy"]').count()) > 0, 'legal links in the store footer');
    await shopper.context().close();
    step('published: generated pages, legal pages and sample products live on the store');

    await page.goto(`${B}/w/${slug}`);
    const item = (label) => page.locator(`li:has-text("${label}")`);
    assert.equal(await item('Generate your website').locator('.line-through').count(), 1);
    assert.equal(await item('Complete your legal pages').locator('.line-through').count(), 0, 'legal pages still have placeholders');
    step('setup checklist: website done, legal pages to complete');

    await page.goto(`${B}/w/${slug}/website`);
    page.once('dialog', (d) => d.accept());
    await page.click('button:has-text("Delete samples")');
    await page.locator('[data-testid="sample-notice"]').waitFor({ state: 'detached' });
    step('sample products deleted in one click');
    await page.context().close();
  }
  kill(dashboard);

  // ---------------------------------------------------------------------------
  // 2. With AI, and the server dies mid-generation
  // ---------------------------------------------------------------------------
  dashboard = await startDashboard(true);
  {
    const { page, slug } = await signUpToWizard(browser, 'ai');
    await answerWizard(page, `ai-${stamp}`, { expectLook: 'Mock Warm' });
    step('AI looks offered (3 directions from the model)');

    // Wait until a few steps are done, then kill the server hard.
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="progress"] li[data-status="done"]').length >= 3, null, { timeout: 60_000 });
    const before = await statuses(page);
    kill(dashboard);
    step(`dashboard killed mid-generation (${before.filter((s) => s === 'done').length}/${before.length} steps done)`);

    dashboard = await startDashboard(true);
    const t0 = Date.now();
    await page.reload();
    await page.locator('h1:has-text("Your website is ready")').waitFor({ timeout: 150_000 });
    step(`job resumed after restart and completed in ${((Date.now() - t0) / 1000).toFixed(0)}s (stale heartbeat → reclaimed)`);
    assert.equal(await page.locator('text=Some content comes from our templates').count(), 0);

    const requests = await (await fetch(`http://localhost:${MOCK_PORT}/requests`)).json();
    const pageCalls = requests.filter((r) => r.kind === 'page').length;
    const productCalls = requests.filter((r) => r.kind === 'products').length;
    assert.ok(pageCalls >= 3 && pageCalls <= 4, `page copy generated once per page (+1 interrupted): ${pageCalls}`);
    assert.equal(productCalls, 1, 'finished steps are not re-run');
    step(`finished steps not repeated (${pageCalls} page-copy calls for 3 pages, ${productCalls} product call)`);

    await page.click('button:has-text("Review and edit")');
    await page.waitForURL(/\/website\/editor\/[0-9a-f-]{36}/);
    const frame = page.frameLocator('iframe[title="Page preview"]');
    await frame.locator('text=Mock AI headline').first().waitFor({ timeout: 20_000 });
    await frame.locator('text=Mock product 1').first().waitFor();
    await page.screenshot({ path: `${OUT}/l-editor-ai.png` });
    step('AI copy and AI sample products in the editor');

    // -------------------------------------------------------------------------
    // 3. Rewrite with AI: review, apply, undo
    // -------------------------------------------------------------------------
    await page.locator('ul[aria-label="Sections"] button:has-text("Image with text")').first().click();
    await page.click('button:has-text("Rewrite with AI")');
    await page.fill('[data-testid="rewrite"] textarea', 'Mention that every candle is poured by hand');
    await page.click('[data-testid="rewrite"] button:has-text("Rewrite")');
    await page.locator('[data-testid="rewrite"] p:text-is("Review the changes")').waitFor({ timeout: 30_000 });
    assert.ok((await page.locator('[data-testid="rewrite"] ins').count()) > 0, 'shows the new text');
    await page.click('[data-testid="rewrite"] button:has-text("Apply")');
    await page.locator('text=Applied. Undo is available.').waitFor();
    const frame2 = page.frameLocator('iframe[title="Page preview"]');
    await frame2.locator('text=Rewritten: Mock AI headline').first().waitFor();
    await page.click('button[aria-label="Undo"]');
    await frame2.locator('text=Rewritten: Mock AI headline').waitFor({ state: 'detached' });
    step('rewrite with AI: changes reviewed, applied to the preview, undone');

    await page.goto(`${B}/w/${slug}/website`);
    await page.locator('[data-testid="sample-notice"]:has-text("6 sample products")').waitFor();
    assert.equal(await page.locator('li:has-text("/legal-notice")').count(), 1);
    step('one site, six products after the restart (no duplicates)');
    await page.context().close();
  }

  await browser.close();
  kill(dashboard);
  kill(mock);
  const relevant = errors.filter((e) => !/Failed to fetch|NetworkError|Load failed|ERR_CONNECTION|ECONNREFUSED|Connection closed/.test(e));
  if (relevant.length) {
    console.error('Browser errors:\n' + relevant.join('\n'));
    process.exit(1);
  }
  console.log('\nAll launch checks passed');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  children.forEach(kill);
  process.exit(1);
});
