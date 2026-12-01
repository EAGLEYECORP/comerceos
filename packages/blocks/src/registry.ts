import { collectionList, featuredProduct, productGrid } from './blocks/commerce';
import { faq, features, gallery, imageWithText, pricing, richText, stats, video } from './blocks/content';
import { contactForm, newsletter } from './blocks/forms';
import { announcement, ctaBanner, heroCentered, heroImage, heroSplit } from './blocks/hero';
import { logoCloud, testimonials } from './blocks/social';
import type { BlockDefinition } from './types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const BLOCKS: BlockDefinition<any>[] = [
  heroCentered, heroSplit, heroImage,
  productGrid, featuredProduct, collectionList,
  richText, imageWithText, features, faq, gallery, video, pricing,
  testimonials, logoCloud, stats,
  announcement, ctaBanner, newsletter, contactForm,
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const BLOCKS_BY_TYPE: Record<string, BlockDefinition<any>> = Object.fromEntries(BLOCKS.map((b) => [b.type, b]));
