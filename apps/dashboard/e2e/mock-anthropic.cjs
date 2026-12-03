/**
 * A tiny stand-in for the Anthropic Messages API, for end-to-end tests of the
 * AI paths without a real key. Point the dashboard at it with
 *   ANTHROPIC_BASE_URL=http://localhost:4010 ANTHROPIC_API_KEY=test-key
 * It answers structured-output requests by walking the JSON schema sent in
 * output_config.format and filling it with plausible values (valid palettes,
 * enums, the requested shapes). MOCK_DELAY_MS slows every answer down so tests
 * can interrupt a generation midway. GET /requests returns what it was asked.
 *
 *   node e2e/mock-anthropic.cjs            # port 4010 (MOCK_PORT to change)
 */
const http = require('node:http');

const PORT = Number(process.env.MOCK_PORT ?? 4010);
const DELAY = Number(process.env.MOCK_DELAY_MS ?? 0);
const log = [];

const DIRECTIONS = [
  { name: 'Mock Warm', tagline: 'Made slowly, made well', tone: 'Warm and plain-spoken', audience: 'People who love their homes', colors: { background: '#fbf8f3', surface: '#f2ece2', text: '#2b2522', muted: '#6b6058', primary: '#7c4a2d', primaryText: '#ffffff', border: '#e6ddd0' }, headingFont: 'Fraunces', bodyFont: 'Inter', radius: 'md', buttons: 'solid', density: 'comfortable' },
  { name: 'Mock Minimal', tagline: 'Less, but better', tone: 'Calm and precise', audience: 'Design lovers', colors: { background: '#ffffff', surface: '#f5f5f5', text: '#111111', muted: '#555555', primary: '#111111', primaryText: '#ffffff', border: '#e5e5e5' }, headingFont: 'Manrope', bodyFont: 'Manrope', radius: 'none', buttons: 'outline', density: 'spacious' },
  { name: 'Mock Bold', tagline: 'Bright ideas for every day', tone: 'Energetic and friendly', audience: 'Gift shoppers', colors: { background: '#fffdf5', surface: '#fff1c2', text: '#1a1a1a', muted: '#555555', primary: '#b42d0c', primaryText: '#ffffff', border: '#f0e2b6' }, headingFont: 'Space Grotesk', bodyFont: 'Work Sans', radius: 'full', buttons: 'solid', density: 'comfortable' },
];

const TEXT = {
  heading: 'Mock AI headline',
  subheading: 'A sentence written by the mock model for this business.',
  body: 'Written by the mock model.\n\nA second short paragraph.',
  eyebrow: 'Mock eyebrow',
  text: 'Mock AI announcement',
  title: 'Mock title',
  question: 'Is this a mock question?',
  answer: 'Yes, this answer comes from the mock model.',
  description: 'A plausible meta description written by the mock model for this page, long enough to be useful in search results.',
  name: 'Mock plan',
  features: 'First benefit\nSecond benefit',
};

let root = {};
function fill(schema, key) {
  if (!schema || typeof schema !== 'object') return null;
  if (schema.$ref) {
    const ref = schema.$ref.replace(/^#\//, '').split('/').reduce((o, k) => o?.[k], root);
    return fill(ref, key);
  }
  if (!schema.type && schema.properties) schema = { ...schema, type: 'object' };
  if (schema.anyOf) return fill(schema.anyOf.find((s) => s.type !== 'null') ?? schema.anyOf[0], key);
  if (schema.enum) return schema.enum[0];
  switch (schema.type) {
    case 'object':
      return Object.fromEntries(Object.entries(schema.properties ?? {}).map(([k, v]) => [k, fill(v, k)]));
    case 'array': {
      const n = key === 'products' ? 6 : key === 'items' ? 3 : 3;
      return Array.from({ length: n }, (_, i) => {
        const item = fill(schema.items, key);
        if (key === 'products' && item && typeof item === 'object') item.title = `Mock product ${i + 1}`;
        if (key === 'tags') return `tag${i + 1}`;
        return item;
      });
    }
    case 'number':
    case 'integer':
      return key === 'price' ? 24 : 1;
    case 'boolean':
      return false;
    default:
      return TEXT[key] ?? (key && /label|cta|button|primary|secondary|link/i.test(key) ? 'Mock button' : 'Mock text');
  }
}

const rewrite = (v) => (typeof v === 'string' ? `Rewritten: ${v}`.slice(0, 60) : Array.isArray(v) ? v.map(rewrite) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'icon' ? x : rewrite(x)])) : v);

function answer(body) {
  const schema = body?.output_config?.format?.schema;
  if (!schema) return { text: 'Hello from the mock model.' };
  if (schema.properties?.directions) return { directions: DIRECTIONS };
  root = schema;
  const out = fill(schema);
  // Section rewrites: return visibly different words so the review shows changes.
  if (!schema.properties?.sections && !schema.properties?.products) return rewrite(out);
  return out;
}

http
  .createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/requests') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(log));
    }
    if (req.method === 'GET' && req.url === '/health') return res.end('ok');
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(raw || '{}'); } catch { /* ignore */ }
      const output = answer(body);
      const kind = output?.directions ? 'brand' : output?.products ? 'products' : output?.sections ? 'page' : 'other';
      log.push({ at: Date.now(), kind, model: body.model, ...(process.env.MOCK_LOG_SCHEMAS ? { schema: body?.output_config?.format?.schema } : {}) });
      setTimeout(() => {
        res.writeHead(200, { 'content-type': 'application/json', 'request-id': `req_mock_${log.length}` });
        res.end(JSON.stringify({
          id: `msg_mock_${log.length}`, type: 'message', role: 'assistant', model: body.model ?? 'mock',
          content: [{ type: 'text', text: JSON.stringify(output) }],
          stop_reason: 'end_turn', stop_sequence: null,
          usage: { input_tokens: 100, output_tokens: 200 },
        }));
      }, DELAY);
    });
  })
  .listen(PORT, () => console.log(`mock anthropic on :${PORT}${DELAY ? ` (delay ${DELAY}ms)` : ''}`));
