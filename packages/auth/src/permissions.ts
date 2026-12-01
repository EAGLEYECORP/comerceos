/**
 * Role → permission model. Mirrors `app.has_permission` in
 * supabase/migrations/20261201000000_init.sql; permissions.test.ts fails if the
 * system role grants here and in SQL drift apart.
 *
 * A permission is `<module>.<action>`. A grant may be exact (`orders.write`),
 * a module wildcard (`orders.*`) or the global wildcard (`*`).
 */

export const MODULES = [
  'site',
  'catalog',
  'orders',
  'invoices',
  'customers',
  'marketing',
  'social',
  'ads',
  'seo',
  'analytics',
  'settings',
  'team',
  'billing',
] as const;

export type Module = (typeof MODULES)[number];
export type Action = 'read' | 'write';
export type Permission = `${Module}.${Action}`;
export type Grant = Permission | `${Module}.*` | '*';

export type SystemRoleKey = 'owner' | 'admin' | 'staff' | 'viewer';

export const SYSTEM_ROLES: Record<SystemRoleKey, { name: string; description: string; grants: readonly Grant[] }> = {
  owner: {
    name: 'Owner',
    description: 'Full access, including billing and deleting the workspace.',
    grants: ['*'],
  },
  admin: {
    name: 'Admin',
    description: 'Everything except billing and ownership. Can manage the team and settings.',
    grants: [
      'site.*', 'catalog.*', 'orders.*', 'invoices.*', 'customers.*', 'marketing.*',
      'social.*', 'ads.*', 'seo.*', 'analytics.*', 'settings.*', 'team.*',
    ],
  },
  staff: {
    name: 'Staff',
    description: 'Day-to-day work: website, products, orders, invoices, customers and marketing.',
    grants: [
      'site.*', 'catalog.*', 'orders.*', 'invoices.*', 'customers.*', 'marketing.*',
      'social.*', 'seo.*', 'analytics.read',
    ],
  },
  viewer: {
    name: 'Viewer',
    description: 'Read-only access to everything except settings and billing.',
    grants: [
      'site.read', 'catalog.read', 'orders.read', 'invoices.read', 'customers.read',
      'marketing.read', 'social.read', 'ads.read', 'seo.read', 'analytics.read',
    ],
  },
};

/** Roles a member may assign when inviting (owner is transferred, never invited). */
export const INVITABLE_ROLES: readonly SystemRoleKey[] = ['admin', 'staff', 'viewer'];

/** Same matching rules as SQL `app.has_permission`. */
export function can(grants: readonly string[] | null | undefined, permission: Permission): boolean {
  if (!grants || grants.length === 0) return false;
  const mod = permission.slice(0, permission.indexOf('.'));
  return grants.includes('*') || grants.includes(permission) || grants.includes(`${mod}.*`);
}

export function isSystemRoleKey(value: string): value is SystemRoleKey {
  return Object.prototype.hasOwnProperty.call(SYSTEM_ROLES, value);
}
