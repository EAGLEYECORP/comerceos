import { z } from 'zod';
import { sanitizeDescription, textLength } from '@commerceos/commerce';
import type { BrandContext, TaskDefinition } from '../types';
import { brandSystemPrompt, tooLong, wordProblems } from './shared';

export const productFactsSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(10_000).optional(),
  productType: z.string().max(100).optional(),
  vendor: z.string().max(100).optional(),
  tags: z.array(z.string().max(50)).max(30).optional(),
  options: z.array(z.object({ name: z.string(), values: z.array(z.string()) })).max(3).optional(),
  price: z.string().max(40).optional(),      // formatted, e.g. "€49.00"
  notes: z.string().max(1000).optional(),    // merchant instruction, e.g. "focus on free shipping"
});
export type ProductFacts = z.infer<typeof productFactsSchema>;

function productBlock(p: ProductFacts): string {
  const lines = [
    `Title: ${p.title}`,
    p.productType && `Type: ${p.productType}`,
    p.vendor && `Brand/vendor: ${p.vendor}`,
    p.price && `Price: ${p.price}`,
    p.tags?.length && `Tags: ${p.tags.join(', ')}`,
    p.options?.length && `Options: ${p.options.map((o) => `${o.name} (${o.values.join(', ')})`).join('; ')}`,
    p.description && `Merchant description:\n${p.description}`,
  ].filter(Boolean);
  return `<product>\n${lines.join('\n')}\n</product>`;
}

const notes = (p: ProductFacts) => (p.notes ? `\nMerchant's instruction for this rewrite: ${p.notes}` : '');

const prompt = (role: string, task: string) => (input: ProductFacts, brand: BrandContext) => ({
  system: brandSystemPrompt(brand, role),
  content: [{ type: 'text' as const, text: `${productBlock(input)}\n\n${task}${notes(input)}` }],
});

// Limits from docs/03-features-and-flows.md §3.3.
const LIMITS = { title: 70, metaTitle: 60, metaDescription: 155, bullet: 120, adHeadline: 40, adPrimary: 280, adDescription: 90 };

// ---------------------------------------------------------------------------
// Generate all (one call; cheaper than five)
// ---------------------------------------------------------------------------
const contentOutput = z.object({
  title: z.string(),
  description_html: z.string(),
  bullets: z.array(z.string()),
  meta_title: z.string(),
  meta_description: z.string(),
  ad_copy: z.object({ headline: z.string(), primary_text: z.string(), description: z.string() }),
  social_posts: z.array(z.object({ network: z.enum(['instagram', 'facebook', 'tiktok', 'x', 'linkedin', 'pinterest']), text: z.string() })),
});
export type ProductContent = z.infer<typeof contentOutput>;

export const productContent: TaskDefinition<ProductFacts, ProductContent> = {
  id: 'product.content',
  version: '2026-12-02.1',
  module: 'catalog',
  credits: 8,
  input: productFactsSchema,
  output: contentOutput,
  effort: 'medium',
  prompt: prompt(
    'a senior e-commerce copywriter and SEO specialist',
    [
      'Write the complete content for this product page:',
      `- title: a clear, searchable product title, under ${LIMITS.title} characters. Keep the product's real name.`,
      '- description_html: 2–4 short paragraphs of persuasive, scannable copy as HTML using only <p>, <strong>, <em>, <ul>, <li>. Lead with the main benefit.',
      `- bullets: exactly 5 benefit-led bullet points, each under ${LIMITS.bullet} characters, no trailing periods.`,
      `- meta_title: under ${LIMITS.metaTitle} characters, primary keyword first.`,
      `- meta_description: under ${LIMITS.metaDescription} characters, with a reason to click.`,
      `- ad_copy: a paid-social ad. headline under ${LIMITS.adHeadline} characters, primary_text under ${LIMITS.adPrimary}, description under ${LIMITS.adDescription}.`,
      '- social_posts: exactly 3 posts, one each for instagram, facebook and tiktok, each written for that network, with a few relevant hashtags.',
    ].join('\n'),
  ),
  check(o, _i, brand) {
    return [
      ...tooLong('title', o.title, LIMITS.title),
      ...tooLong('meta_title', o.meta_title, LIMITS.metaTitle),
      ...tooLong('meta_description', o.meta_description, LIMITS.metaDescription),
      ...tooLong('ad_copy.headline', o.ad_copy.headline, LIMITS.adHeadline),
      ...tooLong('ad_copy.primary_text', o.ad_copy.primary_text, LIMITS.adPrimary),
      ...tooLong('ad_copy.description', o.ad_copy.description, LIMITS.adDescription),
      ...(o.bullets.length !== 5 ? [`Write exactly 5 bullets (you wrote ${o.bullets.length}).`] : []),
      ...o.bullets.flatMap((b, i) => tooLong(`bullet ${i + 1}`, b, LIMITS.bullet)),
      ...(o.social_posts.length !== 3 ? [`Write exactly 3 social posts (you wrote ${o.social_posts.length}).`] : []),
      ...(textLength(o.description_html) < 80 ? ['The description is too short; write 2–4 paragraphs.'] : []),
      ...wordProblems([o.title, o.description_html, ...o.bullets, o.meta_title, o.meta_description, o.ad_copy.headline, o.ad_copy.primary_text], brand),
    ];
  },
  finalize: (o) => ({
    ...o,
    title: o.title.trim(),
    description_html: sanitizeDescription(o.description_html),
    bullets: o.bullets.map((b) => b.trim().replace(/\.$/, '')),
    meta_title: o.meta_title.trim(),
    meta_description: o.meta_description.trim(),
  }),
};

// ---------------------------------------------------------------------------
// Single-field tasks (the ✨ buttons)
// ---------------------------------------------------------------------------
export const productTitle: TaskDefinition<ProductFacts, { options: string[] }> = {
  id: 'product.title',
  version: '2026-12-02.1',
  module: 'catalog',
  credits: 1,
  input: productFactsSchema,
  output: z.object({ options: z.array(z.string()) }),
  effort: 'low',
  prompt: prompt('a senior e-commerce copywriter', `Suggest 3 alternative product titles, each under ${LIMITS.title} characters, each with a different angle. Keep the product's real name and key attribute.`),
  check: (o, _i, brand) => [
    ...(o.options.length !== 3 ? ['Return exactly 3 options.'] : []),
    ...o.options.flatMap((t, i) => tooLong(`option ${i + 1}`, t, LIMITS.title)),
    ...wordProblems(o.options, brand),
  ],
  finalize: (o) => ({ options: o.options.map((t) => t.trim()) }),
};

export const productDescription: TaskDefinition<ProductFacts, { description_html: string }> = {
  id: 'product.description',
  version: '2026-12-02.1',
  module: 'catalog',
  credits: 2,
  input: productFactsSchema,
  output: z.object({ description_html: z.string() }),
  effort: 'medium',
  prompt: prompt('a senior e-commerce copywriter', 'Write an SEO-friendly product description: 2–4 short paragraphs as HTML using only <p>, <strong>, <em>, <ul>, <li>. Lead with the main benefit; make it scannable.'),
  check: (o, _i, brand) => [
    ...(textLength(o.description_html) < 80 ? ['The description is too short; write 2–4 paragraphs.'] : []),
    ...wordProblems([o.description_html], brand),
  ],
  finalize: (o) => ({ description_html: sanitizeDescription(o.description_html) }),
};

export const productBullets: TaskDefinition<ProductFacts, { bullets: string[] }> = {
  id: 'product.bullets',
  version: '2026-12-02.1',
  module: 'catalog',
  credits: 1,
  input: productFactsSchema,
  output: z.object({ bullets: z.array(z.string()) }),
  effort: 'low',
  prompt: prompt('a senior e-commerce copywriter', `Write exactly 5 benefit-led bullet points, each under ${LIMITS.bullet} characters, no trailing periods.`),
  check: (o, _i, brand) => [
    ...(o.bullets.length !== 5 ? [`Write exactly 5 bullets (you wrote ${o.bullets.length}).`] : []),
    ...o.bullets.flatMap((b, i) => tooLong(`bullet ${i + 1}`, b, LIMITS.bullet)),
    ...wordProblems(o.bullets, brand),
  ],
  finalize: (o) => ({ bullets: o.bullets.map((b) => b.trim().replace(/\.$/, '')) }),
};

export const productSeo: TaskDefinition<ProductFacts, { meta_title: string; meta_description: string }> = {
  id: 'product.seo',
  version: '2026-12-02.1',
  module: 'catalog',
  credits: 1,
  input: productFactsSchema,
  output: z.object({ meta_title: z.string(), meta_description: z.string() }),
  effort: 'low',
  prompt: prompt('an e-commerce SEO specialist', `Write a meta_title under ${LIMITS.metaTitle} characters (primary keyword first) and a meta_description under ${LIMITS.metaDescription} characters that gives a reason to click.`),
  check: (o, _i, brand) => [
    ...tooLong('meta_title', o.meta_title, LIMITS.metaTitle),
    ...tooLong('meta_description', o.meta_description, LIMITS.metaDescription),
    ...wordProblems([o.meta_title, o.meta_description], brand),
  ],
  finalize: (o) => ({ meta_title: o.meta_title.trim(), meta_description: o.meta_description.trim() }),
};

// ---------------------------------------------------------------------------
// Image alt text (vision)
// ---------------------------------------------------------------------------
const altInput = z.object({
  image: z.union([
    z.object({ url: z.string().url() }),
    z.object({ base64: z.string().max(14_000_000), mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif']) }),
  ]),
  productTitle: z.string().max(200),
});

export const imageAltText: TaskDefinition<z.infer<typeof altInput>, { alt_text: string }> = {
  id: 'image.alt_text',
  version: '2026-12-02.1',
  module: 'catalog',
  credits: 1,
  input: altInput,
  output: z.object({ alt_text: z.string() }),
  effort: 'low',
  prompt: (input, brand) => ({
    system: brandSystemPrompt(brand, 'an accessibility specialist writing image alt text for an online store'),
    content: [
      'url' in input.image ? { type: 'image', url: input.image.url } : { type: 'image', base64: input.image.base64, mediaType: input.image.mediaType },
      {
        type: 'text',
        text: `<product>\nTitle: ${input.productTitle}\n</product>\n\nWrite alt text for this product photo: under 125 characters, describing what is visible (product, colour, angle, setting). Don't start with "Image of" or "Photo of".`,
      },
    ],
  }),
  check: (o) => [
    ...tooLong('alt_text', o.alt_text, 125),
    ...(/^(image|photo|picture) of\b/i.test(o.alt_text.trim()) ? ['Don’t start with "Image of" or "Photo of".'] : []),
  ],
  finalize: (o) => ({ alt_text: o.alt_text.trim().replace(/\.$/, '') }),
};
