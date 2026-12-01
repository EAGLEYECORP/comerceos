import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AnthropicProvider } from './anthropic';

/** Real SDK client with a stubbed fetch: checks the wire request and response handling. */
function clientReturning(body: unknown, status = 200) {
  const calls: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  const client = new Anthropic({
    apiKey: 'test-key',
    maxRetries: 0,
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch,
  });
  return { client, calls };
}

const message = (text: string, extra: Record<string, unknown> = {}) => ({
  id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5',
  content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, stop_details: null,
  usage: { input_tokens: 50, output_tokens: 20, cache_read_input_tokens: 10, cache_creation_input_tokens: 0 },
  ...extra,
});

const schema = z.object({ alt_text: z.string() });
const req = { model: 'claude-opus-5-5', system: 'sys', content: [{ type: 'image' as const, url: 'https://cdn.test/a.webp' }, { type: 'text' as const, text: 'describe' }], schema, effort: 'low' as const, maxTokens: 16000 };

describe('AnthropicProvider', () => {
  it('sends structured output, effort and server-side fallbacks', async () => {
    const { client, calls } = clientReturning(message('{"alt_text":"Blue linen shirt on a hanger"}'));
    const res = await new AnthropicProvider({ client }).generate(req);
    expect(res.output).toEqual({ alt_text: 'Blue linen shirt on a hanger' });
    expect(res.inputTokens).toBe(60);
    const call = calls[0]!;
    expect(call.url).toMatch(/\/v1\/messages/);
    expect(call.headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    expect(call.body.fallbacks).toBe('default');
    expect(call.body.model).toBe('claude-opus-5-5');
    expect(call.body.thinking).toBeUndefined(); // Opus 5.5: thinking is always on; never send "disabled"
    const oc = call.body.output_config as { effort: string; format: { type: string; schema: { properties: object } } };
    expect(oc.effort).toBe('low');
    expect(oc.format.type).toBe('json_schema');
    expect(oc.format.schema.properties).toHaveProperty('alt_text');
    const content = (call.body.messages as { content: { type: string; source?: { type: string } }[] }[])[0]!.content;
    expect(content[0]).toMatchObject({ type: 'image', source: { type: 'url' } });
  });

  it('turns a refusal into a user-safe error', async () => {
    const { client } = clientReturning(message('', { content: [], stop_reason: 'refusal', stop_details: { type: 'refusal', category: 'cyber', explanation: 'x' } }));
    await expect(new AnthropicProvider({ client }).generate(req)).rejects.toMatchObject({ code: 'refused' });
  });

  it('treats truncation as invalid output', async () => {
    const { client } = clientReturning(message('{"alt_te', { stop_reason: 'max_tokens' }));
    await expect(new AnthropicProvider({ client }).generate(req)).rejects.toMatchObject({ code: 'invalid_output' });
  });

  it('maps auth failures to not_configured and rate limits to unavailable', async () => {
    const auth = clientReturning({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 401);
    await expect(new AnthropicProvider({ client: auth.client }).generate(req)).rejects.toMatchObject({ code: 'not_configured' });
    const busy = clientReturning({ type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } }, 429);
    await expect(new AnthropicProvider({ client: busy.client }).generate(req)).rejects.toMatchObject({ code: 'unavailable' });
  });
});
