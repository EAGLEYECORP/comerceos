import { newSection, type PageContent, type Section } from '@commerceos/blocks';

/** Starter pages for a new site (the AI generator replaces these in Sprint 4). */
export function starterPages(businessType: string): { kind: string; title: string; path: string; content: PageContent; seo: Record<string, string> }[] {
  const s = (type: string, props: Record<string, unknown> = {}, style?: Section['style']): Section => {
    const sec = newSection(type);
    return { ...sec, props: { ...sec.props, ...props }, style: style ?? sec.style };
  };
  const services = businessType === 'services';
  const home: Section[] = services
    ? [
        s('hero-centered', { eyebrow: 'Welcome', heading: 'Expert help, when you need it', subheading: 'Tell us what you need and we’ll take it from there.', primary: { label: 'Get in touch', href: '/contact' }, secondary: { label: 'About us', href: '/about' } }),
        s('features', { heading: 'How we help' }),
        s('pricing'),
        s('testimonials'),
        s('faq'),
        s('cta-banner', { heading: 'Ready to start?', cta: { label: 'Contact us', href: '/contact' } }),
      ]
    : [
        s('announcement'),
        s('hero-centered'),
        s('product-grid', { heading: 'Bestsellers', limit: 8 }),
        s('features'),
        s('image-with-text'),
        s('testimonials'),
        s('newsletter'),
      ];
  return [
    { kind: 'home', title: 'Home', path: '/', content: { version: 1, sections: home }, seo: {} },
    { kind: 'about', title: 'About', path: '/about', content: { version: 1, sections: [s('rich-text', { heading: 'Our story' }), s('image-with-text', { heading: 'What we believe' }), s('stats')] }, seo: { title: 'About us' } },
    { kind: 'contact', title: 'Contact', path: '/contact', content: { version: 1, sections: [s('contact-form'), s('faq')] }, seo: { title: 'Contact us' } },
  ];
}
