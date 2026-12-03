import { type Theme, themeSchema } from '@commerceos/blocks';
import { z } from 'zod';
import type { FamilyId } from './niches';

export const directionSchema = z.object({
  id: z.string().max(40),
  name: z.string().max(60),
  tagline: z.string().max(120),
  theme: themeSchema,
  voice: z.object({ tone: z.string().max(300), audience: z.string().max(300) }),
  source: z.enum(['ai', 'preset']),
});
export type Direction = z.infer<typeof directionSchema> & { theme: Theme };

export const briefSchema = z.object({
  businessName: z.string().trim().min(2).max(80),
  niche: z.string().trim().min(2).max(80),          // niche id or free text
  nicheLabel: z.string().trim().max(80),
  description: z.string().trim().max(600).default(''),
  businessType: z.enum(['ecommerce', 'services', 'hybrid']),
  country: z.string().length(2).nullable(),
  currency: z.string().length(3),
  language: z.string().min(2).max(5),
  subdomain: z.string().min(3).max(40),
  direction: directionSchema.nullable(),
  sampleProducts: z.boolean(),
  legalName: z.string().max(200).optional(),
  contactEmail: z.string().max(254).optional(),
});
export type Brief = z.infer<typeof briefSchema> & { family?: FamilyId };
