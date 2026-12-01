import { defineBlock, headingField, subheadingField } from '../define';
import { Container, Editable, Paragraphs, SectionShell } from '../ui';
import { StorefrontForm } from './storefront-form';

type Newsletter = { heading: string; subheading: string; buttonLabel: string; success: string };
export const newsletter = defineBlock<Newsletter>({
  type: 'newsletter',
  name: 'Newsletter signup',
  category: 'Engagement',
  description: 'Collect emails; sign-ups appear in Customers as leads.',
  style: { background: 'surface' },
  fields: [
    headingField('Join our newsletter'),
    subheadingField('New arrivals, offers and stories. No spam.'),
    { key: 'buttonLabel', label: 'Button text', type: 'text', default: 'Subscribe' },
    { key: 'success', label: 'Thank-you message', type: 'text', default: 'Thanks! You’re on the list.' },
  ],
  Render: ({ id, props, ctx, style }) => (
    <SectionShell id={id} ctx={ctx} style={style}>
      <Container narrow className="text-center">
        <Editable as="h2" ctx={ctx} sectionId={id} field="heading" value={props.heading} className="text-3xl font-semibold" />
        <Editable as="p" ctx={ctx} sectionId={id} field="subheading" value={props.subheading} className="cos-muted mt-3 text-lg" />
        <StorefrontForm form="newsletter" layout="inline" buttonLabel={props.buttonLabel} success={props.success} disabled={ctx.mode === 'editor'} />
      </Container>
    </SectionShell>
  ),
});

type Contact = { heading: string; subheading: string; details: string; buttonLabel: string; success: string };
export const contactForm = defineBlock<Contact>({
  type: 'contact-form',
  name: 'Contact form',
  category: 'Engagement',
  description: 'Let visitors message you; messages appear in Customers.',
  fields: [
    headingField('Get in touch'),
    subheadingField('We usually reply within one business day.'),
    { key: 'details', label: 'Contact details', type: 'textarea', rows: 4, default: 'hello@yourstore.com\n\nMon–Fri, 9am–6pm' },
    { key: 'buttonLabel', label: 'Button text', type: 'text', default: 'Send message' },
    { key: 'success', label: 'Thank-you message', type: 'text', default: 'Thanks! We’ll get back to you soon.' },
  ],
  Render: ({ id, props, ctx, style }) => (
    <SectionShell id={id} ctx={ctx} style={style}>
      <Container className="grid gap-12 md:grid-cols-[1fr_1.3fr]">
        <div>
          <Editable as="h2" ctx={ctx} sectionId={id} field="heading" value={props.heading} className="text-3xl font-semibold" />
          <Editable as="p" ctx={ctx} sectionId={id} field="subheading" value={props.subheading} className="cos-muted mt-3 text-lg" />
          <Paragraphs text={props.details} className="mt-6" />
        </div>
        <StorefrontForm form="contact" layout="stacked" buttonLabel={props.buttonLabel} success={props.success} disabled={ctx.mode === 'editor'} />
      </Container>
    </SectionShell>
  ),
});
