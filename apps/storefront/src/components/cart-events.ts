'use client';

/** Header badge sync: the cart routes set a readable count cookie; components announce changes with this event. */
export const CART_EVENT = 'cos:cart';

export function readCartCount(): number {
  const m = typeof document === 'undefined' ? null : document.cookie.match(/(?:^|; )cos_cart_count=(\d+)/);
  return m ? Number(m[1]) : 0;
}

export function announceCart(count?: number) {
  if (count !== undefined) document.cookie = `cos_cart_count=${count}; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
  window.dispatchEvent(new CustomEvent(CART_EVENT));
}

export async function cartRequest<T = unknown>(body: Record<string, unknown>): Promise<{ cart?: T; error?: string }> {
  try {
    const res = await fetch('/api/cart', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = (await res.json().catch(() => ({}))) as { cart?: T; error?: string };
    if (!res.ok) return { error: json.error ?? 'Something went wrong. Please try again.' };
    announceCart();
    return json;
  } catch {
    return { error: 'You seem to be offline. Please try again.' };
  }
}
