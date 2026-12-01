import { formatMoney } from '@commerceos/commerce';
import type { ImageValue, LinkValue } from './fields';
import type { ProductSummary, RenderContext, SectionStyle } from './types';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export function Container({ children, className, narrow }: { children: React.ReactNode; className?: string; narrow?: boolean }) {
  return <div className={cx('mx-auto w-full px-5 sm:px-8', narrow ? 'max-w-3xl' : 'max-w-6xl', className)}>{children}</div>;
}

export function SectionShell({ id, style, children, className, ctx }: { id: string; style?: SectionStyle; children: React.ReactNode; className?: string; ctx: RenderContext }) {
  return (
    <section
      data-cos-section={id}
      data-selected={ctx.mode === 'editor' && ctx.selectedId === id ? 'true' : undefined}
      data-bg={style?.background ?? 'default'}
      data-pad={style?.padding ?? 'md'}
      className={cx('cos-section', className)}
    >
      {children}
    </section>
  );
}

/** Text that can be edited in place in the editor (double-click). Plain text only. */
export function Editable({
  as: Tag = 'span',
  ctx,
  sectionId,
  field,
  value,
  className,
}: {
  as?: 'h1' | 'h2' | 'h3' | 'p' | 'span' | 'div';
  ctx: RenderContext;
  sectionId: string;
  field: string;
  value: string;
  className?: string;
}) {
  if (!value && ctx.mode === 'live') return null;
  return (
    <Tag className={className} {...(ctx.mode === 'editor' ? { 'data-cos-field': field, 'data-cos-owner': sectionId } : {})}>
      {value || (ctx.mode === 'editor' ? <span style={{ opacity: 0.4 }}>Add text</span> : null)}
    </Tag>
  );
}

export function Cta({ link, variant = 'primary', className }: { link: LinkValue; variant?: 'primary' | 'secondary' | 'solid'; className?: string }) {
  if (!link.label || !link.href) return null;
  const external = /^https?:\/\//i.test(link.href);
  return (
    <a href={link.href} data-variant={variant} className={cx('cos-btn', className)} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
      {link.label}
    </a>
  );
}

export function Img({
  image,
  path,
  alt,
  ctx,
  className,
  sizes = '100vw',
  priority,
}: {
  image?: ImageValue;
  path?: string | null;
  alt?: string | null;
  ctx: RenderContext;
  className?: string;
  sizes?: string;
  priority?: boolean;
}) {
  const src = ctx.mediaUrl(image?.path ?? path);
  if (!src) return <div className={cx('cos-placeholder', className)} role="presentation" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- storefront images are pre-optimised WebP from storage
    <img
      src={src}
      alt={image?.alt ?? alt ?? ''}
      sizes={sizes}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      {...(priority ? { fetchPriority: 'high' as const } : {})}
      className={cx('object-cover', className)}
    />
  );
}

export function Price({ product, ctx, className }: { product: Pick<ProductSummary, 'min_price' | 'max_price' | 'compare_at_price' | 'currency'>; ctx: RenderContext; className?: string }) {
  if (product.min_price == null) return null;
  const cur = product.currency ?? ctx.currency;
  const fmt = (v: number) => formatMoney(v, cur, ctx.locale);
  const ranged = product.max_price != null && product.max_price !== product.min_price;
  return (
    <span className={cx('tabular-nums', className)}>
      {ranged ? `From ${fmt(product.min_price)}` : fmt(product.min_price)}
      {product.compare_at_price != null && product.compare_at_price > product.min_price && (
        <s className="cos-muted ml-2 text-[0.9em]">{fmt(product.compare_at_price)}</s>
      )}
    </span>
  );
}

export function ProductCard({ product, ctx, priority, headingLevel = 3 }: { product: ProductSummary; ctx: RenderContext; priority?: boolean; headingLevel?: 2 | 3 }) {
  const H = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <a href={`/products/${product.handle}`} className="group block no-underline">
      <div className="cos-card cos-surface relative aspect-square">
        <Img path={product.image} alt={product.image_alt ?? product.title} ctx={ctx} sizes="(min-width: 1024px) 25vw, 50vw" className="size-full transition-transform duration-500 group-hover:scale-[1.03]" priority={priority} />
        {!product.available && <span className="absolute top-3 left-3 rounded-full bg-black/70 px-2.5 py-1 text-xs font-medium text-white">Sold out</span>}
        {product.available && product.compare_at_price != null && (product.min_price ?? 0) < product.compare_at_price && (
          <span className="absolute top-3 left-3 rounded-full px-2.5 py-1 text-xs font-medium" style={{ background: 'var(--c-primary)', color: 'var(--c-primary-text)' }}>Sale</span>
        )}
      </div>
      <H className="mt-3 text-[0.95rem] font-medium">{product.title}</H>
      <Price product={product} ctx={ctx} className="cos-muted text-sm" />
    </a>
  );
}

export function SectionHeading({ ctx, id, heading, subheading, align = 'center' }: { ctx: RenderContext; id: string; heading: string; subheading?: string; align?: 'left' | 'center' }) {
  if (!heading && !subheading && ctx.mode === 'live') return null;
  return (
    <div className={cx('mb-10 max-w-2xl', align === 'center' && 'mx-auto text-center')}>
      <Editable as="h2" ctx={ctx} sectionId={id} field="heading" value={heading} className="text-3xl font-semibold sm:text-4xl" />
      {subheading !== undefined && <Editable as="p" ctx={ctx} sectionId={id} field="subheading" value={subheading} className="cos-muted mt-3 text-lg" />}
    </div>
  );
}

/** Paragraphs from plain text (blank line = new paragraph). Never renders HTML. */
export function Paragraphs({ text, className }: { text: string; className?: string }) {
  const parts = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return <div className={cx('cos-prose', className)}>{parts.map((p, i) => <p key={i}>{p}</p>)}</div>;
}
