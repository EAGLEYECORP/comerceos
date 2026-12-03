import type { ImageValue, LinkValue } from '../fields';
import { defineBlock, headingField, SIDE, subheadingField } from '../define';
import { Container, Cta, cx, Editable, Img, SectionShell } from '../ui';

const link = (key: string, label: string, d?: LinkValue) => ({ key, label, type: 'link' as const, default: d });

export const announcement = defineBlock<{ text: string; link: LinkValue }>({
  type: 'announcement',
  name: 'Announcement bar',
  category: 'Engagement',
  description: 'A thin bar for shipping offers or news.',
  style: { background: 'primary', padding: 'sm' },
  fields: [
    { key: 'text', label: 'Text', type: 'text', default: 'New arrivals are here. Take a look', inline: true },
    link('link', 'Link (optional)'),
  ],
  Render: ({ id, props, ctx }) => (
    <div data-cos-section={id} data-selected={ctx.selectedId === id ? 'true' : undefined} className="px-4 py-2 text-center text-sm font-medium" style={{ background: 'var(--c-primary)', color: 'var(--c-primary-text)' }}>
      {props.link.href ? (
        <a href={props.link.href} className="underline-offset-4 hover:underline"><Editable ctx={ctx} sectionId={id} field="text" value={props.text} /></a>
      ) : (
        <Editable ctx={ctx} sectionId={id} field="text" value={props.text} />
      )}
    </div>
  ),
});

type HeroCentered = { eyebrow: string; heading: string; subheading: string; primary: LinkValue; secondary: LinkValue };
export const heroCentered = defineBlock<HeroCentered>({
  type: 'hero-centered',
  name: 'Hero: centered',
  category: 'Hero',
  description: 'Big headline with buttons, centered.',
  style: { background: 'surface', padding: 'lg' },
  fields: [
    { key: 'eyebrow', label: 'Small text above', type: 'text', default: 'New collection', inline: true },
    headingField('Made to be lived in'),
    subheadingField('Thoughtfully designed essentials, made from materials that last.'),
    link('primary', 'Main button', { label: 'Shop now', href: '/collections/all' }),
    link('secondary', 'Second button', { label: 'Our story', href: '/about' }),
  ],
  Render: ({ id, props, ctx, style }) => (
    <SectionShell id={id} ctx={ctx} style={style}>
      <Container narrow className="text-center">
        <Editable as="p" ctx={ctx} sectionId={id} field="eyebrow" value={props.eyebrow} className="cos-muted mb-4 text-sm font-semibold tracking-widest uppercase" />
        <Editable as="h1" ctx={ctx} sectionId={id} field="heading" value={props.heading} className="text-4xl font-semibold sm:text-6xl" />
        <Editable as="p" ctx={ctx} sectionId={id} field="subheading" value={props.subheading} className="cos-muted mx-auto mt-5 max-w-xl text-lg sm:text-xl" />
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Cta link={props.primary} />
          <Cta link={props.secondary} variant="secondary" />
        </div>
      </Container>
    </SectionShell>
  ),
});

type HeroSplit = { heading: string; subheading: string; cta: LinkValue; image: ImageValue; side: 'left' | 'right' };
export const heroSplit = defineBlock<HeroSplit>({
  type: 'hero-split',
  name: 'Hero: image and text',
  category: 'Hero',
  description: 'Headline next to a large image.',
  fields: [
    headingField('Everyday pieces, beautifully made'),
    subheadingField('Discover our new arrivals, designed in small batches.'),
    link('cta', 'Button', { label: 'Shop the collection', href: '/collections/all' }),
    { key: 'image', label: 'Image', type: 'image' },
    { key: 'side', label: 'Layout', type: 'select', options: SIDE, default: 'right' },
  ],
  Render: ({ id, props, ctx, style }) => (
    <SectionShell id={id} ctx={ctx} style={style}>
      <Container className="grid items-center gap-10 md:grid-cols-2 md:gap-16">
        <div className={cx(props.side === 'left' && 'md:order-2')}>
          <Editable as="h1" ctx={ctx} sectionId={id} field="heading" value={props.heading} className="text-4xl font-semibold sm:text-5xl" />
          <Editable as="p" ctx={ctx} sectionId={id} field="subheading" value={props.subheading} className="cos-muted mt-5 text-lg" />
          <div className="mt-8"><Cta link={props.cta} /></div>
        </div>
        <Img image={props.image} ctx={ctx} priority sizes="(min-width: 768px) 50vw, 100vw" className="cos-card aspect-[4/5] w-full" />
      </Container>
    </SectionShell>
  ),
});

type HeroImage = { heading: string; subheading: string; cta: LinkValue; image: ImageValue; height: 'md' | 'lg' | 'full'; overlay: 'light' | 'medium' | 'strong' };
export const heroImage = defineBlock<HeroImage>({
  type: 'hero-image',
  name: 'Hero: full image',
  category: 'Hero',
  description: 'Full-width image with text on top.',
  style: { padding: 'sm' },
  fields: [
    headingField('Summer, simplified'),
    subheadingField('Light layers for long days.'),
    link('cta', 'Button', { label: 'Shop now', href: '/collections/all' }),
    { key: 'image', label: 'Background image', type: 'image' },
    { key: 'height', label: 'Height', type: 'select', default: 'lg', options: [{ value: 'md', label: 'Medium' }, { value: 'lg', label: 'Large' }, { value: 'full', label: 'Full screen' }] },
    { key: 'overlay', label: 'Darken image', type: 'select', default: 'medium', options: [{ value: 'light', label: 'A little' }, { value: 'medium', label: 'Medium' }, { value: 'strong', label: 'A lot' }] },
  ],
  Render: ({ id, props, ctx }) => {
    const heights = { md: 'min-h-[420px]', lg: 'min-h-[560px]', full: 'min-h-[100svh]' };
    const overlays = { light: 0.25, medium: 0.45, strong: 0.65 };
    return (
      <section data-cos-section={id} data-selected={ctx.selectedId === id ? 'true' : undefined} className={cx('relative isolate flex items-end overflow-hidden text-white', heights[props.height])}>
        <Img image={props.image} ctx={ctx} priority className="absolute inset-0 -z-10 size-full" />
        <div className="absolute inset-0 -z-10" style={{ background: `linear-gradient(to top, rgba(0,0,0,${overlays[props.overlay]}), rgba(0,0,0,${overlays[props.overlay] * 0.4}))` }} />
        <Container className="pb-16 sm:pb-20">
          <Editable as="h1" ctx={ctx} sectionId={id} field="heading" value={props.heading} className="max-w-2xl text-4xl font-semibold sm:text-6xl" />
          <Editable as="p" ctx={ctx} sectionId={id} field="subheading" value={props.subheading} className="mt-4 max-w-xl text-lg opacity-90" />
          {props.cta.label && props.cta.href && (
            <a href={props.cta.href} className="cos-btn mt-8" data-variant="solid" style={{ background: '#fff', color: '#111', borderColor: '#fff' }}>{props.cta.label}</a>
          )}
        </Container>
      </section>
    );
  },
});

type CtaBanner = { heading: string; subheading: string; cta: LinkValue };
export const ctaBanner = defineBlock<CtaBanner>({
  type: 'cta-banner',
  name: 'Call to action',
  category: 'Engagement',
  description: 'A bold band with one message and a button.',
  style: { background: 'primary' },
  fields: [headingField('Ready when you are'), subheadingField('Free returns within 30 days.'), link('cta', 'Button', { label: 'Start shopping', href: '/collections/all' })],
  Render: ({ id, props, ctx, style }) => (
    <SectionShell id={id} ctx={ctx} style={style}>
      <Container narrow className="text-center">
        <Editable as="h2" ctx={ctx} sectionId={id} field="heading" value={props.heading} className="text-3xl font-semibold sm:text-4xl" />
        <Editable as="p" ctx={ctx} sectionId={id} field="subheading" value={props.subheading} className="cos-muted mt-3 text-lg" />
        <div className="mt-8"><Cta link={props.cta} /></div>
      </Container>
    </SectionShell>
  ),
});
