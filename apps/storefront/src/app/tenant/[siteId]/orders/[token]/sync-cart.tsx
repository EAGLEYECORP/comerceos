'use client';

import { useEffect } from 'react';
import { announceCart } from '@/components/cart-events';

/** After an order, the server forgets the cart; this refreshes the header badge to match. */
export function SyncCart() {
  useEffect(() => {
    fetch('/api/cart').then((r) => r.json()).then((j: { cart?: { item_count: number } | null }) => announceCart(j.cart?.item_count ?? 0)).catch(() => {});
  }, []);
  return null;
}
