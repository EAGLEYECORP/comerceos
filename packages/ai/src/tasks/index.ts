import type { TaskDefinition } from '../types';
import { imageAltText, productBullets, productContent, productDescription, productSeo, productTitle } from './product';

export * from './product';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const TASKS: Record<string, TaskDefinition<any, any>> = Object.fromEntries(
  [productContent, productTitle, productDescription, productBullets, productSeo, imageAltText].map((t) => [t.id, t]),
);
