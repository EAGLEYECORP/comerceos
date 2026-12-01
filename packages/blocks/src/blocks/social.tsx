import { Star } from 'lucide-react';
import type { ImageValue } from '../fields';
import { defineBlock, headingField } from '../define';
import { Container, Img, SectionHeading, SectionShell } from '../ui';

type Testimonials = { heading: string; items: { quote: string; author: string; role: string; rating: number }[] };
export const testimonials = defineBlock<Testimonials>({
  type: 'testimonials',
  name: 'Testimonials',
  category: 'Social proof',
  description: 'Quotes from happy customers.',
  style: { background: 'surface' },
  fields: [
    headingField('Loved by our customers'),
    {
      key: 'items', label: 'Testimonials', type: 'list', itemLabel: 'testimonial', max: 9,
      fields: [
        { key: 'quote', label: 'Quote', type: 'textarea', default: '', rows: 3 },
        { key: 'author', label: 'Name', type: 'text', default: '' },
        { key: 'role', label: 'Detail (city, title…)', type: 'text', default: '' },
        { key: 'rating', label: 'Stars', type: 'number', default: 5, min: 0, max: 5 },
      ],
      default: [
        { quote: 'Beautiful quality and it arrived in two days. I’ve already ordered again.', author: 'Camille', role: 'Lyon', rating: 5 },
        { quote: 'Exactly as pictured. The packaging was lovely too.', author: 'James', role: 'London', rating: 5 },
        { quote: 'Great customer service, they answered within the hour.', author: 'Sofia', role: 'Madrid', rating: 5 },
      ],
    },
  ],
  Render: ({ id, props, ctx, style }) => (
    <SectionShell id={id} ctx={ctx} style={style}>
      <Container>
        <SectionHeading ctx={ctx} id={id} heading={props.heading} />
        <div className="grid gap-6 md:grid-cols-3">
          {props.items.map((t, i) => (
            <figure key={i} className="cos-card flex flex-col p-7" style={{ background: 'var(--c-bg)' }}>
              {t.rating > 0 && (
                <div className="mb-4 flex gap-0.5" role="img" aria-label={`${t.rating} out of 5 stars`}>
                  {Array.from({ length: 5 }).map((_, s) => <Star key={s} className="size-4" fill={s < t.rating ? 'currentColor' : 'none'} style={{ color: 'var(--c-primary)' }} aria-hidden />)}
                </div>
              )}
              <blockquote className="flex-1 text-lg">“{t.quote}”</blockquote>
              <figcaption className="mt-5 text-sm"><span className="font-semibold">{t.author}</span>{t.role && <span className="cos-muted"> · {t.role}</span>}</figcaption>
            </figure>
          ))}
        </div>
      </Container>
    </SectionShell>
  ),
});

type LogoCloud = { heading: string; items: { image: ImageValue; name: string }[] };
export const logoCloud = defineBlock<LogoCloud>({
  type: 'logo-cloud',
  name: 'Logos',
  category: 'Social proof',
  description: 'Press mentions or partner logos.',
  style: { padding: 'sm' },
  fields: [
    headingField('As featured in'),
    { key: 'items', label: 'Logos', type: 'list', itemLabel: 'logo', max: 12, fields: [{ key: 'image', label: 'Logo', type: 'image' }, { key: 'name', label: 'Name', type: 'text', default: '' }], default: [{ name: 'Vogue' }, { name: 'Elle' }, { name: 'Forbes' }, { name: 'Wired' }] },
  ],
  Render: ({ id, props, ctx, style }) => (
    <SectionShell id={id} ctx={ctx} style={style}>
      <Container>
        <SectionHeading ctx={ctx} id={id} heading={props.heading} />
        <ul className="flex flex-wrap items-center justify-center gap-x-12 gap-y-6">
          {props.items.map((l, i) => (
            <li key={i} className="cos-muted">
              {l.image.path ? <Img image={{ ...l.image, alt: l.image.alt || l.name }} ctx={ctx} sizes="160px" className="h-8 w-auto object-contain opacity-70 grayscale" /> : <span className="text-xl font-semibold tracking-tight opacity-60">{l.name}</span>}
            </li>
          ))}
        </ul>
      </Container>
    </SectionShell>
  ),
});
