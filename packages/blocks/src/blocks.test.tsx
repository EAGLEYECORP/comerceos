import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { BLOCKS, BLOCKS_BY_TYPE, contentDescription, contrastIssues, contrastRatio, DEFAULT_THEME, googleFontsHref, newSection, normalizeContent, PageRenderer, parseTheme, resolveBlockData, THEME_PRESETS, themeCssVars, videoEmbedUrl } from './index';
import type { DataSource, ProductSummary, RenderContext } from './types';

const ctx = (mode: 'live' | 'editor'): RenderContext => ({ mode, currency: 'EUR', locale: 'en', mediaUrl: (p) => (p ? `https://cdn.test/${p}` : null), selectedId: null });
const product: ProductSummary = { handle: 'tee', title: 'Linen Tee', min_price: 2900, max_price: 3900, compare_at_price: 4500, currency: 'EUR', image: '00000000-0000-0000-0000-000000000000/p.webp', image_alt: 'Tee', available: true };
const data = { products: [product], collections: [{ handle: 'summer', title: 'Summer', image: null }], product };

describe('normalizeContent', () => {
  it('drops unknown blocks and duplicate ids, fills defaults', () => {
    const c = normalizeContent({ version: 1, sections: [
      { id: 'a', type: 'hero-centered', props: { heading: 'Hi' } },
      { id: 'a', type: 'rich-text', props: {} },
      { id: 'b', type: 'not-a-block', props: {} },
      { id: 'c', type: 'faq', props: { items: 'nope' } },
    ] });
    expect(c.sections.map((s) => s.id)).toEqual(['a', 'c']);
    expect(c.sections[0]!.props.heading).toBe('Hi');
    expect(c.sections[0]!.props.subheading).toBe(BLOCKS_BY_TYPE['hero-centered']!.defaults.subheading);
    expect(Array.isArray(c.sections[1]!.props.items)).toBe(true);
    expect(c.sections[0]!.style).toEqual({ background: 'surface', padding: 'lg' });
  });

  it('neutralises unsafe links and image paths', () => {
    const c = normalizeContent({ version: 1, sections: [{ id: 'x', type: 'hero-centered', props: {
      primary: { label: 'Click', href: 'javascript:alert(1)' },
      secondary: { label: 'Ok', href: '/about' },
    } }, { id: 'y', type: 'hero-split', props: { image: { path: '../../etc/passwd', alt: 'x' } } }] });
    expect(c.sections[0]!.props.primary).toEqual({ label: 'Click', href: '' });
    expect(c.sections[0]!.props.secondary).toEqual({ label: 'Ok', href: '/about' });
    expect((c.sections[1]!.props.image as { path: string }).path).toBe('');
  });

  it('survives garbage', () => {
    for (const junk of [null, undefined, 42, 'x', { sections: 'no' }, { sections: [{ id: '<script>', type: 'faq' }] }]) {
      expect(normalizeContent(junk)).toEqual({ version: 1, sections: [] });
    }
  });

  it('caps the number of sections', () => {
    const many = Array.from({ length: 61 }, (_, i) => ({ id: `s${i}`, type: 'rich-text', props: {} }));
    expect(normalizeContent({ version: 1, sections: many }).sections).toHaveLength(0);
  });
});

describe('every block renders', () => {
  for (const def of BLOCKS) {
    it(`${def.type} (defaults, both modes)`, () => {
      const s = newSection(def.type, 'sec1');
      for (const mode of ['live', 'editor'] as const) {
        const html = renderToStaticMarkup(<PageRenderer content={{ version: 1, sections: [s] }} data={{ sec1: data }} ctx={ctx(mode)} />);
        expect(html).toContain('data-cos-section="sec1"');
        expect(html).not.toMatch(/javascript:/i);
        if (mode === 'live') expect(html).not.toContain('data-cos-field');
      }
    });
  }

  it('escapes user text (no HTML injection)', () => {
    const c = normalizeContent({ version: 1, sections: [{ id: 'x', type: 'rich-text', props: { heading: '<img src=x onerror=alert(1)>', body: '<script>alert(1)</script>' } }] });
    const html = renderToStaticMarkup(<PageRenderer content={c} data={{}} ctx={ctx('live')} />);
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('<img src=x');
  });

  it('marks inline-editable text only in the editor', () => {
    const s = newSection('hero-centered', 'h');
    const html = renderToStaticMarkup(<PageRenderer content={{ version: 1, sections: [s] }} data={{}} ctx={{ ...ctx('editor'), selectedId: 'h' }} />);
    expect(html).toContain('data-cos-field="heading"');
    expect(html).toContain('data-selected="true"');
  });

  it('renders prices with compare-at and FAQ structured data', () => {
    const grid = renderToStaticMarkup(<PageRenderer content={{ version: 1, sections: [newSection('product-grid', 'g')] }} data={{ g: data }} ctx={ctx('live')} />);
    expect(grid).toContain('From €29.00');
    expect(grid).toContain('€45.00');
    expect(grid).toContain('href="/products/tee"');
    const faqHtml = renderToStaticMarkup(<PageRenderer content={{ version: 1, sections: [newSection('faq', 'f')] }} data={{}} ctx={ctx('live')} />);
    expect(faqHtml).toContain('"@type":"FAQPage"');
  });
});

describe('accessibility and SEO defaults', () => {
  it('no block uses generic link text by default', () => {
    for (const def of BLOCKS) {
      const html = renderToStaticMarkup(<PageRenderer content={{ version: 1, sections: [newSection(def.type, 'x')] }} data={{ x: data }} ctx={ctx('live')} />);
      for (const m of html.matchAll(/<a [^>]*>(.*?)<\/a>/g)) {
        const text = m[1]!.replace(/<[^>]+>/g, '').trim();
        expect(['learn more', 'click here', 'read more', 'more', 'here'], `${def.type}: "${text}"`).not.toContain(text.toLowerCase());
      }
    }
  });
  it('derives a meta description from page content', () => {
    const c = normalizeContent({ version: 1, sections: [{ id: 'a', type: 'hero-centered', props: { subheading: 'Short' } }, { id: 'b', type: 'rich-text', props: { body: 'We make small-batch skincare from cold-pressed oils.\n\nEvery bottle is filled by hand.' } }] });
    expect(contentDescription(c)).toBe('We make small-batch skincare from cold-pressed oils. Every bottle is filled by hand.');
    expect(contentDescription({ version: 1, sections: [] })).toBeUndefined();
  });
});

describe('resolveBlockData', () => {
  it('de-duplicates identical requests and maps results by section', async () => {
    const source: DataSource = { products: vi.fn(async () => [product]), collections: vi.fn(async () => []), product: vi.fn(async () => product) };
    const content = normalizeContent({ version: 1, sections: [
      { id: 'a', type: 'product-grid', props: { limit: 4 } },
      { id: 'b', type: 'product-grid', props: { limit: 4 } },
      { id: 'c', type: 'featured-product', props: { product: 'tee' } },
      { id: 'd', type: 'rich-text', props: {} },
    ] });
    const res = await resolveBlockData(content, source);
    expect(source.products).toHaveBeenCalledTimes(1);
    expect(source.product).toHaveBeenCalledWith('tee');
    expect(res.a!.products).toHaveLength(1);
    expect(res.c!.product?.handle).toBe('tee');
    expect(res.d).toBeUndefined();
  });

  it('isolates a failing data source', async () => {
    const source: DataSource = { products: async () => { throw new Error('down'); }, collections: async () => [], product: async () => null };
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await resolveBlockData(normalizeContent({ version: 1, sections: [{ id: 'a', type: 'product-grid', props: {} }] }), source);
    expect(res.a).toEqual({});
    errSpy.mockRestore();
  });
});

describe('theme', () => {
  it('parses with safe fallbacks', () => {
    const t = parseTheme({ colors: { primary: 'red', background: '#000000' }, fonts: { heading: 'Comic Sans' }, radius: 'huge' });
    expect(t.colors.primary).toBe('#1c1917');
    expect(t.colors.background).toBe('#000000');
    expect(t.fonts.heading).toBe('Inter');
    expect(t.radius).toBe('md');
  });
  it('produces CSS variables and a fonts URL', () => {
    expect(themeCssVars(DEFAULT_THEME)['--c-primary']).toBe('#1c1917');
    expect(googleFontsHref(parseTheme({ fonts: { heading: 'Playfair Display', body: 'Inter' } }))).toContain('family=Playfair+Display');
  });
  it('checks WCAG contrast; every preset passes', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBe(21);
    expect(contrastIssues(parseTheme({ colors: { text: '#cccccc', background: '#ffffff' } })).length).toBeGreaterThan(0);
    for (const p of THEME_PRESETS) expect(contrastIssues(p.theme), p.id).toEqual([]);
  });
});

describe('videoEmbedUrl', () => {
  it('accepts YouTube and Vimeo only', () => {
    expect(videoEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(videoEmbedUrl('https://youtu.be/dQw4w9WgXcQ')).toContain('dQw4w9WgXcQ');
    expect(videoEmbedUrl('https://vimeo.com/123456789')).toBe('https://player.vimeo.com/video/123456789?dnt=1');
    expect(videoEmbedUrl('https://evil.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(videoEmbedUrl('javascript:alert(1)')).toBeNull();
  });
});
