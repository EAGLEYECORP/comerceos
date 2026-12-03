import { BLOCKS_BY_TYPE, type FieldDef, type Section } from '@commerceos/blocks';
import { z } from 'zod';

/**
 * The model writes copy, never layout. For each section we derive a schema from
 * the block's field declarations containing only its words (headings, text,
 * button labels, list items). Layout choices, images, links and data bindings
 * stay as the template set them. Fields that would state facts we can't know
 * (testimonials, figures, prices) are left out and stay as editable examples.
 */
const EXCLUDED: Record<string, string[]> = {
  testimonials: ['items'],
  stats: ['items'],
  'logo-cloud': ['items'],
  'contact-form': ['details'],
  pricing: ['items.price', 'items.period'],
  video: ['url'],
};

/** Length guidance per field key: shown to the model and enforced by check(). */
const GUIDE: Record<string, { hint: string; max: number }> = {
  eyebrow: { hint: '1–4 words', max: 40 },
  heading: { hint: 'short headline, 2–8 words', max: 70 },
  subheading: { hint: 'one sentence', max: 170 },
  body: { hint: '2–4 sentences; separate paragraphs with a blank line', max: 700 },
  text: { hint: 'one short line', max: 70 },
  buttonLabel: { hint: '1–3 words', max: 24 },
  success: { hint: 'short thank-you sentence', max: 90 },
  title: { hint: '2–5 words', max: 40 },
  question: { hint: 'a question a customer would ask', max: 110 },
  answer: { hint: '1–3 sentences, no specific numbers, prices or guarantees', max: 400 },
  name: { hint: '1–3 words', max: 30 },
  features: { hint: 'up to 4 short lines, one per line', max: 200 },
};
const LINK_GUIDE = { hint: 'button text, 1–4 words', max: 28 };
const LIST_RANGE: Record<string, [number, number]> = { features: [3, 4], faq: [3, 6], pricing: [2, 3] };

const describe = (f: FieldDef, g: { hint: string } | undefined) => `${f.label}${g ? ` (${g.hint})` : ''}`;

function copyFields(fields: readonly FieldDef[], excluded: string[], prefix = ''): Record<string, z.ZodType> {
  const shape: Record<string, z.ZodType> = {};
  for (const f of fields) {
    const path = prefix + f.key;
    if (excluded.includes(path)) continue;
    switch (f.type) {
      case 'text':
      case 'textarea':
        shape[f.key] = z.string().describe(describe(f, GUIDE[f.key]));
        break;
      case 'link':
        shape[f.key] = z.string().describe(describe(f, LINK_GUIDE));
        break;
      case 'select':
        // Only inside lists (e.g. a feature's icon); top-level selects are layout.
        if (prefix) shape[f.key] = z.enum(f.options.map((o) => o.value) as [string, ...string[]]).describe(f.label);
        break;
      case 'list': {
        const item = copyFields(f.fields, excluded, `${path}.`);
        if (Object.keys(item).length) shape[f.key] = z.array(z.object(item)).describe(`${f.label}`);
        break;
      }
      default:
        break; // images, numbers, booleans, product/collection bindings: not copy
    }
  }
  return shape;
}

/** Copy schema for one section, or null when the section has no words to write (e.g. a product grid without a heading). */
export function sectionCopySchema(section: Section): z.ZodObject<Record<string, z.ZodType>> | null {
  const def = BLOCKS_BY_TYPE[section.type];
  if (!def) return null;
  const shape = copyFields(def.fields, EXCLUDED[section.type] ?? []);
  return Object.keys(shape).length ? z.object(shape) : null;
}

/** Schema for a whole page: one key per section id (ids are stable, so merging is exact). */
export function pageCopySchema(sections: Section[]) {
  const shape: Record<string, z.ZodType> = {};
  for (const s of sections) {
    const schema = sectionCopySchema(s);
    if (schema) shape[s.id] = schema;
  }
  return z.object({
    sections: z.object(shape),
    seo: z.object({ title: z.string().describe('Page title for search results, under 60 characters'), description: z.string().describe('Meta description, 120–155 characters') }),
  });
}

/** The template's current words, as the model sees them (a draft to improve). */
export function sectionCopy(section: Section): Record<string, unknown> | null {
  const schema = sectionCopySchema(section);
  if (!schema) return null;
  const def = BLOCKS_BY_TYPE[section.type]!;
  return pick(def.fields, section.props, EXCLUDED[section.type] ?? []);
}

function pick(fields: readonly FieldDef[], props: Record<string, unknown>, excluded: string[], prefix = ''): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const path = prefix + f.key;
    if (excluded.includes(path)) continue;
    const v = props[f.key];
    if (f.type === 'text' || f.type === 'textarea') out[f.key] = typeof v === 'string' ? v : '';
    else if (f.type === 'link') out[f.key] = (v as { label?: string } | undefined)?.label ?? '';
    else if (f.type === 'select' && prefix) out[f.key] = v;
    else if (f.type === 'list' && Array.isArray(v)) out[f.key] = v.map((item) => pick(f.fields, item as Record<string, unknown>, excluded, `${path}.`));
  }
  return out;
}

const clamp = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);

/**
 * Merges generated copy into a section's props. Unknown keys are ignored, text
 * is clamped to the field's limits, links keep their href, list items inherit
 * the template's non-copy fields (icons fall back, images, links, flags).
 */
export function mergeCopy(section: Section, copy: Record<string, unknown> | undefined): Section {
  const def = BLOCKS_BY_TYPE[section.type];
  if (!def || !copy) return section;
  return { ...section, props: mergeFields(def.fields, section.props, copy, EXCLUDED[section.type] ?? []) };
}

function mergeFields(fields: readonly FieldDef[], props: Record<string, unknown>, copy: Record<string, unknown>, excluded: string[], prefix = ''): Record<string, unknown> {
  const out: Record<string, unknown> = { ...props };
  for (const f of fields) {
    const path = prefix + f.key;
    if (excluded.includes(path) || !(f.key in copy)) continue;
    const v = copy[f.key];
    if (f.type === 'text' || f.type === 'textarea') {
      const s = clamp(v, f.max ?? (f.type === 'text' ? 300 : 5000));
      if (s) out[f.key] = s;
    } else if (f.type === 'link') {
      const label = clamp(v, 80);
      const current = (props[f.key] as { label: string; href: string } | undefined) ?? { label: '', href: '' };
      if (label && current.href) out[f.key] = { ...current, label };
    } else if (f.type === 'select' && prefix) {
      if (typeof v === 'string' && f.options.some((o) => o.value === v)) out[f.key] = v;
    } else if (f.type === 'list' && Array.isArray(v) && v.length > 0) {
      const templateItems = Array.isArray(props[f.key]) ? (props[f.key] as Record<string, unknown>[]) : [];
      out[f.key] = v.slice(0, f.max).map((item, i) => {
        const base = templateItems[i] ?? templateItems[templateItems.length - 1] ?? {};
        return mergeFields(f.fields, base, (item ?? {}) as Record<string, unknown>, excluded, `${path}.`);
      });
    }
  }
  return out;
}

/** Length and count problems in generated page copy; non-empty triggers the gateway's repair attempt. */
export function copyProblems(sections: Section[], copy: Record<string, Record<string, unknown>>): string[] {
  const problems: string[] = [];
  for (const s of sections) {
    const c = copy[s.id];
    if (!c) continue;
    walk(c, `${s.type} (${s.id})`, problems);
    const range = LIST_RANGE[s.type];
    const items = c.items;
    if (range && Array.isArray(items) && (items.length < range[0] || items.length > range[1])) {
      problems.push(`${s.type} (${s.id}) has ${items.length} items; write between ${range[0]} and ${range[1]}.`);
    }
  }
  return problems;
}

function walk(obj: Record<string, unknown>, where: string, problems: string[]) {
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string') {
      const g = GUIDE[k] ?? LINK_GUIDE;
      if (v.length > g.max * 1.25) problems.push(`${where}: "${k}" is ${v.length} characters; keep it under ${g.max}.`);
      if (!v.trim() && k !== 'eyebrow') problems.push(`${where}: "${k}" is empty.`);
    } else if (Array.isArray(v)) {
      v.forEach((item, i) => item && typeof item === 'object' && walk(item as Record<string, unknown>, `${where} item ${i + 1}`, problems));
    }
  }
}

export const allCopyText = (copy: unknown): string[] => {
  const out: string[] = [];
  const visit = (v: unknown) => {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === 'object') Object.values(v).forEach(visit);
  };
  visit(copy);
  return out;
};
