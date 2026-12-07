import { retrieveAccount, stripeConfig } from '@commerceos/commerce/stripe';
import { paymentsDbConfigured, stripeAccountUpdated } from '@commerceos/db/payments';
import type { ManualMethod } from '@commerceos/db/types';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, PageHeader } from '@commerceos/ui';
import { ChevronLeft, CreditCard } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ConnectStripeButton, ManualMethodsEditor } from '@/components/settings/payments-editor';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Payments' };

export default async function PaymentsSettings({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ stripe?: string }> }) {
  const [{ ws }, sp] = await Promise.all([params, searchParams]);
  const workspace = await getWorkspace(ws);
  const canEdit = hasPermission(workspace, 'settings.write');
  const supabase = await createClient();
  const { data } = await supabase.from('payment_settings').select('*').eq('workspace_id', workspace.id).maybeSingle();
  const cfg = stripeConfig();
  const platformReady = !!cfg && paymentsDbConfigured();
  let stripe = { account: data?.stripe_account_id ?? null, charges: data?.stripe_charges_enabled ?? false, details: data?.stripe_details_submitted ?? false };

  // Back from onboarding (or still pending): ask Stripe directly instead of waiting for the webhook.
  if (platformReady && stripe.account && !stripe.charges) {
    try {
      const acct = await retrieveAccount(cfg!, stripe.account);
      if (acct.charges_enabled !== stripe.charges || acct.details_submitted !== stripe.details) {
        await stripeAccountUpdated(acct.id, acct.charges_enabled, acct.details_submitted);
      }
      stripe = { account: acct.id, charges: acct.charges_enabled, details: acct.details_submitted };
    } catch (e) {
      console.error('[stripe] account sync failed', e instanceof Error ? e.message : e);
    }
  }

  const methods = (data?.manual_methods ?? []) as ManualMethod[];

  return (
    <>
      <Link href={`/w/${ws}/settings`} className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" aria-hidden /> Settings</Link>
      <PageHeader title="Payments" description="How customers pay you at checkout. Turn on at least one method to start taking orders." />
      <div className="grid max-w-3xl gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><CreditCard className="size-4" aria-hidden /> Card payments</CardTitle>
            <CardDescription>Cards, Apple Pay and Google Pay through Stripe. Money goes straight to your own Stripe account.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-[13px]">
            {!platformReady ? (
              <p className="text-muted-foreground">Card payments aren’t available on this CommerceOS installation yet: the platform’s Stripe keys aren’t configured. Use manual payment methods below in the meantime.</p>
            ) : stripe.charges ? (
              <div className="flex flex-wrap items-center gap-3" data-testid="stripe-status">
                <Badge tone="success">Card payments on</Badge>
                <span className="font-mono text-muted-foreground">{stripe.account}</span>
                <a href="https://dashboard.stripe.com" target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">Open Stripe</a>
              </div>
            ) : (
              <div className="grid gap-3" data-testid="stripe-status">
                {stripe.account ? (
                  <p><Badge tone="warning">Setup not finished</Badge> <span className="ml-2 text-muted-foreground">{stripe.details ? 'Stripe is reviewing your details. This page updates once card payments are enabled.' : 'Finish the Stripe form to start accepting cards.'}</span></p>
                ) : (
                  <p className="text-muted-foreground">Connect a Stripe account (or create one in a few minutes). Stripe’s standard fees apply.</p>
                )}
                {sp.stripe === 'refresh' && <p className="text-warning">The Stripe link expired. Continue where you left off.</p>}
                {canEdit && <ConnectStripeButton ws={ws} resume={!!stripe.account} />}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Manual payment methods</CardTitle>
            <CardDescription>Bank transfer, cash on delivery, pay at pickup… The order is placed right away and you mark it as paid when the money arrives. Stock is held meanwhile.</CardDescription>
          </CardHeader>
          <CardContent>
            <ManualMethodsEditor ws={ws} initial={methods} canEdit={canEdit} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
