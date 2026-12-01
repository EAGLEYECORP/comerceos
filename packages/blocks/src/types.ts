import type { z } from 'zod';
import type { FieldDef } from './fields';

export type SectionStyle = { background: 'default' | 'surface' | 'primary'; padding: 'sm' | 'md' | 'lg' };
export type Section = { id: string; type: string; props: Record<string, unknown>; style?: SectionStyle };
export type PageContent = { version: 1; sections: Section[] };

export type ProductSummary = {
  handle: string;
  title: string;
  min_price: number | null;
  max_price: number | null;
  compare_at_price: number | null;
  currency: string | null;
  image: string | null;
  image_alt: string | null;
  available: boolean;
};
export type CollectionSummary = { handle: string; title: string; image: string | null };

export type DataRequest =
  | { kind: 'products'; collection: string | null; limit: number }
  | { kind: 'collections'; limit: number }
  | { kind: 'product'; handle: string };

export type BlockData = { products?: ProductSummary[]; collections?: CollectionSummary[]; product?: ProductSummary | null };

/** Where block data comes from: storefront RPCs (live) or the workspace catalog (editor preview). */
export interface DataSource {
  products(collection: string | null, limit: number): Promise<ProductSummary[]>;
  collections(limit: number): Promise<CollectionSummary[]>;
  product(handle: string): Promise<ProductSummary | null>;
}

export type RenderContext = {
  mode: 'live' | 'editor';
  mediaUrl: (path: string | null | undefined) => string | null;
  currency: string;
  locale: string;
  /** Only in the editor: section currently selected. */
  selectedId?: string | null;
};

export type BlockCategory = 'Hero' | 'Products' | 'Content' | 'Social proof' | 'Engagement';

export type BlockRenderProps<P> = { id: string; props: P; data: BlockData; ctx: RenderContext; style?: SectionStyle };

export interface BlockDefinition<P = Record<string, unknown>> {
  type: string;
  name: string;
  category: BlockCategory;
  description: string;
  fields: readonly FieldDef[];
  schema: z.ZodType<P>;
  defaults: P;
  /** Default section style when inserted. */
  style?: Partial<SectionStyle>;
  data?: (props: P) => DataRequest | null;
  Render: (p: BlockRenderProps<P>) => React.ReactNode;
}
