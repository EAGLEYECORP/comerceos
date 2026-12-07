import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';
import { storefrontCall } from './storefront-api';

/** httpOnly cookie with the cart id (an unguessable uuid), plus a readable item count for the header badge. */
export const CART_COOKIE = 'cos_cart';
export const COUNT_COOKIE = 'cos_cart_count';
const MAX_AGE = 60 * 60 * 24 * 30;
const UUID = /^[0-9a-f-]{36}$/i;

export type CartLine = {
  variant_id: string; product_id: string; handle: string; title: string; variant_title: string | null; sku: string | null;
  image: string | null; kind: string; unit_price: number; quantity: number; line_total: number; discount?: number; tax?: number;
  available: number | null; error: 'sold_out' | 'insufficient' | null;
};
export type ShippingOption = { id: string | null; name: string; amount: number; estimate: string | null };
export type Cart = {
  id: string; email: string | null; codes: string[]; currency: string; lines: CartLine[]; item_count: number; subtotal: number;
  discount: { code: string; type: string; amount: number; free_shipping: boolean } | null;
  requires_shipping: boolean; shipping_options: ShippingOption[]; shipping: ShippingOption | null;
  tax_lines: { name: string; rate_bps: number; amount: number; inclusive: boolean }[]; tax_total: number; total: number;
  errors: ('stock' | 'discount_invalid' | 'discount_min_subtotal' | 'no_shipping')[];
};

export async function cartId(): Promise<string | null> {
  const v = (await cookies()).get(CART_COOKIE)?.value;
  return v && UUID.test(v) ? v : null;
}

export async function loadCart(siteId: string, opts: { country?: string | null; rate?: string | null } = {}) {
  const id = await cartId();
  if (!id) return { ok: true as const, data: null };
  return storefrontCall<Cart | null>('cart', {
    p_site: siteId, p_cart: id, p_country: opts.country || null, p_rate: opts.rate && UUID.test(opts.rate) ? opts.rate : null,
  });
}

export function writeCartCookies(res: NextResponse, cart: Pick<Cart, 'id' | 'item_count'> | null, secure: boolean) {
  if (!cart) {
    res.cookies.delete(CART_COOKIE);
    res.cookies.set(COUNT_COOKIE, '0', { path: '/', maxAge: MAX_AGE, sameSite: 'lax', secure });
    return res;
  }
  res.cookies.set(CART_COOKIE, cart.id, { path: '/', maxAge: MAX_AGE, httpOnly: true, sameSite: 'lax', secure });
  res.cookies.set(COUNT_COOKIE, String(cart.item_count), { path: '/', maxAge: MAX_AGE, sameSite: 'lax', secure });
  return res;
}

export const isSecure = (req: Request) => new URL(req.url).protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';
