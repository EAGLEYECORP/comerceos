import { Container, Img, ProductCard } from '@commerceos/blocks';
import { sanitizeDescription, toMajorString } from '@commerceos/commerce';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { absoluteUrl, getSite, renderCtx } from '@/lib/site';
import { getProduct, listProducts, mediaUrl } from '@/lib/storefront-api';
import { VariantPicker } from './variant-picker';

type Props = { params: Promise<{ siteId: string; handle: string }> };

async function load(props: Props) {
  const { siteId, handle } = await props.params;
  if (!/^[a-z0-9-]{1,100}$/.test(handle)) notFound();
  const [site, product] = await Promise.all([getSite(siteId), getProduct(siteId, handle)]);
  if (!product || product.variants.length === 0) notFound();
  return { site, product };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { site, product } = await load(props);
  const fromHtml = product.description_html?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 155);
  const description = product.seo?.meta_description || fromHtml || (product.bullets?.length ? product.bullets.join('. ').slice(0, 155) : `${product.title}, available at ${site.name}.`);
  const image = mediaUrl(product.media[0]?.path);
  return {
    title: product.seo?.meta_title || product.title,
    description,
    alternates: { canonical: absoluteUrl(site, `/products/${product.handle}`) },
    openGraph: { title: product.seo?.meta_title || product.title, description, type: 'website', images: image ? [{ url: image }] : undefined },
  };
}

export default async function ProductPage(props: Props) {
  const { site, product } = await load(props);
  const ctx = renderCtx(site);
  const related = ((await listProducts(site.id, { limit: 5 })) ?? []).filter((p) => p.handle !== product.handle).slice(0, 4);
  const description = product.description_html ? sanitizeDescription(product.description_html) : '';
  const prices = product.variants.map((v) => v.price);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    description: description.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || undefined,
    image: product.media.map((m) => mediaUrl(m.path)).filter(Boolean),
    sku: product.id,
    offers: {
      '@type': 'AggregateOffer',
      priceCurrency: product.variants[0]!.currency,
      lowPrice: toMajorString(Math.min(...prices), product.variants[0]!.currency),
      highPrice: toMajorString(Math.max(...prices), product.variants[0]!.currency),
      offerCount: product.variants.length,
      availability: product.variants.some((v) => v.available) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: absoluteUrl(site, `/products/${product.handle}`),
    },
  };

  return (
    <>
      <Container className="py-10 sm:py-14">
        <nav aria-label="Breadcrumb" className="cos-muted mb-6 text-sm"><a href="/" className="no-underline hover:underline">Home</a> / <a href="/collections/all" className="no-underline hover:underline">Shop</a> / <span>{product.title}</span></nav>
        <div className="grid gap-10 md:grid-cols-2 md:gap-14">
          <div className="grid gap-3">
            {product.media.length === 0 && <div className="cos-card cos-placeholder aspect-square" />}
            {product.media.map((m, i) => (
              <Img key={m.path} path={m.path} alt={m.alt ?? product.title} ctx={ctx} priority={i === 0} sizes="(min-width: 768px) 50vw, 100vw" className="cos-card aspect-square w-full" />
            ))}
          </div>
          <div className="md:sticky md:top-24 md:self-start">
            <h1 className="text-3xl font-semibold sm:text-4xl">{product.title}</h1>
            <VariantPicker options={product.options ?? []} variants={product.variants} locale={site.locale} />
            {product.bullets?.length > 0 && (
              <ul className="mt-8 grid gap-2">{product.bullets.map((b) => <li key={b} className="flex gap-2"><span aria-hidden style={{ color: 'var(--c-primary)' }}>✓</span>{b}</li>)}</ul>
            )}
            {description && <div className="cos-muted mt-8 [&_h3]:mt-6 [&_h3]:font-semibold [&_h3]:text-[var(--c-text)] [&_li]:ml-5 [&_ol]:list-decimal [&_p]:mt-3 [&_ul]:list-disc" dangerouslySetInnerHTML={{ __html: description }} />}
          </div>
        </div>
      </Container>
      {related.length > 0 && (
        <section className="cos-section" data-pad="md">
          <Container>
            <h2 className="mb-8 text-2xl font-semibold">You may also like</h2>
            <div className="grid grid-cols-2 gap-x-5 gap-y-10 lg:grid-cols-4">{related.map((p) => <ProductCard key={p.handle} product={p} ctx={ctx} />)}</div>
          </Container>
        </section>
      )}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
    </>
  );
}
