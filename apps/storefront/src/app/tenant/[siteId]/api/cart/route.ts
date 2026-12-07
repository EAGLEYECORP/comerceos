import { NextResponse } from 'next/server';
import { cartId, isSecure, loadCart, writeCartCookies, type Cart } from '@/lib/cart';
import { storefrontCall } from '@/lib/storefront-api';

type Params = { params: Promise<{ siteId: string }> };
const UUID = /^[0-9a-f-]{36}$/i;

/** The visitor's cart, priced on the server for an optional destination and shipping rate. */
export async function GET(req: Request, { params }: Params) {
  const { siteId } = await params;
  const q = new URL(req.url).searchParams;
  const res = await loadCart(siteId, { country: q.get('country'), rate: q.get('rate') });
  if (!res.ok) return NextResponse.json({ error: res.message }, { status: res.status });
  const out = NextResponse.json({ cart: res.data }, { headers: { 'Cache-Control': 'no-store' } });
  // A cart that became an order (or vanished) is forgotten.
  if (!res.data && (await cartId())) writeCartCookies(out, null, isSecure(req));
  return out;
}

/** {add|set: {variant_id, quantity}} | {code} | {email} */
export async function POST(req: Request, { params }: Params) {
  const { siteId } = await params;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const line = (body?.add ?? body?.set) as { variant_id?: unknown; quantity?: unknown } | undefined;
  let op: Record<string, unknown> | null = null;
  if (line && typeof line === 'object' && typeof line.variant_id === 'string' && UUID.test(line.variant_id)) {
    const quantity = Math.max(0, Math.min(99, Math.trunc(Number(line.quantity ?? 1)) || 0));
    op = { [body?.add ? 'add' : 'set']: { variant_id: line.variant_id, quantity } };
  } else if (body && 'code' in body && (body.code === null || typeof body.code === 'string')) {
    op = { code: body.code };
  } else if (body && typeof body.email === 'string') {
    op = { email: body.email };
  }
  if (!op) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });

  const res = await storefrontCall<Cart>('cart_update', { p_site: siteId, p_cart: await cartId(), p_op: op });
  if (!res.ok) return NextResponse.json({ error: res.message }, { status: res.status });
  return writeCartCookies(NextResponse.json({ cart: res.data }), res.data, isSecure(req));
}
