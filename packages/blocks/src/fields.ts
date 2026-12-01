import { z } from 'zod';

/**
 * A section's fields are declared once; the same declaration produces the zod
 * schema (validation + defaults), the editor's settings form and the renderer's
 * typed props. Keep field types small and serialisable.
 */
export type LinkValue = { label: string; href: string };
export type ImageValue = { path: string; alt: string };

type Base = { key: string; label: string; hint?: string };
export type FieldDef =
  | (Base & { type: 'text'; default?: string; max?: number; inline?: boolean; placeholder?: string })
  | (Base & { type: 'textarea'; default?: string; max?: number; inline?: boolean; rows?: number })
  | (Base & { type: 'select'; options: readonly { value: string; label: string }[]; default: string })
  | (Base & { type: 'number'; default: number; min: number; max: number })
  | (Base & { type: 'boolean'; default: boolean })
  | (Base & { type: 'image'; default?: ImageValue })
  | (Base & { type: 'link'; default?: LinkValue })
  | (Base & { type: 'product'; default?: string })
  | (Base & { type: 'collection'; default?: string; allowAll?: boolean })
  | (Base & { type: 'list'; fields: readonly FieldDef[]; default: Record<string, unknown>[]; min?: number; max: number; itemLabel: string });

const SAFE_HREF = /^(\/[^\s]*|https?:\/\/[^\s]+|mailto:[^\s]+|tel:[+\d\s()-]+|#[\w-]*)?$/i;

/** Links: only relative paths, http(s), mailto:, tel: and anchors (no javascript: URLs). */
export const linkSchema = z.object({
  label: z.string().max(80).catch(''),
  href: z.string().max(500).refine((h) => SAFE_HREF.test(h.trim())).catch(''),
});
export const imageSchema = z.object({
  path: z.string().max(500).regex(/^[0-9a-f-]{36}\/[\w./-]+$/i).or(z.literal('')).catch(''),
  alt: z.string().max(300).catch(''),
});

export function fieldSchema(f: FieldDef): z.ZodType {
  switch (f.type) {
    case 'text':
    case 'textarea':
      return z.string().max(f.max ?? (f.type === 'text' ? 300 : 5000)).catch(f.default ?? '').default(f.default ?? '');
    case 'select': {
      const values = f.options.map((o) => o.value) as [string, ...string[]];
      return z.enum(values).catch(f.default).default(f.default);
    }
    case 'number':
      return z.number().int().min(f.min).max(f.max).catch(f.default).default(f.default);
    case 'boolean':
      return z.boolean().catch(f.default).default(f.default);
    case 'image':
      return imageSchema.catch(f.default ?? { path: '', alt: '' }).default(f.default ?? { path: '', alt: '' });
    case 'link':
      return linkSchema.catch(f.default ?? { label: '', href: '' }).default(f.default ?? { label: '', href: '' });
    case 'product':
    case 'collection':
      return z.string().max(100).regex(/^[a-z0-9-]*$/).catch(f.default ?? '').default(f.default ?? '');
    case 'list': {
      // Defaults go through the item schema too, so every item has every field.
      const item = objectSchema(f.fields);
      const defaults = f.default.map((d) => item.parse(d));
      return z.array(item).max(f.max).catch(defaults as never).default(defaults as never);
    }
  }
}

export function objectSchema(fields: readonly FieldDef[]) {
  return z.object(Object.fromEntries(fields.map((f) => [f.key, fieldSchema(f)])));
}

export function defaultsFor(fields: readonly FieldDef[]): Record<string, unknown> {
  return objectSchema(fields).parse({}) as Record<string, unknown>;
}
