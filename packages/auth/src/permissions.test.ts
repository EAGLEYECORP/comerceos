import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { can, SYSTEM_ROLES, type SystemRoleKey } from './permissions';

describe('can()', () => {
  it('matches exact, module wildcard and global wildcard grants', () => {
    expect(can(['orders.read'], 'orders.read')).toBe(true);
    expect(can(['orders.read'], 'orders.write')).toBe(false);
    expect(can(['orders.*'], 'orders.write')).toBe(true);
    expect(can(['orders.*'], 'invoices.read')).toBe(false);
    expect(can(['*'], 'billing.write')).toBe(true);
  });

  it('denies on empty or missing grants', () => {
    expect(can([], 'site.read')).toBe(false);
    expect(can(null, 'site.read')).toBe(false);
    expect(can(undefined, 'site.read')).toBe(false);
  });

  it('applies the documented role matrix', () => {
    const g = (k: SystemRoleKey) => SYSTEM_ROLES[k].grants;
    expect(can(g('owner'), 'billing.write')).toBe(true);
    expect(can(g('admin'), 'billing.write')).toBe(false);
    expect(can(g('admin'), 'team.write')).toBe(true);
    expect(can(g('staff'), 'team.write')).toBe(false);
    expect(can(g('staff'), 'orders.write')).toBe(true);
    expect(can(g('staff'), 'analytics.write')).toBe(false);
    expect(can(g('viewer'), 'orders.read')).toBe(true);
    expect(can(g('viewer'), 'orders.write')).toBe(false);
    expect(can(g('viewer'), 'settings.read')).toBe(false);
  });
});

describe('SQL parity', () => {
  it('system role grants match the roles seeded by the migrations', () => {
    const dir = join(__dirname, '../../../supabase/migrations');
    const sql = readdirSync(dir).sort().map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
    const seeded = new Map<string, string[]>();
    for (const m of sql.matchAll(/\(null,\s*'(\w+)',\s*'[^']*',\s*'\{([^}]*)\}',\s*true\)/g)) {
      seeded.set(m[1]!, m[2]!.split(',').map((s) => s.trim()).filter(Boolean));
    }
    expect([...seeded.keys()].sort()).toEqual(Object.keys(SYSTEM_ROLES).sort());
    for (const [key, role] of Object.entries(SYSTEM_ROLES)) {
      expect(seeded.get(key)?.slice().sort(), `role ${key}`).toEqual([...role.grants].sort());
    }
  });
});
