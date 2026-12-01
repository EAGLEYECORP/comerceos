import { z } from 'zod';
import { BLOCKS_BY_TYPE } from './registry';
import type { PageContent, Section, SectionStyle } from './types';

export const MAX_SECTIONS = 60;

const styleSchema = z.object({
  background: z.enum(['default', 'surface', 'primary']).catch('default'),
  padding: z.enum(['sm', 'md', 'lg']).catch('md'),
});

const rawContent = z.object({
  version: z.literal(1).catch(1),
  sections: z.array(z.object({ id: z.string().regex(/^[\w-]{1,40}$/), type: z.string(), props: z.record(z.string(), z.unknown()).catch({}), style: z.unknown().optional() })).max(MAX_SECTIONS).catch([]),
});

/**
 * Normalises page content: drops unknown block types and duplicate ids, fills
 * defaults, coerces invalid fields back to safe values. Used before saving
 * (server) and before rendering (storefront + preview), so blocks never see bad props.
 */
export function normalizeContent(raw: unknown): PageContent {
  const parsed = rawContent.safeParse(raw ?? {});
  const sections: Section[] = [];
  const seen = new Set<string>();
  for (const s of parsed.success ? parsed.data.sections : []) {
    const def = BLOCKS_BY_TYPE[s.type];
    if (!def || seen.has(s.id)) continue;
    seen.add(s.id);
    const props = def.schema.safeParse(s.props);
    sections.push({
      id: s.id,
      type: s.type,
      props: (props.success ? props.data : def.defaults) as Record<string, unknown>,
      style: styleSchema.parse({ ...def.style, ...(typeof s.style === 'object' && s.style ? s.style : {}) }) as SectionStyle,
    });
  }
  return { version: 1, sections };
}

export function newSection(type: string, id = randomId()): Section {
  const def = BLOCKS_BY_TYPE[type];
  if (!def) throw new Error(`Unknown block type: ${type}`);
  return { id, type, props: structuredClone(def.defaults) as Record<string, unknown>, style: styleSchema.parse(def.style ?? {}) as SectionStyle };
}

export function randomId(): string {
  return `s_${Math.random().toString(36).slice(2, 10)}`;
}

/** A meta-description fallback: the first descriptive text on the page (≤155 chars). */
export function contentDescription(content: PageContent): string | undefined {
  for (const s of content.sections) {
    const p = s.props as Record<string, unknown>;
    for (const key of ['subheading', 'body', 'text']) {
      const v = p[key];
      if (typeof v === 'string' && v.trim().length >= 30) {
        const text = v.replace(/\s+/g, ' ').trim();
        return text.length > 155 ? `${text.slice(0, 152).replace(/\s+\S*$/, '')}…` : text;
      }
    }
  }
  return undefined;
}
