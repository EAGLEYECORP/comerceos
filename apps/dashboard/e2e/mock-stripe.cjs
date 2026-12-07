/**
 * A stand-in for the parts of Stripe CommerceOS uses, for end-to-end tests without real keys.
 * Point both apps at it with STRIPE_API_BASE=http://localhost:4020 STRIPE_SECRET_KEY=sk_test_mock,
 * and give it the dashboard's webhook URL + secret (MOCK_STRIPE_WEBHOOK_URL, STRIPE_WEBHOOK_SECRET).
 *
 *   POST /v1/accounts, /v1/account_links, GET /v1/accounts/:id     Connect onboarding
 *   GET  /onboard/:account?return=…    "completes" onboarding, sends account.updated, redirects back
 *   POST /v1/checkout/sessions         returns a hosted page URL on this server
 *   GET  /pay/:session                 a fake payment page with Pay / Cancel
 *   POST /pay/:session                 sends a signed checkout.session.completed webhook, then redirects to success_url
 *   POST /expire/:session              sends checkout.session.expired
 *   GET  /requests                     what the apps sent (for assertions)
 *
 *   node e2e/mock-stripe.cjs             # port 4020 (MOCK_STRIPE_PORT to change)
 */
const http = require('node:http');
const { createHmac } = require('node:crypto');

const PORT = Number(process.env.MOCK_STRIPE_PORT ?? 4020);
const BASE = `http://localhost:${PORT}`;
const WEBHOOK_URL = process.env.MOCK_STRIPE_WEBHOOK_URL ?? 'http://localhost:3000/api/webhooks/stripe';
const SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? 'whsec_mock';
const accounts = new Map();
const sessions = new Map();
const log = [];
let n = 0;
const run = Date.now().toString(36); // ids stay unique across mock restarts, like Stripe's

/** Parses Stripe's bracketed form encoding into nested objects. */
function parseForm(body) {
  const out = {};
  for (const [rawKey, value] of new URLSearchParams(body)) {
    const keys = rawKey.replace(/\]/g, '').split('[');
    let cur = out;
    keys.forEach((k, i) => {
      if (i === keys.length - 1) cur[k] = value;
      else cur = cur[k] ??= /^\d+$/.test(keys[i + 1]) ? [] : {};
    });
  }
  return out;
}

async function sendEvent(type, object, account) {
  const payload = JSON.stringify({ id: `evt_mock_${run}_${++n}`, type, account, data: { object } });
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', SECRET).update(`${t}.${payload}`).digest('hex');
  const res = await fetch(WEBHOOK_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': `t=${t},v1=${sig}` }, body: payload });
  log.push({ webhook: type, status: res.status });
  return res.status;
}

const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
const page = (res, html) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(`<!doctype html><meta name=viewport content="width=device-width"><title>Mock Stripe Checkout</title><body style="font-family:system-ui;max-width:28rem;margin:4rem auto">${html}</body>`); };

http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', async () => {
    const url = new URL(req.url, BASE);
    const body = parseForm(raw);
    if (url.pathname.startsWith('/v1/')) {
      log.push({ method: req.method, path: url.pathname, account: req.headers['stripe-account'] ?? null, idempotency: req.headers['idempotency-key'] ?? null, auth: (req.headers.authorization ?? '').startsWith('Bearer sk_'), body });
      if (!(req.headers.authorization ?? '').startsWith('Bearer sk_')) return json(res, 401, { error: { message: 'Invalid API key' } });
    }
    try {
      if (req.method === 'GET' && url.pathname === '/requests') return json(res, 200, log);
      if (req.method === 'GET' && url.pathname === '/health') return res.end('ok');

      if (req.method === 'POST' && url.pathname === '/v1/accounts') {
        const id = `acct_mock_${run}_${++n}`;
        accounts.set(id, { id, charges_enabled: false, details_submitted: false, country: body.country ?? null });
        return json(res, 200, accounts.get(id));
      }
      const acct = url.pathname.match(/^\/v1\/accounts\/([\w]+)$/);
      if (req.method === 'GET' && acct) return accounts.has(acct[1]) ? json(res, 200, accounts.get(acct[1])) : json(res, 404, { error: { message: 'No such account' } });
      if (req.method === 'POST' && url.pathname === '/v1/account_links') {
        return json(res, 200, { url: `${BASE}/onboard/${body.account}?return=${encodeURIComponent(body.return_url)}` });
      }
      const onboard = url.pathname.match(/^\/onboard\/([\w]+)$/);
      if (req.method === 'GET' && onboard) {
        const a = accounts.get(onboard[1]);
        Object.assign(a, { charges_enabled: true, details_submitted: true });
        await sendEvent('account.updated', a, a.id);
        res.writeHead(303, { location: url.searchParams.get('return') });
        return res.end();
      }

      if (req.method === 'POST' && url.pathname === '/v1/checkout/sessions') {
        const account = req.headers['stripe-account'];
        if (!accounts.get(account)?.charges_enabled) return json(res, 400, { error: { message: 'This account cannot accept payments yet' } });
        const id = `cs_mock_${run}_${++n}`;
        const li = body.line_items?.[0];
        const s = {
          id, object: 'checkout.session', url: `${BASE}/pay/${id}`, status: 'open', payment_status: 'unpaid',
          amount_total: Number(li.price_data.unit_amount) * Number(li.quantity), currency: li.price_data.currency,
          success_url: body.success_url, cancel_url: body.cancel_url, metadata: body.metadata ?? {}, customer_email: body.customer_email,
          name: li.price_data.product_data.name, account,
        };
        sessions.set(id, s);
        return json(res, 200, s);
      }
      const pay = url.pathname.match(/^\/pay\/([\w]+)$/);
      if (pay && sessions.has(pay[1])) {
        const s = sessions.get(pay[1]);
        if (req.method === 'GET') {
          const amount = (s.amount_total / 100).toFixed(2);
          return page(res, `<h1>${s.name}</h1><p>Pay <strong data-testid="amount">${amount} ${s.currency.toUpperCase()}</strong></p>
            <form method=post><button style="font-size:1.1rem;padding:.6rem 1.2rem">Pay now</button></form><p><a href="${s.cancel_url}">Cancel and go back</a></p>`);
        }
        Object.assign(s, { status: 'complete', payment_status: 'paid', payment_intent: `pi_mock_${run}_${++n}` });
        const { name: _n, success_url, cancel_url: _c, url: _u, account, ...object } = s;
        await sendEvent('checkout.session.completed', object, account);
        res.writeHead(303, { location: success_url });
        return res.end();
      }
      const expire = url.pathname.match(/^\/expire\/([\w]+)$/);
      if (req.method === 'POST' && expire && sessions.has(expire[1])) {
        const s = sessions.get(expire[1]);
        Object.assign(s, { status: 'expired' });
        return json(res, 200, { status: await sendEvent('checkout.session.expired', { id: s.id, object: 'checkout.session', metadata: s.metadata, status: 'expired', payment_status: 'unpaid' }, s.account) });
      }
      json(res, 404, { error: { message: `mock-stripe: no route for ${req.method} ${url.pathname}` } });
    } catch (e) {
      json(res, 500, { error: { message: String(e) } });
    }
  });
}).listen(PORT, () => console.log(`mock stripe on :${PORT} → webhooks to ${WEBHOOK_URL}`));
