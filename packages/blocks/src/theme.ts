import { z } from 'zod';

export const FONTS = [
  { name: 'Inter', category: 'sans-serif' },
  { name: 'DM Sans', category: 'sans-serif' },
  { name: 'Manrope', category: 'sans-serif' },
  { name: 'Poppins', category: 'sans-serif' },
  { name: 'Work Sans', category: 'sans-serif' },
  { name: 'Outfit', category: 'sans-serif' },
  { name: 'Space Grotesk', category: 'sans-serif' },
  { name: 'Playfair Display', category: 'serif' },
  { name: 'Fraunces', category: 'serif' },
  { name: 'Cormorant Garamond', category: 'serif' },
  { name: 'Lora', category: 'serif' },
  { name: 'Libre Baskerville', category: 'serif' },
] as const;
type FontName = (typeof FONTS)[number]['name'];
const fontNames = FONTS.map((f) => f.name) as [FontName, ...FontName[]];

const hex = z.string().regex(/^#[0-9a-f]{6}$/i);

export const themeSchema = z.object({
  colors: z.object({
    background: hex.catch('#ffffff'),
    surface: hex.catch('#f6f6f4'),
    text: hex.catch('#1c1917'),
    muted: hex.catch('#6b6560'),
    primary: hex.catch('#1c1917'),
    primaryText: hex.catch('#ffffff'),
    border: hex.catch('#e7e5e4'),
  }).catch({ background: '#ffffff', surface: '#f6f6f4', text: '#1c1917', muted: '#6b6560', primary: '#1c1917', primaryText: '#ffffff', border: '#e7e5e4' }),
  fonts: z.object({ heading: z.enum(fontNames).catch('Inter'), body: z.enum(fontNames).catch('Inter') }).catch({ heading: 'Inter', body: 'Inter' }),
  radius: z.enum(['none', 'sm', 'md', 'lg', 'full']).catch('md'),
  buttons: z.enum(['solid', 'outline']).catch('solid'),
  density: z.enum(['compact', 'comfortable', 'spacious']).catch('comfortable'),
});
export type Theme = z.infer<typeof themeSchema>;

export const parseTheme = (raw: unknown): Theme => themeSchema.parse(raw ?? {});
export const DEFAULT_THEME: Theme = parseTheme({});

export const THEME_PRESETS: { id: string; name: string; theme: Theme }[] = [
  { id: 'classic', name: 'Classic', theme: DEFAULT_THEME },
  { id: 'minimal', name: 'Minimal', theme: parseTheme({ colors: { background: '#ffffff', surface: '#fafafa', text: '#111111', muted: '#666666', primary: '#111111', primaryText: '#ffffff', border: '#eaeaea' }, fonts: { heading: 'Manrope', body: 'Manrope' }, radius: 'none', buttons: 'outline', density: 'spacious' }) },
  { id: 'elegant', name: 'Elegant', theme: parseTheme({ colors: { background: '#fbf8f3', surface: '#f2ece2', text: '#2b2522', muted: '#7a6f66', primary: '#7c5c3b', primaryText: '#ffffff', border: '#e6ddd0' }, fonts: { heading: 'Cormorant Garamond', body: 'Lora' }, radius: 'sm', buttons: 'solid', density: 'spacious' }) },
  { id: 'fresh', name: 'Fresh', theme: parseTheme({ colors: { background: '#ffffff', surface: '#effaf4', text: '#123524', muted: '#4b6b5a', primary: '#1f7a4d', primaryText: '#ffffff', border: '#d7eee2' }, fonts: { heading: 'Outfit', body: 'DM Sans' }, radius: 'lg', buttons: 'solid', density: 'comfortable' }) },
  { id: 'bold', name: 'Bold', theme: parseTheme({ colors: { background: '#fffdf5', surface: '#fff1c2', text: '#1a1a1a', muted: '#5c5c5c', primary: '#c4320f', primaryText: '#ffffff', border: '#f0e2b6' }, fonts: { heading: 'Space Grotesk', body: 'Work Sans' }, radius: 'full', buttons: 'solid', density: 'comfortable' }) },
  { id: 'midnight', name: 'Midnight', theme: parseTheme({ colors: { background: '#0f1115', surface: '#181b22', text: '#f2f2f3', muted: '#a0a4ad', primary: '#c6a7ff', primaryText: '#16121f', border: '#2a2e38' }, fonts: { heading: 'Fraunces', body: 'Inter' }, radius: 'md', buttons: 'solid', density: 'comfortable' }) },
];

const RADIUS = { none: '0px', sm: '4px', md: '10px', lg: '16px', full: '9999px' } as const;
const CARD_RADIUS = { none: '0px', sm: '4px', md: '12px', lg: '20px', full: '24px' } as const;
const SPACE = { compact: '3.5rem', comfortable: '5rem', spacious: '7rem' } as const;

function fontStack(name: string) {
  const f = FONTS.find((x) => x.name === name);
  return `'${name}', ${f?.category === 'serif' ? 'Georgia, serif' : 'ui-sans-serif, system-ui, sans-serif'}`;
}

/** CSS custom properties consumed by styles.css and block classes. */
export function themeCssVars(theme: Theme): Record<string, string> {
  const c = theme.colors;
  return {
    '--c-bg': c.background, '--c-surface': c.surface, '--c-text': c.text, '--c-muted': c.muted,
    '--c-primary': c.primary, '--c-primary-text': c.primaryText, '--c-border': c.border,
    '--font-heading': fontStack(theme.fonts.heading), '--font-body': fontStack(theme.fonts.body),
    '--radius': RADIUS[theme.radius], '--radius-card': CARD_RADIUS[theme.radius], '--space-section': SPACE[theme.density],
  };
}

export function googleFontsHref(theme: Theme): string {
  const families = [...new Set([theme.fonts.heading, theme.fonts.body])]
    .map((f) => `family=${f.replace(/ /g, '+')}:wght@400;500;600;700`)
    .join('&');
  return `https://fonts.googleapis.com/css2?${families}&display=swap`;
}

// WCAG 2.x contrast (used to warn in the theme editor and to vet generated palettes).
function luminance(hexColor: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hexColor.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrastRatio(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100;
}

export function contrastIssues(theme: Theme): string[] {
  const c = theme.colors;
  const checks: [string, string, string, number][] = [
    ['Text on background', c.text, c.background, 4.5],
    ['Text on surface', c.text, c.surface, 4.5],
    ['Secondary text on background', c.muted, c.background, 4.5],
    ['Button text on button color', c.primaryText, c.primary, 4.5],
  ];
  return checks.filter(([, fg, bg, min]) => contrastRatio(fg, bg) < min).map(([label, fg, bg, min]) => `${label}: ${contrastRatio(fg, bg)}:1 (needs ${min}:1)`);
}
