import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';

/** Called by the dashboard after publishing (and catalog changes): refreshes a site's cached pages and data. */
export async function POST(req: Request) {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const { siteId } = (await req.json().catch(() => ({}))) as { siteId?: string };
  if (!siteId || !/^[0-9a-f-]{36}$/i.test(siteId)) return NextResponse.json({ error: 'siteId required' }, { status: 400 });
  revalidateTag(`site:${siteId}`);
  return NextResponse.json({ revalidated: true, at: new Date().toISOString() });
}
