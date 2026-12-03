import type { TaskDefinition } from '@commerceos/ai';
import { normalizeContent, THEME_PRESETS, type PageContent, type Section, type Theme } from '@commerceos/blocks';
import type { Brief, Direction } from './brief';
import { mergeCopy } from './copy-schema';
import { FAMILIES, planPages, type Family, type PagePlan, type ProductSeed } from './families';
import { legalPages } from './legal';
import { familyFor } from './niches';
import { runSteps, type JobStore, type RunOutcome, type Step } from './runner';
import { pageCopyTask, siteSampleProducts, type BusinessInfo } from './tasks';

export type AiResult<O> = { ok: true; output: O } | { ok: false; error: string; code?: string };

/** Everything the pipeline needs from the outside world; the dashboard implements it with Supabase + the AI gateway. */
export interface GeneratorDeps {
  ai<I, O>(task: TaskDefinition<I, O>, input: I): Promise<AiResult<O>>;
  /** The workspace's site, if one exists (used to make site creation idempotent). */
  findSite(): Promise<{ id: string } | null>;
  createSite(args: { name: string; subdomain: string; theme: Theme; pages: SitePage[] }): Promise<string>;
  /** Creates products whose handle doesn't exist yet; returns how many were created. */
  saveProducts(products: ProductSeed[]): Promise<number>;
  saveBrand(args: { tagline: string; tone: string; audience: string; theme: Theme; niche: string }): Promise<void>;
}

export type SitePage = {
  kind: string;
  title: string;
  path: string;
  content: PageContent;
  seo: { title?: string; description?: string };
  menu: 'header' | 'footer' | 'none';
};

export class SubdomainTakenError extends Error {
  constructor() {
    super('subdomain taken');
  }
}

/** AI errors that will fail the same way for every remaining step: stop calling the model. */
const STOP_CODES = new Set(['not_configured', 'insufficient_credits', 'forbidden']);

type Ctx = { brief: Brief; family: Family; deps: GeneratorDeps; aiDisabled: string | null };

const business = (b: Brief): BusinessInfo => ({
  businessName: b.businessName,
  nicheLabel: b.nicheLabel || b.niche,
  description: b.description,
  country: b.country,
  currency: b.currency,
});

export function presetDirection(family: Family, index = 0): Direction {
  const id = family.presets[index % 3]!;
  const preset = THEME_PRESETS.find((p) => p.id === id) ?? THEME_PRESETS[0]!;
  return { id: `preset-${preset.id}`, name: preset.name, tagline: family.tagline, theme: preset.theme, voice: { tone: family.tone, audience: '' }, source: 'preset' };
}

async function callAi<I, O>(ctx: Ctx, task: TaskDefinition<I, O>, input: I): Promise<{ output: O } | { note: string }> {
  if (ctx.aiDisabled) return { note: 'Used the template (AI unavailable)' };
  const res = await ctx.deps.ai(task, input);
  if (res.ok) return { output: res.output };
  const note = `Used the template instead: ${res.error}`;
  if (res.code && STOP_CODES.has(res.code)) ctx.aiDisabled = note;
  return { note };
}

/** Personal touches applied with or without AI: the merchant's contact email on contact sections. */
function personalize(sections: Section[], brief: Brief): Section[] {
  return sections.map((s) => {
    if (s.type === 'contact-form' && brief.contactEmail) {
      return { ...s, props: { ...s.props, details: `${brief.contactEmail}` } };
    }
    return s;
  });
}

export function generationSteps(brief: Brief): { steps: Step<Ctx>[]; family: Family; pages: PagePlan[] } {
  const family = FAMILIES[brief.family ?? familyFor(brief.niche, brief.businessType)];
  const pages = planPages(family, brief.language);
  const kind = family.id === 'services' ? 'service' : 'physical';

  const steps: Step<Ctx>[] = [
    {
      id: 'brand',
      label: 'Setting up your look',
      async run(ctx) {
        const direction = ctx.brief.direction ?? presetDirection(ctx.family);
        return { output: direction, note: direction.source === 'preset' ? `${direction.name} theme` : direction.name };
      },
    },
    {
      id: 'products',
      label: kind === 'service' ? 'Suggesting your services' : 'Suggesting sample products',
      async run(ctx) {
        if (!ctx.brief.sampleProducts) return { output: [], skipped: true, note: 'You’ll add your own' };
        const res = await callAi(ctx, siteSampleProducts, { business: business(ctx.brief), examples: ctx.family.products.map((p) => p.title), kind });
        if ('note' in res) return { output: ctx.family.products, note: res.note };
        const products: ProductSeed[] = res.output.products.map((p) => ({ ...p, kind }));
        return { output: products };
      },
    },
    ...pages.map<Step<Ctx>>((page) => ({
      id: `copy:${page.key}`,
      label: `Writing your ${page.title} page`,
      async run(ctx, outputs) {
        const products = (outputs.products as ProductSeed[] | null) ?? [];
        const res = await callAi(ctx, pageCopyTask(page.sections), {
          business: business(ctx.brief),
          page: { title: page.title, purpose: page.purpose },
          pages: pages.map((p) => ({ title: p.title, path: p.path })),
          products: products.map((p) => p.title),
          sections: page.sections,
        });
        if ('note' in res) return { output: { sections: page.sections, seo: { title: page.seoTitle } }, note: res.note };
        return {
          output: {
            sections: page.sections.map((s) => mergeCopy(s, res.output.sections[s.id])),
            seo: { title: res.output.seo.title.trim().slice(0, 70), description: res.output.seo.description.trim().slice(0, 170) },
          },
        };
      },
    })),
    {
      id: 'legal',
      label: 'Adding legal pages',
      async run(ctx) {
        const legal = legalPages({
          businessName: ctx.brief.businessName,
          legalName: ctx.brief.legalName,
          contactEmail: ctx.brief.contactEmail,
          country: ctx.brief.country,
          language: ctx.brief.language,
          sellsPhysical: kind === 'physical',
        });
        return { output: legal, note: legal.map((l) => l.title).join(', ') };
      },
    },
    {
      id: 'site',
      label: 'Building your site',
      async run(ctx, outputs) {
        const existing = await ctx.deps.findSite();
        // The wizard refuses to start when a site exists, so one here was created by this job before a restart.
        if (existing) return { output: { siteId: existing.id }, note: 'Resumed' };

        const direction = outputs.brand as Direction;
        const sitePages: SitePage[] = [
          ...pages.map((p) => {
            const copy = outputs[`copy:${p.key}`] as { sections: Section[]; seo: SitePage['seo'] };
            return {
              kind: p.key,
              title: p.title,
              path: p.path,
              content: normalizeContent({ version: 1, sections: personalize(copy.sections, ctx.brief) }),
              seo: copy.seo,
              menu: (p.key === 'home' ? 'none' : 'header') as SitePage['menu'],
            };
          }),
          ...(outputs.legal as ReturnType<typeof legalPages>).map((l) => ({
            kind: 'legal', title: l.title, path: l.path, content: normalizeContent({ version: 1, sections: l.sections }), seo: { title: l.title }, menu: 'footer' as const,
          })),
        ];
        let subdomain = ctx.brief.subdomain;
        for (let attempt = 0; ; attempt++) {
          try {
            const siteId = await ctx.deps.createSite({ name: ctx.brief.businessName, subdomain, theme: direction.theme, pages: sitePages });
            return { output: { siteId }, note: attempt ? `Address changed to ${subdomain}` : undefined };
          } catch (e) {
            if (!(e instanceof SubdomainTakenError) || attempt >= 3) throw e;
            subdomain = `${ctx.brief.subdomain.slice(0, 34)}-${Math.random().toString(36).slice(2, 6)}`;
          }
        }
      },
    },
    {
      id: 'catalog',
      label: kind === 'service' ? 'Adding your services' : 'Adding products',
      async run(ctx, outputs) {
        const direction = outputs.brand as Direction;
        await ctx.deps.saveBrand({ tagline: direction.tagline, tone: direction.voice.tone, audience: direction.voice.audience, theme: direction.theme, niche: ctx.brief.niche });
        const products = (outputs.products as ProductSeed[] | null) ?? [];
        if (!products.length) return { output: { created: 0 }, skipped: true };
        const created = await ctx.deps.saveProducts(products);
        return { output: { created }, note: `${products.length} samples, marked so you can replace them` };
      },
    },
  ];
  return { steps, family, pages };
}

export type GenerationResult = { siteId: string; family: string };

export async function runGeneration(args: { brief: Brief; deps: GeneratorDeps; store: JobStore; heartbeatMs?: number; beforeStep?: (id: string) => void | Promise<void> }): Promise<RunOutcome> {
  const { steps, family } = generationSteps(args.brief);
  return runSteps({
    steps,
    ctx: { brief: args.brief, family, deps: args.deps, aiDisabled: null },
    store: args.store,
    heartbeatMs: args.heartbeatMs,
    beforeStep: args.beforeStep,
    result: (o) => ({ siteId: (o.site as { siteId: string }).siteId, family: family.id }) satisfies GenerationResult,
  });
}

/** The labels shown before the job has started (same order as the steps). */
export const plannedProgress = (brief: Brief) => generationSteps(brief).steps.map((s) => ({ step: s.id, label: s.label, status: 'pending' as const }));
