import { COLUMNS, defineBlock, GRID, headingField } from '../define';
import { Container, cx, Editable, Img, Price, ProductCard, SectionHeading, SectionShell } from '../ui';

type ProductGrid = { heading: string; collection: string; limit: number; columns: '2' | '3' | '4'; viewAll: boolean };
export const productGrid = defineBlock<ProductGrid>({
  type: 'product-grid',
  name: 'Product grid',
  category: 'Products',
  description: 'Products from a collection, or your newest products.',
  fields: [
    headingField('Bestsellers'),
    { key: 'collection', label: 'Collection', type: 'collection', default: '', allowAll: true, hint: 'Leave empty to show your newest products.' },
    { key: 'limit', label: 'Number of products', type: 'number', default: 8, min: 2, max: 24 },
    { key: 'columns', label: 'Columns on desktop', type: 'select', options: COLUMNS, default: '4' },
    { key: 'viewAll', label: 'Show “View all” link', type: 'boolean', default: true },
  ],
  data: (p) => ({ kind: 'products', collection: p.collection || null, limit: p.limit }),
  Render: ({ id, props, ctx, data, style }) => {
    const products = data.products ?? [];
    return (
      <SectionShell id={id} ctx={ctx} style={style}>
        <Container>
          <div className="mb-8 flex items-end justify-between gap-4">
            <Editable as="h2" ctx={ctx} sectionId={id} field="heading" value={props.heading} className="text-2xl font-semibold sm:text-3xl" />
            {props.viewAll && <a href={`/collections/${props.collection || 'all'}`} className="text-sm font-medium underline-offset-4 hover:underline">View all<span className="sr-only"> {props.heading || 'products'}</span></a>}
          </div>
          {products.length === 0 ? (
            ctx.mode === 'editor' ? <p className="cos-muted rounded-xl border border-dashed p-8 text-center text-sm">Products appear here once they’re active.</p> : null
          ) : (
            <div className={cx('grid grid-cols-2 gap-x-5 gap-y-10', GRID[props.columns])}>
              {products.map((p, i) => <ProductCard key={p.handle} product={p} ctx={ctx} priority={i < 2} />)}
            </div>
          )}
        </Container>
      </SectionShell>
    );
  },
});

type FeaturedProduct = { product: string; eyebrow: string; buttonLabel: string };
export const featuredProduct = defineBlock<FeaturedProduct>({
  type: 'featured-product',
  name: 'Featured product',
  category: 'Products',
  description: 'Spotlight one product with a big image.',
  fields: [
    { key: 'product', label: 'Product', type: 'product', default: '' },
    { key: 'eyebrow', label: 'Small text above', type: 'text', default: 'Featured', inline: true },
    { key: 'buttonLabel', label: 'Button text', type: 'text', default: 'View product' },
  ],
  data: (p) => (p.product ? { kind: 'product', handle: p.product } : { kind: 'products', collection: null, limit: 1 }),
  Render: ({ id, props, ctx, data, style }) => {
    const product = data.product ?? data.products?.[0] ?? null;
    if (!product) return ctx.mode === 'editor' ? <SectionShell id={id} ctx={ctx} style={style}><Container><p className="cos-muted text-center text-sm">Choose a product in the settings.</p></Container></SectionShell> : null;
    return (
      <SectionShell id={id} ctx={ctx} style={style}>
        <Container className="grid items-center gap-10 md:grid-cols-2 md:gap-16">
          <Img path={product.image} alt={product.image_alt ?? product.title} ctx={ctx} sizes="(min-width: 768px) 50vw, 100vw" className="cos-card aspect-square w-full" />
          <div>
            <Editable as="p" ctx={ctx} sectionId={id} field="eyebrow" value={props.eyebrow} className="cos-muted mb-3 text-sm font-semibold tracking-widest uppercase" />
            <h2 className="text-3xl font-semibold sm:text-4xl">{product.title}</h2>
            <Price product={product} ctx={ctx} className="mt-3 block text-xl" />
            <a href={`/products/${product.handle}`} className="cos-btn mt-8">{props.buttonLabel || 'View product'}</a>
          </div>
        </Container>
      </SectionShell>
    );
  },
});

type CollectionList = { heading: string; limit: number };
export const collectionList = defineBlock<CollectionList>({
  type: 'collection-list',
  name: 'Collections',
  category: 'Products',
  description: 'Tiles linking to your collections.',
  fields: [headingField('Shop by category'), { key: 'limit', label: 'Number of collections', type: 'number', default: 6, min: 2, max: 12 }],
  data: (p) => ({ kind: 'collections', limit: p.limit }),
  Render: ({ id, props, ctx, data, style }) => {
    const items = data.collections ?? [];
    return (
      <SectionShell id={id} ctx={ctx} style={style}>
        <Container>
          <SectionHeading ctx={ctx} id={id} heading={props.heading} align="left" />
          {items.length === 0 && ctx.mode === 'editor' && <p className="cos-muted rounded-xl border border-dashed p-8 text-center text-sm">Create collections in Products → Collections.</p>}
          <div className="grid grid-cols-2 gap-5 lg:grid-cols-3">
            {items.map((c) => (
              <a key={c.handle} href={`/collections/${c.handle}`} className="cos-card group relative block aspect-[4/3] no-underline">
                <Img path={c.image} alt="" ctx={ctx} sizes="(min-width: 1024px) 33vw, 50vw" className="size-full transition-transform duration-500 group-hover:scale-[1.03]" />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-4 text-lg font-semibold text-white">{c.title}</span>
              </a>
            ))}
          </div>
        </Container>
      </SectionShell>
    );
  },
});
