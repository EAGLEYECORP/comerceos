import type { z } from 'zod';

export type Effort = 'low' | 'medium' | 'high';

/** Brand voice and locale applied to every generation (brand_kits.voice + workspace). */
export type BrandContext = {
  businessName: string;
  niche?: string | null;
  language: string;              // BCP-47, e.g. "en", "fr"
  tone?: string | null;          // e.g. "warm, confident, no hype"
  audience?: string | null;
  bannedWords?: string[];
};

export type TextPart = { type: 'text'; text: string };
export type ImagePart = { type: 'image'; url: string } | { type: 'image'; base64: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' };
export type ContentPart = TextPart | ImagePart;

export type Prompt = { system: string; content: ContentPart[] };

export type AiModule = 'catalog' | 'site' | 'marketing' | 'social' | 'ads' | 'seo' | 'invoices' | 'customers';

export interface TaskDefinition<I = unknown, O = unknown> {
  id: string;
  /** Bump when the prompt or schema changes: it partitions the cache and the quality metrics. */
  version: string;
  module: AiModule;
  credits: number;
  input: z.ZodType<I>;
  /** Sent to the model as the structured-output schema. Keep it to plain types; put limits in check(). */
  output: z.ZodType<O>;
  effort: Effort;
  prompt(input: I, brand: BrandContext): Prompt;
  /** Problems with otherwise schema-valid output (length limits, banned words). Non-empty → one repair attempt. */
  check?(output: O, input: I, brand: BrandContext): string[];
  /** Normalise before returning (sanitise HTML, trim). */
  finalize?(output: O): O;
}

export type ProviderRequest = {
  model: string;
  system: string;
  content: ContentPart[];
  schema: z.ZodType;
  effort: Effort;
  maxTokens: number;
};

export type ProviderResult = {
  output: unknown;
  model: string;          // model that actually served the request (may be a fallback)
  inputTokens: number;
  outputTokens: number;
};

export interface Provider {
  readonly id: string;
  generate(req: ProviderRequest): Promise<ProviderResult>;
}

/** Persistence for metering and caching; the dashboard implements it with Supabase RPCs. */
export interface MeteringStore {
  cacheLookup(args: { workspaceId: string; task: string; inputHash: string; version: string }): Promise<{ generationId: string; output: unknown } | null>;
  reserve(args: { workspaceId: string; task: string; module: AiModule; credits: number; input: unknown; inputHash: string; entityType?: string; entityId?: string }): Promise<string>;
  settle(args: {
    generationId: string;
    success: boolean;
    credits: number;
    provider: string;
    model: string;
    version: string;
    output?: unknown;
    error?: string;
    inputTokens?: number;
    outputTokens?: number;
    costUsdMicros?: number;
    latencyMs?: number;
  }): Promise<void>;
}
