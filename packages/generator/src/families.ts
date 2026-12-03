import { newSection, type PageContent, type Section, type SectionStyle } from '@commerceos/blocks';
import type { FamilyId } from './niches';

export type PageKey = 'home' | 'about' | 'contact' | 'services';
export type PagePlan = { key: PageKey; title: string; path: string; purpose: string; sections: Section[]; seoTitle?: string };

export type ProductSeed = {
  title: string;
  description: string;
  bullets: string[];
  price: number; // major units, e.g. 29 → 29.00 in the store currency
  productType: string;
  tags: string[];
  kind?: 'physical' | 'service' | 'digital';
};

type SectionSpec = [type: string, props?: Record<string, unknown>, style?: Partial<SectionStyle>];

export type Family = {
  id: FamilyId;
  label: string;
  presets: [string, string, string];          // theme preset ids offered as "looks" without AI
  tagline: string;
  tone: string;
  home: SectionSpec[];
  about: SectionSpec[];
  services?: SectionSpec[];
  contact: SectionSpec[];
  products: ProductSeed[];
};

const cta = (label: string, href: string) => ({ label, href });

export const FAMILIES: Record<FamilyId, Family> = {
  fashion: {
    id: 'fashion',
    label: 'Fashion & accessories',
    presets: ['minimal', 'elegant', 'bold'],
    tagline: 'Pieces made to be worn, again and again.',
    tone: 'Confident and modern, short sentences, a little playful, never pushy.',
    home: [
      ['announcement', { text: 'New season pieces just landed' }],
      ['hero-split', { heading: 'Wear what feels like you', subheading: 'Considered essentials and statement pieces, made in small runs.', cta: cta('Shop the collection', '/collections/all') }],
      ['product-grid', { heading: 'New arrivals', limit: 8 }],
      ['image-with-text', { heading: 'Made to last', body: 'We choose fabrics that soften with time and cuts that work season after season.' }],
      ['features', { heading: 'Shopping with us' }],
      ['testimonials', { heading: 'What our customers say' }],
      ['newsletter', { heading: 'Be first to see new drops' }],
    ],
    about: [['rich-text', { heading: 'Our story' }], ['image-with-text', { heading: 'How we make it', cta: cta('Shop the collection', '/collections/all') }]],
    contact: [['contact-form'], ['faq']],
    products: [
      { title: 'Organic Cotton Tee', description: 'A relaxed everyday tee in heavyweight organic cotton that keeps its shape wash after wash.', bullets: ['Heavyweight organic cotton', 'Relaxed, boxy fit', 'Pre-shrunk'], price: 29, productType: 'T-shirts', tags: ['essentials'] },
      { title: 'Linen Overshirt', description: 'A lightweight linen layer that works open over a tee or buttoned up on its own.', bullets: ['100% European linen', 'Two chest pockets', 'Softens with every wash'], price: 79, productType: 'Shirts', tags: ['summer'] },
      { title: 'Wide-Leg Trousers', description: 'High-waisted trousers with a fluid drape and an easy, all-day fit.', bullets: ['Fluid drape', 'Side pockets', 'Elasticated back waist'], price: 89, productType: 'Trousers', tags: ['essentials'] },
      { title: 'Merino Crew Knit', description: 'A fine-gauge merino sweater that is warm without the bulk.', bullets: ['Fine merino wool', 'Breathable and warm', 'Ribbed cuffs and hem'], price: 99, productType: 'Knitwear', tags: ['winter'] },
      { title: 'Canvas Tote Bag', description: 'A sturdy canvas tote with an inside pocket, sized for laptops and market runs alike.', bullets: ['Heavy cotton canvas', 'Inside zip pocket', 'Fits a 15" laptop'], price: 39, productType: 'Bags', tags: ['accessories'] },
      { title: 'Recycled Wool Scarf', description: 'A soft, generous scarf woven from recycled wool.', bullets: ['Recycled wool blend', 'Generous length', 'Fringed ends'], price: 49, productType: 'Accessories', tags: ['winter', 'accessories'] },
    ],
  },
  beauty: {
    id: 'beauty',
    label: 'Beauty & personal care',
    presets: ['elegant', 'fresh', 'minimal'],
    tagline: 'Skincare that keeps it simple.',
    tone: 'Calm, precise and reassuring. Explain ingredients plainly; no miracle claims.',
    home: [
      ['hero-centered', { eyebrow: 'Clean, simple, effective', heading: 'Your daily ritual, simplified', subheading: 'Thoughtfully formulated essentials for every skin type.', primary: cta('Shop now', '/collections/all'), secondary: cta('Our ingredients', '/about') }, { background: 'surface', padding: 'lg' }],
      ['product-grid', { heading: 'Bestsellers', limit: 4 }],
      ['features', { heading: 'What goes in, and what never does' }],
      ['image-with-text', { heading: 'Formulated with care', body: 'Every formula is tested on real skin, made in small batches and packed in recyclable materials.' }],
      ['testimonials', { heading: 'Loved by our customers' }],
      ['faq', { heading: 'Questions, answered' }],
      ['newsletter', { heading: 'Get skincare tips and early access' }],
    ],
    about: [['rich-text', { heading: 'Why we started' }], ['image-with-text', { heading: 'Our approach to ingredients', cta: cta('Shop the range', '/collections/all') }]],
    contact: [['contact-form'], ['faq']],
    products: [
      { title: 'Gentle Foaming Cleanser', description: 'A low-foam cleanser that removes the day without leaving skin tight.', bullets: ['For all skin types', 'Fragrance-free', '150 ml'], price: 22, productType: 'Cleansers', tags: ['daily'] },
      { title: 'Hydrating Face Serum', description: 'A lightweight serum that layers easily under moisturiser.', bullets: ['Lightweight texture', 'Use morning and night', '30 ml'], price: 34, productType: 'Serums', tags: ['bestseller'] },
      { title: 'Daily Moisturiser', description: 'A soft, fast-absorbing cream for everyday hydration.', bullets: ['Non-greasy finish', 'Suitable under makeup', '50 ml'], price: 29, productType: 'Moisturisers', tags: ['daily'] },
      { title: 'Nourishing Lip Balm', description: 'A rich balm for dry lips, in a pocket-friendly tin.', bullets: ['Plant-based butters', 'Unscented', '15 ml tin'], price: 9, productType: 'Lip care', tags: ['gift'] },
      { title: 'Body Oil', description: 'A silky dry oil for body and hair that sinks in quickly.', bullets: ['Dry-touch finish', 'For body and hair ends', '100 ml'], price: 32, productType: 'Body care', tags: ['bestseller'] },
      { title: 'Travel Discovery Set', description: 'Four travel sizes to try the range or take on the road.', bullets: ['Four travel sizes', 'Flight-friendly', 'Recyclable pouch'], price: 39, productType: 'Sets', tags: ['gift'] },
    ],
  },
  home: {
    id: 'home',
    label: 'Home & living',
    presets: ['elegant', 'classic', 'fresh'],
    tagline: 'Objects for a home that feels like yours.',
    tone: 'Warm and considered. Describe materials, texture and how things are made.',
    home: [
      ['hero-image', { heading: 'Make yourself at home', subheading: 'Handpicked pieces for slower, softer living.', cta: cta('Shop the collection', '/collections/all') }],
      ['collection-list', { heading: 'Shop by room' }],
      ['product-grid', { heading: 'New in', limit: 8 }],
      ['image-with-text', { heading: 'Made by hand', body: 'We work with small workshops and makers who care about every detail.', side: 'right' }],
      ['testimonials', { heading: 'From happy homes' }],
      ['newsletter', { heading: 'Ideas for your home, monthly' }],
    ],
    about: [['rich-text', { heading: 'Our story' }], ['image-with-text', { heading: 'The makers we work with', cta: cta('Explore the collection', '/collections/all') }]],
    contact: [['contact-form'], ['faq']],
    products: [
      { title: 'Stoneware Mug', description: 'A hand-glazed mug with a comfortable handle and a satisfying weight.', bullets: ['Hand-glazed stoneware', '350 ml', 'Dishwasher safe'], price: 24, productType: 'Tableware', tags: ['kitchen'] },
      { title: 'Linen Cushion Cover', description: 'A washed linen cover with a soft, lived-in texture.', bullets: ['Washed linen', '50 × 50 cm', 'Hidden zip'], price: 35, productType: 'Textiles', tags: ['living room'] },
      { title: 'Soy Wax Candle', description: 'A hand-poured candle with a clean, even burn.', bullets: ['Natural soy wax', 'Cotton wick', 'About 40 hours burn time'], price: 28, productType: 'Candles', tags: ['gift'] },
      { title: 'Woven Storage Basket', description: 'A sturdy woven basket for blankets, toys or plants.', bullets: ['Natural seagrass', 'Two carry handles', 'Medium size'], price: 45, productType: 'Storage', tags: ['living room'] },
      { title: 'Ceramic Bud Vase', description: 'A small vase for a single stem or a few dried flowers.', bullets: ['Glazed ceramic', '15 cm tall', 'Each one slightly unique'], price: 22, productType: 'Decor', tags: ['gift'] },
      { title: 'Cotton Throw Blanket', description: 'A soft woven throw for sofa evenings and cool mornings.', bullets: ['Woven cotton', '130 × 170 cm', 'Machine washable'], price: 69, productType: 'Textiles', tags: ['bedroom'] },
    ],
  },
  food: {
    id: 'food',
    label: 'Food & drink',
    presets: ['bold', 'elegant', 'fresh'],
    tagline: 'Good food, made with care.',
    tone: 'Generous and sensory. Talk about taste, origin and how things are made.',
    home: [
      ['announcement', { text: 'Freshly made this week' }],
      ['hero-split', { heading: 'Made fresh, made with care', subheading: 'Small-batch favourites from our kitchen to your table.', cta: cta('Shop now', '/collections/all') }],
      ['product-grid', { heading: 'Our favourites', limit: 8 }],
      ['features', { heading: 'Why it tastes better' }],
      ['image-with-text', { heading: 'From source to table', body: 'We work directly with growers and producers we know, and make everything in small batches.' }],
      ['testimonials', { heading: 'What people are saying' }],
      ['newsletter', { heading: 'Recipes and new flavours in your inbox' }],
    ],
    about: [['rich-text', { heading: 'Our story' }], ['image-with-text', { heading: 'Where our ingredients come from', cta: cta('Taste the range', '/collections/all') }]],
    contact: [['contact-form'], ['faq']],
    products: [
      { title: 'House Blend Coffee Beans', description: 'A balanced, chocolatey blend for espresso and filter.', bullets: ['Whole beans', 'Notes of cocoa and caramel', '250 g'], price: 14, productType: 'Coffee', tags: ['bestseller'] },
      { title: 'Loose Leaf Green Tea', description: 'A fresh, grassy green tea for everyday brewing.', bullets: ['Loose leaf', 'Brew at 80°C', '100 g'], price: 12, productType: 'Tea', tags: ['tea'] },
      { title: 'Wildflower Honey', description: 'Raw, unblended honey with a floral, golden taste.', bullets: ['Raw and unfiltered', 'Single origin', '350 g jar'], price: 11, productType: 'Pantry', tags: ['pantry'] },
      { title: 'Dark Chocolate Bar', description: 'A smooth 70% dark chocolate with a clean finish.', bullets: ['70% cocoa', 'Single origin', '80 g'], price: 6, productType: 'Chocolate', tags: ['gift'] },
      { title: 'Spice Collection', description: 'Six everyday spices in refillable tins.', bullets: ['Six spices', 'Refillable tins', 'Freshly ground'], price: 29, productType: 'Pantry', tags: ['gift'] },
      { title: 'Gift Box', description: 'A curated box of our favourites, wrapped and ready to give.', bullets: ['Five favourites', 'Gift wrapped', 'Add a personal note'], price: 45, productType: 'Gifts', tags: ['gift'] },
    ],
  },
  wellness: {
    id: 'wellness',
    label: 'Fitness & wellness',
    presets: ['fresh', 'bold', 'minimal'],
    tagline: 'Feel good, every day.',
    tone: 'Encouraging and practical. Motivate without hype or health claims.',
    home: [
      ['hero-centered', { eyebrow: 'Move. Rest. Repeat.', heading: 'Gear for your everyday routine', subheading: 'Simple, well-made essentials that help you keep going.', primary: cta('Shop now', '/collections/all'), secondary: cta('About us', '/about') }, { background: 'surface', padding: 'lg' }],
      ['product-grid', { heading: 'Most popular', limit: 8 }],
      ['features', { heading: 'Why people train with us' }],
      ['image-with-text', { heading: 'Built for real life', body: 'Designed with coaches and tested in real sessions, not just in the lab.' }],
      ['testimonials', { heading: 'From our community' }],
      ['newsletter', { heading: 'Training tips, every week' }],
    ],
    about: [['rich-text', { heading: 'Why we exist' }], ['image-with-text', { heading: 'How we design', cta: cta('Shop the range', '/collections/all') }]],
    contact: [['contact-form'], ['faq']],
    products: [
      { title: 'Non-Slip Yoga Mat', description: 'A cushioned mat with a grippy surface that stays put.', bullets: ['6 mm cushioning', 'Non-slip surface', 'Carry strap included'], price: 49, productType: 'Yoga', tags: ['yoga'] },
      { title: 'Resistance Band Set', description: 'Five bands from light to heavy for training anywhere.', bullets: ['Five resistance levels', 'Latex-free', 'Storage pouch'], price: 25, productType: 'Training', tags: ['home workout'] },
      { title: 'Insulated Water Bottle', description: 'Keeps drinks cold through long sessions.', bullets: ['Double-wall insulated', '750 ml', 'Leak-proof lid'], price: 29, productType: 'Accessories', tags: ['essentials'] },
      { title: 'Foam Roller', description: 'A firm roller for warm-ups and recovery.', bullets: ['Medium-firm density', '33 cm long', 'Lightweight'], price: 27, productType: 'Recovery', tags: ['recovery'] },
      { title: 'Training Shorts', description: 'Lightweight shorts with a built-in liner and zip pocket.', bullets: ['Quick-dry fabric', 'Zip pocket', 'Built-in liner'], price: 39, productType: 'Apparel', tags: ['apparel'] },
      { title: 'Adjustable Dumbbell Pair', description: 'Compact dumbbells that adjust in seconds.', bullets: ['Quick-change weights', 'Compact storage', 'Sold as a pair'], price: 149, productType: 'Weights', tags: ['home workout'] },
    ],
  },
  services: {
    id: 'services',
    label: 'Services',
    presets: ['classic', 'minimal', 'midnight'],
    tagline: 'Expert help, when you need it.',
    tone: 'Professional, clear and approachable. Focus on outcomes and how working together goes.',
    home: [
      ['hero-split', { heading: 'Expert help, without the hassle', subheading: 'Tell us what you need and we’ll take it from there.', cta: cta('Get in touch', '/contact') }],
      ['features', { heading: 'How we can help', columns: '3' }],
      ['testimonials', { heading: 'What clients say' }],
      ['pricing', { heading: 'Simple, transparent pricing' }],
      ['faq', { heading: 'Common questions' }],
      ['cta-banner', { heading: 'Ready to get started?', subheading: 'Book a free introductory call.', cta: cta('Contact us', '/contact') }],
    ],
    about: [['rich-text', { heading: 'About us' }], ['image-with-text', { heading: 'How we work', cta: cta('Get in touch', '/contact') }]],
    services: [['features', { heading: 'Our services', columns: '2' }], ['pricing', { heading: 'Packages' }], ['cta-banner', { heading: 'Not sure what you need?', cta: cta('Ask us', '/contact') }]],
    contact: [['contact-form', { heading: 'Book a call', subheading: 'Tell us a little about your project and we’ll reply within one business day.' }], ['faq']],
    products: [
      { title: 'Discovery Session', description: 'A 45-minute session to understand your needs and agree on a plan.', bullets: ['45 minutes', 'Online or by phone', 'Written next steps'], price: 45, productType: 'Consultation', tags: ['consultation'], kind: 'service' },
      { title: 'One-Hour Session', description: 'A focused one-hour working session on your project.', bullets: ['60 minutes', 'Written summary afterwards', 'Online or in person'], price: 90, productType: 'Session', tags: ['session'], kind: 'service' },
      { title: 'Monthly Package', description: 'Ongoing support with a set number of hours each month.', bullets: ['Eight hours per month', 'Priority replies', 'Monthly review'], price: 600, productType: 'Package', tags: ['package'], kind: 'service' },
    ],
  },
  general: {
    id: 'general',
    label: 'General store',
    presets: ['classic', 'fresh', 'bold'],
    tagline: 'Things we love, chosen with care.',
    tone: 'Friendly, clear and helpful. Specific over generic.',
    home: [
      ['announcement'],
      ['hero-centered', {}, { background: 'surface', padding: 'lg' }],
      ['product-grid', { heading: 'Bestsellers', limit: 8 }],
      ['features'],
      ['image-with-text'],
      ['testimonials'],
      ['newsletter'],
    ],
    about: [['rich-text', { heading: 'Our story' }], ['image-with-text', { heading: 'What we believe', cta: cta('Shop now', '/collections/all') }]],
    contact: [['contact-form'], ['faq']],
    products: [
      { title: 'Everyday Essential', description: 'Our most popular product, made to be used every day.', bullets: ['Durable materials', 'Easy to care for', 'Thoughtful design'], price: 25, productType: 'Essentials', tags: ['bestseller'] },
      { title: 'Gift Card', description: 'Let them choose. Delivered by email.', bullets: ['Delivered by email', 'No expiry', 'Any amount'], price: 25, productType: 'Gift cards', tags: ['gift'], kind: 'digital' },
      { title: 'Starter Bundle', description: 'A bundle of our favourites to get started.', bullets: ['Three favourites', 'Great value', 'Ready to gift'], price: 49, productType: 'Bundles', tags: ['gift'] },
      { title: 'Limited Edition', description: 'A small run, available while stocks last.', bullets: ['Small batch', 'Numbered', 'While stocks last'], price: 39, productType: 'Limited', tags: ['new'] },
    ],
  },
};

export function buildSection([type, props, style]: SectionSpec, id?: string): Section {
  const s = newSection(type, id);
  return { ...s, props: { ...s.props, ...props }, style: { ...s.style!, ...style } as SectionStyle };
}

// Stable ids (home-1, home-2…) keep plans deterministic across job restarts and make AI output keys readable.
const content = (specs: SectionSpec[], key: PageKey): PageContent => ({ version: 1, sections: specs.map((spec, i) => buildSection(spec, `${key}-${i + 1}`)) });

/** The pages a generated site starts with, before AI fills in the copy. */
const TITLES: Record<string, Record<PageKey, string>> = {
  en: { home: 'Home', about: 'About', services: 'Services', contact: 'Contact' },
  fr: { home: 'Accueil', about: 'À propos', services: 'Services', contact: 'Contact' },
  es: { home: 'Inicio', about: 'Nosotros', services: 'Servicios', contact: 'Contacto' },
  de: { home: 'Start', about: 'Über uns', services: 'Leistungen', contact: 'Kontakt' },
};

export function planPages(family: Family, language = 'en'): PagePlan[] {
  const t = TITLES[language.slice(0, 2).toLowerCase()] ?? TITLES.en!;
  const pages: PagePlan[] = [
    { key: 'home', title: t.home, path: '/', purpose: 'Home page: introduce the business and drive visitors to shop or get in touch.', sections: content(family.home, 'home').sections },
    { key: 'about', title: t.about, path: '/about', purpose: 'About page: the story behind the business, values and how things are made.', sections: content(family.about, 'about').sections },
  ];
  if (family.services) pages.push({ key: 'services', title: t.services, path: '/services', purpose: 'Services page: what the business offers and how working together goes.', sections: content(family.services, 'services').sections });
  pages.push({ key: 'contact', title: t.contact, path: '/contact', purpose: 'Contact page: how to reach the business, plus answers to common questions.', sections: content(family.contact, 'contact').sections });
  return pages;
}
