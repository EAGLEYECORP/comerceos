import { ImageIcon } from 'lucide-react';
import { mediaUrl } from '@/lib/storefront-api';

type Totalish = {
  subtotal: number;
  discount?: { code: string; amount: number; free_shipping: boolean } | null;
  discount_total?: number;
  shipping?: { name: string; amount: number } | null;
  shipping_total?: number;
  requires_shipping?: boolean;
  tax_lines: { name: string; amount: number; inclusive: boolean }[];
  total: number;
};

export function LineImage({ path, alt, size = 'size-20' }: { path: string | null; alt: string; size?: string }) {
  const src = mediaUrl(path);
  return (
    <div className={`${size} shrink-0 overflow-hidden rounded-[var(--radius)] border`} style={{ borderColor: 'var(--c-border)', background: 'var(--c-surface)' }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- storage images, already sized */}
      {src ? <img src={src} alt={alt} className="size-full object-cover" loading="lazy" /> : <div className="grid size-full place-items-center"><ImageIcon className="cos-muted size-5" aria-hidden /></div>}
    </div>
  );
}

/** Subtotal → discount → shipping → taxes → total. At the cart stage shipping isn't known yet. */
export function Totals({ cart, money, stage }: { cart: Totalish; money: (n: number) => string; stage: 'cart' | 'checkout' | 'order' }) {
  const discount = cart.discount?.amount ?? cart.discount_total ?? 0;
  const shipping = cart.shipping?.amount ?? cart.shipping_total ?? 0;
  const inclusive = cart.tax_lines.filter((t) => t.inclusive);
  const added = cart.tax_lines.filter((t) => !t.inclusive);
  const row = 'flex justify-between gap-4';
  return (
    <dl className="mt-5 grid gap-2 text-sm tabular-nums" data-testid="totals">
      <div className={row}><dt>Subtotal</dt><dd>{money(cart.subtotal)}</dd></div>
      {discount > 0 && <div className={row}><dt>Discount{cart.discount?.code ? ` (${cart.discount.code})` : ''}</dt><dd>−{money(discount)}</dd></div>}
      {stage === 'cart' ? (
        <div className={`${row} cos-muted`}><dt>Shipping</dt><dd>Calculated at checkout</dd></div>
      ) : (cart.requires_shipping ?? (cart.shipping || shipping > 0)) ? (
        <div className={row}><dt>Shipping{cart.shipping?.name ? ` · ${cart.shipping.name}` : ''}</dt><dd>{shipping === 0 ? 'Free' : money(shipping)}</dd></div>
      ) : null}
      {stage !== 'cart' && added.map((t) => <div key={t.name} className={row}><dt>{t.name}</dt><dd>{money(t.amount)}</dd></div>)}
      <div className={`${row} mt-2 border-t pt-3 text-base font-semibold`} style={{ borderColor: 'var(--c-border)' }}>
        <dt>{stage === 'cart' ? 'Estimated total' : 'Total'}</dt><dd data-testid="total">{money(stage === 'cart' ? cart.subtotal - discount : cart.total)}</dd>
      </div>
      {stage !== 'cart' && inclusive.map((t) => <p key={t.name} className="cos-muted text-xs">Includes {money(t.amount)} {t.name}</p>)}
    </dl>
  );
}
