import { Award, Check, Clock, Gift, Heart, Leaf, RefreshCw, ShieldCheck, Sparkles, Star, Truck, Zap } from 'lucide-react';
import type { ImageValue, LinkValue } from '../fields';
import { ALIGN, COLUMNS, defineBlock, GRID, headingField, SIDE, subheadingField } from '../define';
import { Container, Cta, cx, Editable, Img, Paragraphs, SectionHeading, SectionShell } from '../ui';

type RichText = { heading: string; body: string; align: 'left' | 'center' };
export const richText = defineBlock<RichText>({
  type: 'rich-text',
  name: 'Text',
  category: 'Content',
  description: 'A heading and paragraphs.',
  fields: [
    headingField('Our story'),
    { key: 'body', label: 'Text', type: 'textarea', rows: 8, default: 'We started with a simple idea: make everyday things better.\n\nEvery product is designed to last, made responsibly and priced fairly.', hint: 'Leave a blank line between paragraphs.' },
    { key: 'align', label: 'Alignment', type: 'select', options: ALIGN, default: 'center' },
  ],
  Render: ({ id, props, ctx, style }) => (
    <SectionShell id={id} ctx={ctx} style={style}>
      <Container narrow className={cx(props.align === 'center' && 'text-center')}>
        <Editable as="h2" ctx={ctx} sectionId={id} field="heading" value={props.heading} className="mb-6 text-3xl font-semibold sm:text-4xl" />
        <Paragraphs text={props.body} className="cos-muted text-lg" />
      </Container>
    </SectionShell>
  ),
});

type ImageText = { heading: string; body: string; image: ImageValue; side: 'left' | 'right'; cta: LinkValue };
export const imageWithText = defineBlock<ImageText>({
  type: 'image-with-text',
  name: 'Image with text',
  category: 'Content',
  description: 'An image beside a short story.',
  fields: [
    headingField('Designed with care'),
    { key: 'body', label: 'Text', type: 'textarea', rows: 5, default: 'Every detail is considered, from the first sketch to the final stitch.' },
    { key: 'image', label: 'Image', type: 'image' },
    { key: 'side', label: 'Layout', type: 'select', options: SIDE, default: 'left' },
    { key: 'cta', label: 'Button (optional)', type: 'link', default: { label: 'Read our story', href: '/about' } },
  ],
  Render: ({ id, props, ctx, style }) => (
    <SectionShell id={id} ctx={ctx} style={style}>
      <Container className="grid items-center gap-10 md:grid-cols-2 md:gap-16">
        <Img image={props.image} ctx={ctx} sizes="(min-width: 768px) 50vw, 100vw" className={cx('cos-card aspect-[4/3] w-full', props.side === 'right' && 'md:order-2')} />
        <div>
          <Editable as="h2" ctx={ctx} sectionId={id} field="heading" value={props.heading} className="text-3xl font-semibold" />
          <Paragraphs text={props.body} className="cos-muted mt-4 text-lg" />
          <div className="mt-6"><Cta link={props.cta} variant="secondary" /></div>
        </div>
      </Container>
    </SectionShell>
  ),
});

const ICONS = { truck: Truck, shield: ShieldCheck, leaf: Leaf, star: Star, heart: Heart, sparkles: Sparkles, clock: Clock, gift: Gift, refresh: RefreshCw, award: Award, check: Check, zap: Zap } as const;
const ICON_OPTIONS = [
  { value: 'truck', label: 'Delivery' }, { value: 'shield', label: 'Secure' }, { value: 'leaf', label: 'Natural' }, { value: 'star', label: 'Star' },
  { value: 'heart', label: 'Heart' }, { value: 'sparkles', label: 'Sparkles' }, { value: 'clock', label: 'Time' }, { value: 'gift', label: 'Gift' },
  { value: 'refresh', label: 'Returns' }, { value: 'award', label: 'Award' }, { value: 'check', label: 'Check' }, { value: 'zap', label: 'Fast' },
] as const;

type Features = { heading: string; subheading: string; columns: '2' | '3' | '4'; items: { icon: keyof typeof ICONS; title: string; body: string }[] };
export const features = defineBlock<Features>({
  type: 'features',
  name: 'Features',
  category: 'Content',
  description: 'Icons with short benefits (shipping, returns…).',
  fields: [
    headingField('Why shop with us'),
    subheadingField(''),
    { key: 'columns', label: 'Columns on desktop', type: 'select', options: COLUMNS, default: '3' },
    {
      key: 'items', label: 'Features', type: 'list', itemLabel: 'feature', max: 8,
      fields: [
        { key: 'icon', label: 'Icon', type: 'select', options: ICON_OPTIONS, default: 'check' },
        { key: 'title', label: 'Title', type: 'text', default: 'Feature' },
        { key: 'body', label: 'Text', type: 'textarea', default: '', rows: 2 },
      ],
      default: [
        { icon: 'truck', title: 'Fast delivery', body: 'Carefully packed and shipped quickly.' },
        { icon: 'refresh', title: '30-day returns', body: 'Changed your mind? Send it back.' },
        { icon: 'shield', title: 'Secure checkout', body: 'Your payment details are always protected.' },
      ],
    },
  ],
  Render: ({ id, props, ctx, style }) => (
    <SectionShell id={id} ctx={ctx} style={style}>
      <Container>
        <SectionHeading ctx={ctx} id={id} heading={props.heading} subheading={props.subheading} />
        <div className={cx('grid gap-8', GRID[props.columns])}>
          {props.items.map((f, i) => {
            const Icon = ICONS[f.icon] ?? Check;
            return (
              <div key={i} className="text-center">
                <span className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full" style={{ background: 'color-mix(in srgb, var(--c-primary) 12%, transparent)', color: 'var(--c-primary)' }}>
                  <Icon className="size-5" aria-hidden />
                </span>
                <h3 className="text-lg font-semibold">{f.title}</h3>
                {f.body && <p className="cos-muted mt-1.5">{f.body}</p>}
              </div>
            );
          })}
        </div>
      </Container>
    </SectionShell>
  ),
});

type Faq = { heading: string; items: { question: string; answer: string }[] };
export const faq = defineBlock<Faq>({
  type: 'faq',
  name: 'FAQ',
  category: 'Content',
  description: 'Questions and answers that expand on click.',
  fields: [
    headingField('Frequently asked questions'),
    {
      key: 'items', label: 'Questions', type: 'list', itemLabel: 'question', max: 20,
      fields: [{ key: 'question', label: 'Question', type: 'text', default: 'Question?' }, { key: 'answer', label: 'Answer', type: 'textarea', default: '', rows: 3 }],
      default: [
        { question: 'How long does shipping take?', answer: 'Orders ship within 1–2 business days and usually arrive in 3–5 days.' },
        { question: 'What is your return policy?', answer: 'You can return unused items within 30 days for a full refund.' },
      ],
    },
  ],
  Render: ({ id, props, ctx, style }) => (
    <SectionShell id={id} ctx={ctx} style={style}>
      <Container narrow>
        <SectionHeading ctx={ctx} id={id} heading={props.heading} />
        <div className="cos-border divide-y border-y" style={{ borderColor: 'var(--c-border)' }}>
          {props.items.map((q, i) => (
            <details key={i} className="group py-4" style={{ borderColor: 'var(--c-border)' }}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-medium">
                {q.question}
                <span aria-hidden className="text-2xl leading-none transition-transform group-open:rotate-45">+</span>
              </summary>
              <Paragraphs text={q.answer} className="cos-muted mt-3" />
            </details>
          ))}
        </div>
        {props.items.length > 0 && (
          <script
            type="application/ld+json"
            // FAQPage structured data for search engines.
            dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: props.items.map((q) => ({ '@type': 'Question', name: q.question, acceptedAnswer: { '@type': 'Answer', text: q.answer } })) }).replace(/</g, '\\u003c') }}
          />
        )}
      </Container>
    </SectionShell>
  ),
});

type Stats = { heading: string; items: { value: string; label: string }[] };
export const stats = defineBlock<Stats>({
  type: 'stats',
  name: 'Numbers',
  category: 'Social proof',
  description: 'Key figures like customers served or years in business.',
  fields: [
    headingField(''),
    {
      key: 'items', label: 'Numbers', type: 'list', itemLabel: 'number', max: 6,
      fields: [{ key: 'value', label: 'Value', type: 'text', default: '100%' }, { key: 'label', label: 'Label', type: 'text', default: '' }],
      default: [{ value: '10k+', label: 'Happy customers' }, { value: '4.9/5', label: 'Average rating' }, { value: '30 days', label: 'Free returns' }],
    },
  ],
  Render: ({ id, props, ctx, style }) => (
    <SectionShell id={id} ctx={ctx} style={style}>
      <Container>
        <SectionHeading ctx={ctx} id={id} heading={props.heading} />
        <dl className="grid grid-cols-2 gap-8 text-center sm:grid-cols-3">
          {props.items.map((s, i) => (
            <div key={i} className="flex flex-col-reverse">
              <dt className="cos-muted mt-1">{s.label}</dt>
              <dd className="text-4xl font-semibold" style={{ fontFamily: 'var(--font-heading)' }}>{s.value}</dd>
            </div>
          ))}
        </dl>
      </Container>
    </SectionShell>
  ),
});

type Gallery = { heading: string; columns: '2' | '3' | '4'; items: { image: ImageValue; caption: string }[] };
export const gallery = defineBlock<Gallery>({
  type: 'gallery',
  name: 'Gallery',
  category: 'Content',
  description: 'A grid of images with optional captions.',
  fields: [
    headingField('Gallery'),
    { key: 'columns', label: 'Columns on desktop', type: 'select', options: COLUMNS, default: '3' },
    { key: 'items', label: 'Images', type: 'list', itemLabel: 'image', max: 24, fields: [{ key: 'image', label: 'Image', type: 'image' }, { key: 'caption', label: 'Caption', type: 'text', default: '' }], default: [{ caption: '' }, { caption: '' }, { caption: '' }] },
  ],
  Render: ({ id, props, ctx, style }) => (
    <SectionShell id={id} ctx={ctx} style={style}>
      <Container>
        <SectionHeading ctx={ctx} id={id} heading={props.heading} />
        <div className={cx('grid grid-cols-2 gap-4', GRID[props.columns])}>
          {props.items.map((g, i) => (
            <figure key={i}>
              <Img image={g.image} ctx={ctx} sizes="(min-width: 1024px) 33vw, 50vw" className="cos-card aspect-square w-full" />
              {g.caption && <figcaption className="cos-muted mt-2 text-sm">{g.caption}</figcaption>}
            </figure>
          ))}
        </div>
      </Container>
    </SectionShell>
  ),
});

/** Only YouTube and Vimeo, embedded via privacy-friendly players. */
export function videoEmbedUrl(url: string): string | null {
  const yt = url.match(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/i);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;
  const vimeo = url.match(/^(?:https?:\/\/)?(?:www\.)?vimeo\.com\/(\d{6,12})/i);
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}?dnt=1`;
  return null;
}

type Video = { heading: string; url: string };
export const video = defineBlock<Video>({
  type: 'video',
  name: 'Video',
  category: 'Content',
  description: 'Embed a YouTube or Vimeo video.',
  fields: [headingField(''), { key: 'url', label: 'YouTube or Vimeo link', type: 'text', default: '', placeholder: 'https://www.youtube.com/watch?v=…' }],
  Render: ({ id, props, ctx, style }) => {
    const src = videoEmbedUrl(props.url);
    return (
      <SectionShell id={id} ctx={ctx} style={style}>
        <Container narrow>
          <SectionHeading ctx={ctx} id={id} heading={props.heading} />
          {src ? (
            <div className="cos-card aspect-video">
              <iframe src={src} title={props.heading || 'Video'} loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" className="size-full" style={ctx.mode === 'editor' ? { pointerEvents: 'none' } : undefined} />
            </div>
          ) : ctx.mode === 'editor' ? (
            <div className="cos-placeholder cos-card cos-muted flex aspect-video items-center justify-center text-sm">Paste a YouTube or Vimeo link in the settings</div>
          ) : null}
        </Container>
      </SectionShell>
    );
  },
});

type Pricing = { heading: string; subheading: string; items: { name: string; price: string; period: string; features: string; cta: LinkValue; highlighted: boolean }[] };
export const pricing = defineBlock<Pricing>({
  type: 'pricing',
  name: 'Pricing',
  category: 'Content',
  description: 'Plans or packages side by side (great for services).',
  fields: [
    headingField('Simple pricing'),
    subheadingField(''),
    {
      key: 'items', label: 'Plans', type: 'list', itemLabel: 'plan', max: 4,
      fields: [
        { key: 'name', label: 'Name', type: 'text', default: 'Plan' },
        { key: 'price', label: 'Price', type: 'text', default: '49' },
        { key: 'period', label: 'Per', type: 'text', default: '/ month' },
        { key: 'features', label: 'Included (one per line)', type: 'textarea', default: '', rows: 4 },
        { key: 'cta', label: 'Button', type: 'link', default: { label: 'Get started', href: '/contact' } },
        { key: 'highlighted', label: 'Highlight this plan', type: 'boolean', default: false },
      ],
      default: [
        { name: 'Essential', price: '49', period: '/ month', features: 'One session per month\nEmail support', highlighted: false },
        { name: 'Complete', price: '99', period: '/ month', features: 'Weekly sessions\nPriority support\nPersonal plan', highlighted: true },
      ],
    },
  ],
  Render: ({ id, props, ctx, style }) => (
    <SectionShell id={id} ctx={ctx} style={style}>
      <Container>
        <SectionHeading ctx={ctx} id={id} heading={props.heading} subheading={props.subheading} />
        <div className="mx-auto grid max-w-4xl gap-6 md:grid-flow-col md:auto-cols-fr">
          {props.items.map((plan, i) => (
            <div key={i} className="cos-card flex flex-col border p-7" style={{ borderColor: plan.highlighted ? 'var(--c-primary)' : 'var(--c-border)', borderWidth: plan.highlighted ? 2 : 1 }}>
              <h3 className="text-lg font-semibold">{plan.name}</h3>
              <p className="mt-3"><span className="text-4xl font-semibold" style={{ fontFamily: 'var(--font-heading)' }}>{plan.price}</span> <span className="cos-muted">{plan.period}</span></p>
              <ul className="mt-6 flex-1 space-y-2">
                {plan.features.split('\n').map((f) => f.trim()).filter(Boolean).map((f) => (
                  <li key={f} className="flex gap-2"><Check className="mt-1 size-4 shrink-0" style={{ color: 'var(--c-primary)' }} aria-hidden /> {f}</li>
                ))}
              </ul>
              <Cta link={plan.cta} variant={plan.highlighted ? 'primary' : 'secondary'} className="mt-8 w-full" />
            </div>
          ))}
        </div>
      </Container>
    </SectionShell>
  ),
});
