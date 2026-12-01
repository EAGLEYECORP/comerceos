import { NextResponse } from 'next/server';

const FORMS = new Set(['newsletter', 'contact']);

/** Storefront form submissions → storefront.submit_form (creates a CRM lead). */
export async function POST(req: Request, { params }: { params: Promise<{ siteId: string }> }) {
  const { siteId } = await params;
  const body = (await req.json().catch(() => null)) as { form?: string; data?: Record<string, unknown> } | null;
  if (!body || !FORMS.has(body.form ?? '') || typeof body.data !== 'object' || !body.data) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  // Honeypot: real visitors never fill the hidden "company" field. Pretend success.
  if (typeof body.data.company === 'string' && body.data.company.trim()) return NextResponse.json({ ok: true });

  const data = {
    email: String(body.data.email ?? '').slice(0, 254),
    name: String(body.data.name ?? '').slice(0, 100),
    message: String(body.data.message ?? '').slice(0, 4000),
  };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.json({ error: 'Forms are not available right now.' }, { status: 503 });
  const res = await fetch(`${url}/rest/v1/rpc/submit_form`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Content-Profile': 'storefront' },
    body: JSON.stringify({ p_site: siteId, p_form: body.form, p_data: data }),
    cache: 'no-store',
  });
  if (res.ok) return NextResponse.json({ ok: true });
  const err = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
  if (err.code === '22023' || err.code === '54000') return NextResponse.json({ error: err.message }, { status: 422 });
  console.error('[forms] submit failed', res.status, err.code);
  return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
}
