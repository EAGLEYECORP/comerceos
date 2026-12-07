'use client';

import { ShoppingBag } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CART_EVENT, readCartCount } from './cart-events';

export function CartLink() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const update = () => setCount(readCartCount());
    update();
    window.addEventListener(CART_EVENT, update);
    window.addEventListener('focus', update);
    return () => {
      window.removeEventListener(CART_EVENT, update);
      window.removeEventListener('focus', update);
    };
  }, []);
  return (
    <a href="/cart" className="relative rounded-full p-2" aria-label={count ? `Cart, ${count} item${count === 1 ? '' : 's'}` : 'Cart'} data-testid="cart-link">
      <ShoppingBag className="size-5" aria-hidden />
      {count > 0 && (
        <span
          className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full px-1 text-[11px] font-semibold leading-5 tabular-nums"
          style={{ background: 'var(--c-primary)', color: 'var(--c-primary-text)' }}
          aria-hidden
          data-testid="cart-count"
        >
          {count > 99 ? '99+' : count}
        </span>
      )}
    </a>
  );
}
