/**
 * Payment-provider bookkeeping that must bypass RLS (webhooks have no user session).
 * Deliberately narrow: each function calls one service-only SQL function or touches one
 * Stripe field, so importing this does not hand out general service-role access.
 * Needs DATABASE_URL (direct Postgres, as the worker uses).
 */
import postgres from 'postgres';

let sql: postgres.Sql | undefined;
const db = () => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  return (sql ??= postgres(process.env.DATABASE_URL, { prepare: false, max: 3 }));
};

export const paymentsDbConfigured = () => !!process.env.DATABASE_URL;

/** Records a webhook delivery once. Returns false when this event id was already processed. */
export async function claimWebhookEvent(provider: string, externalId: string, payload: unknown): Promise<{ id: number; fresh: boolean }> {
  const rows = await db()<{ id: number; processed_at: Date | null }[]>`
    insert into webhook_events (provider, external_id, payload) values (${provider}, ${externalId}, ${db().json(payload as postgres.JSONValue)})
    on conflict (provider, external_id) do update set payload = excluded.payload
    returning id, processed_at`;
  return { id: Number(rows[0]!.id), fresh: !rows[0]!.processed_at };
}

export async function finishWebhookEvent(id: number, error: string | null) {
  await db()`update webhook_events set processed_at = case when ${error}::text is null then now() end, error = ${error} where id = ${id}`;
}

export async function checkoutPaid(gateway: string, ref: string, amount: number, currency: string, raw: unknown): Promise<string> {
  const rows = await db()<{ id: string }[]>`select public.checkout_paid(${gateway}, ${ref}, ${amount}, ${currency}, ${db().json(raw as postgres.JSONValue)}) as id`;
  return rows[0]!.id;
}

export async function checkoutExpired(gateway: string, ref: string) {
  await db()`select public.checkout_expired(${gateway}, ${ref})`;
}

export async function stripeAccountUpdated(account: string, chargesEnabled: boolean, detailsSubmitted: boolean) {
  await db()`select public.stripe_account_updated(${account}, ${chargesEnabled}, ${detailsSubmitted})`;
}

/** Links a newly created Stripe account to a workspace (call only after checking the user may manage settings). */
export async function linkStripeAccount(workspaceId: string, account: string) {
  await db()`
    insert into payment_settings (workspace_id, stripe_account_id) values (${workspaceId}, ${account})
    on conflict (workspace_id) do update set stripe_account_id = excluded.stripe_account_id, stripe_charges_enabled = false, stripe_details_submitted = false`;
}
