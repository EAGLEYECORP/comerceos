import type { FinancialStatus, FulfillmentStatus, OrderRow } from '@commerceos/db/types';

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

export const PAYMENT_LABEL: Record<FinancialStatus, [string, Tone]> = {
  pending: ['Unpaid', 'warning'], authorized: ['Authorized', 'info'], paid: ['Paid', 'success'], partially_paid: ['Partially paid', 'warning'],
  partially_refunded: ['Partially refunded', 'neutral'], refunded: ['Refunded', 'neutral'], voided: ['Voided', 'neutral'],
};
export const FULFILLMENT_LABEL: Record<FulfillmentStatus, [string, Tone]> = {
  unfulfilled: ['Unfulfilled', 'warning'], partial: ['Partially fulfilled', 'info'], fulfilled: ['Fulfilled', 'success'], returned: ['Returned', 'neutral'],
};

export function customerName(o: Pick<OrderRow, 'shipping_address' | 'email'>) {
  return o.shipping_address?.name || o.email || 'Guest';
}

export function paymentMethodLabel(method: string | null, manual: { id: string; label: string }[] = []) {
  if (!method) return '—';
  if (method === 'stripe') return 'Card (Stripe)';
  const id = method.replace(/^manual:/, '');
  return manual.find((m) => m.id === id)?.label ?? id;
}

export const ORDER_TABS = [
  { key: '', label: 'All' },
  { key: 'unpaid', label: 'Unpaid' },
  { key: 'unfulfilled', label: 'To fulfill' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
] as const;
