/**
 * Normalises an incoming Host header to the hostname stored in `domains` /
 * `sites.subdomain`. In development, `alpha.localhost:3001` maps to the
 * production subdomain `alpha.<root domain>`.
 */
export function normalizeHost(rawHost: string | null, rootDomain: string): string | null {
  if (!rawHost) return null;
  const host = rawHost.trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  if (!host || !/^[a-z0-9.-]+$/.test(host) || host.length > 253) return null;
  if (host.endsWith('.localhost')) {
    const sub = host.slice(0, -'.localhost'.length);
    return sub && !sub.includes('.') ? `${sub}.${rootDomain}` : null;
  }
  if (host === rootDomain || host === `www.${rootDomain}` || host === 'localhost') return null;
  return host;
}
