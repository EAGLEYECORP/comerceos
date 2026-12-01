import { type MenuItem, parseTheme, type RenderContext, type Theme } from '@commerceos/blocks';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { mediaUrl, storefrontRpc } from './storefront-api';

export type Site = {
  id: string;
  name: string;
  theme: Theme;
  locale: string;
  currency: string;
  primaryHost: string;
  logoPath: string | null;
  legalName: string | null;
  menus: { header: MenuItem[]; footer: MenuItem[] };
};

type RawSite = {
  id: string; name: string; theme: unknown; locale: string; currency: string; primary_host: string;
  logo_path: string | null; legal_name: string | null; menus: Record<string, MenuItem[]>;
};

const safeMenu = (items: unknown): MenuItem[] =>
  Array.isArray(items)
    ? items.filter((m): m is MenuItem => !!m && typeof m.label === 'string' && typeof m.href === 'string' && /^(\/|https?:\/\/)/.test(m.href)).slice(0, 12)
    : [];

/** Published site or 404. Cached per request; data cached per `site:<id>` tag. */
export const getSite = cache(async (siteId: string): Promise<Site> => {
  if (!/^[0-9a-f-]{36}$/i.test(siteId)) notFound();
  const raw = await storefrontRpc<RawSite | null>('get_site', { p_site: siteId }, { siteId });
  if (!raw) notFound();
  return {
    id: raw.id, name: raw.name, theme: parseTheme(raw.theme), locale: raw.locale, currency: raw.currency,
    primaryHost: raw.primary_host, logoPath: raw.logo_path, legalName: raw.legal_name,
    menus: { header: safeMenu(raw.menus?.header), footer: safeMenu(raw.menus?.footer) },
  };
});

export const renderCtx = (site: Site): RenderContext => ({ mode: 'live', mediaUrl, currency: site.currency, locale: site.locale });

/** Canonical URLs always use the primary domain (https). */
export const absoluteUrl = (site: Site, path: string) => `https://${site.primaryHost}${path}`;
