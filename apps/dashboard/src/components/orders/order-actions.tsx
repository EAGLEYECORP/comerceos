'use client';

import { Button, Checkbox, Dialog, DialogContent, DialogDescription, DialogTitle, Field, Input } from '@commerceos/ui';
import { Check, Truck, XCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { cancelOrder, fulfillOrder, markOrderPaid } from '@/app/w/[ws]/orders/actions';

export function OrderActions({ ws, orderId, paid, fulfilled, total }: { ws: string; orderId: string; paid: boolean; fulfilled: boolean; total: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [dialog, setDialog] = useState<'fulfill' | 'cancel' | null>(null);
  const [restock, setRestock] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) =>
    start(async () => {
      setError(null);
      const res = await fn();
      if (!res.ok) {
        setError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success(done);
      setDialog(null);
      router.refresh();
    });

  return (
    <div className="flex flex-wrap gap-2">
      {!paid && (
        <Button variant="secondary" disabled={pending} onClick={() => window.confirm(`Mark this order as paid (${total})?`) && run(() => markOrderPaid(ws, orderId), 'Marked as paid')}>
          <Check /> Mark as paid
        </Button>
      )}
      {!fulfilled && <Button disabled={pending} onClick={() => { setError(null); setDialog('fulfill'); }}><Truck /> Fulfill</Button>}
      {!fulfilled && <Button variant="ghost" className="text-danger hover:bg-danger-subtle" disabled={pending} onClick={() => { setError(null); setDialog('cancel'); }}><XCircle /> Cancel</Button>}

      <Dialog open={dialog === 'fulfill'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <form
            className="grid gap-4 p-5"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              run(() => fulfillOrder(ws, orderId, { carrier: String(f.get('carrier') ?? ''), tracking: String(f.get('tracking') ?? ''), url: String(f.get('url') ?? '') }), 'Order fulfilled');
            }}
          >
            <div>
              <DialogTitle className="text-base font-semibold">Fulfill order</DialogTitle>
              <DialogDescription className="mt-1 text-[13px] text-muted-foreground">Mark every item as shipped. Tracking details appear on the customer’s order page.</DialogDescription>
            </div>
            <Field label="Carrier" htmlFor="f-carrier"><Input id="f-carrier" name="carrier" placeholder="La Poste, UPS, DHL…" maxLength={60} /></Field>
            <Field label="Tracking number" htmlFor="f-tracking"><Input id="f-tracking" name="tracking" maxLength={100} /></Field>
            <Field label="Tracking link" htmlFor="f-url" hint="Optional" error={error}><Input id="f-url" name="url" type="url" placeholder="https://" maxLength={500} /></Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setDialog(null)}>Close</Button>
              <Button type="submit" loading={pending}>Mark as fulfilled</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === 'cancel'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <div className="grid gap-4 p-5">
            <div>
              <DialogTitle className="text-base font-semibold">Cancel this order?</DialogTitle>
              <DialogDescription className="mt-1 text-[13px] text-muted-foreground">
                {paid ? 'The order is marked as paid: refund the customer yourself (refunds from CommerceOS arrive in a later release).' : 'No payment has been recorded for this order.'}
              </DialogDescription>
            </div>
            <label className="flex items-center gap-2 text-[13px]">
              <Checkbox checked={restock} onChange={(e) => setRestock(e.target.checked)} /> Put the items back in stock
            </label>
            {error && <p className="text-[13px] text-danger" role="alert">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setDialog(null)}>Keep order</Button>
              <Button variant="danger" loading={pending} onClick={() => run(() => cancelOrder(ws, orderId, restock), 'Order cancelled')}>Cancel order</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
