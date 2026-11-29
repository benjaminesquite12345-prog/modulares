import { describe, expect, it } from 'vitest';
import { ALL_PERMISSIONS, NAV_ITEMS, ROLE_CODES } from '@modulares/permissions';
import { CATALOG_STATUSES, MEMBERSHIP_STATUSES } from '@modulares/contracts';
import { es } from './es';
import { en } from './en';

function entries(o: object, prefix = ''): Array<[string, string]> {
  return Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? entries(v, `${prefix}${k}/`) : [[`${prefix}${k}`, v as string]]));
}
const keys = (o: object) => entries(o).map(([k]) => k);

describe('traducciones', () => {
  it('español e inglés tienen exactamente las mismas claves y ninguna vacía', () => {
    expect(keys(en).sort()).toEqual(keys(es).sort());
    for (const d of [es, en]) for (const [k, v] of entries(d)) expect(v.trim(), k).not.toBe('');
  });

  it('cubren navegación, roles, permisos y estados', () => {
    for (const d of [es, en]) {
      for (const i of NAV_ITEMS) expect((d.nav as Record<string, string>)[i.key]).toBeTruthy();
      for (const r of ROLE_CODES) expect(d.roles[r]).toBeTruthy();
      for (const p of ALL_PERMISSIONS) expect((d.permissions as Record<string, string>)[p]).toBeTruthy();
      for (const s of MEMBERSHIP_STATUSES) expect(d.users.statuses[s]).toBeTruthy();
      for (const s of CATALOG_STATUSES) expect(d.catalog.statuses[s]).toBeTruthy();
    }
  });
});
