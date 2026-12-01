import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { aiInvalidOutput, aiNotConfigured, aiRefused, aiUnavailable, AiError } from '../errors';
import type { ContentPart, Provider, ProviderRequest, ProviderResult } from '../types';

type BetaContent = Anthropic.Beta.BetaContentBlockParam;

function toBlocks(parts: ContentPart[]): BetaContent[] {
  return parts.map((p): BetaContent => {
    if (p.type === 'text') return { type: 'text', text: p.text };
    if ('url' in p) return { type: 'image', source: { type: 'url', url: p.url } };
    return { type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.base64 } };
  });
}

/**
 * Claude via the official SDK: structured outputs (validated against the task's
 * zod schema) and server-side refusal fallbacks (`fallbacks: "default"`), so a
 * policy decline is retried on a fallback model inside the same call.
 */
export class AnthropicProvider implements Provider {
  readonly id = 'anthropic';
  private client?: Anthropic;

  constructor(private readonly options: { apiKey?: string; timeoutMs?: number; client?: Anthropic } = {}) {
    this.client = options.client;
  }

  private getClient(): Anthropic {
    if (!this.client) {
      try {
        this.client = new Anthropic({ apiKey: this.options.apiKey, timeout: this.options.timeoutMs ?? 60_000, maxRetries: 2 });
      } catch (e) {
        throw aiNotConfigured(e instanceof Error ? e.message : String(e));
      }
    }
    return this.client;
  }

  async generate(req: ProviderRequest): Promise<ProviderResult> {
    const client = this.getClient();
    let response;
    try {
      response = await client.beta.messages.parse({
        model: req.model,
        max_tokens: req.maxTokens,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: req.system,
        messages: [{ role: 'user', content: toBlocks(req.content) }],
        output_config: { effort: req.effort, format: betaZodOutputFormat(req.schema) },
      });
    } catch (e) {
      throw mapError(e);
    }

    if (response.stop_reason === 'refusal') {
      throw aiRefused(`refused: ${response.stop_details?.category ?? 'unknown'} ${response.stop_details?.explanation ?? ''}`.trim());
    }
    if (response.stop_reason === 'max_tokens') throw aiInvalidOutput('output truncated at max_tokens');
    if (response.parsed_output == null) throw aiInvalidOutput('response did not match the output schema');

    return {
      output: response.parsed_output,
      model: response.model,
      inputTokens: response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0) + (response.usage.cache_creation_input_tokens ?? 0),
      outputTokens: response.usage.output_tokens,
    };
  }
}

function mapError(e: unknown): AiError {
  if (e instanceof AiError) return e;
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return aiNotConfigured(e.message);
  if (e instanceof Anthropic.RateLimitError) return aiUnavailable(`rate limited: ${e.message}`);
  if (e instanceof Anthropic.BadRequestError) return new AiError(`bad request: ${e.message}`, 'The AI request was rejected. Please try again.', 'failed');
  if (e instanceof Anthropic.APIConnectionError) return aiUnavailable(`connection: ${e.message}`);
  if (e instanceof Anthropic.APIError) return aiUnavailable(`api ${e.status}: ${e.message}`);
  // Non-HTTP SDK errors from parse(): the response arrived but wasn't valid JSON for
  // the schema (e.g. cut off at max_tokens). Same outcome as a schema mismatch.
  if (e instanceof Anthropic.AnthropicError) return aiInvalidOutput(e.message);
  // Missing credentials surface as a plain Error from the SDK's auth resolution.
  if (e instanceof Error && /api[_ ]?key|auth(entication)? token|credentials/i.test(e.message)) return aiNotConfigured(e.message);
  return new AiError(e instanceof Error ? e.message : String(e), 'Something went wrong while generating. Please try again.', 'failed');
}
