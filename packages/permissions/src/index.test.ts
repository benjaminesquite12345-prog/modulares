import { describe, expect, it } from 'vitest';
import { ALL_PERMISSIONS, navForRole, ROLE_CODES, ROLE_PERMISSIONS, roleHasPermission } from './index';

describe('matriz de permisos', () => {
  it('solo ADMIN gestiona usuarios y auditoría', () => {
    for (const role of ROLE_CODES) {
      const expected = role === 'ADMIN';
      expect(roleHasPermission(role, 'users.manage')).toBe(expected);
      expect(roleHasPermission(role, 'users.approve')).toBe(expected);
      expect(roleHasPermission(role, 'audit.read')).toBe(expected);
      expect(roleHasPermission(role, 'company.settings.update')).toBe(expected);
    }
  });

  it('todos los permisos asignados existen en el catálogo', () => {
    for (const role of ROLE_CODES) {
      for (const p of ROLE_PERMISSIONS[role]) expect(ALL_PERMISSIONS).toContain(p);
    }
  });

  it('la asesora de ventas no ve administración', () => {
    const keys = navForRole('SALES_ADVISOR').map((i) => i.key);
    expect(keys).not.toContain('users');
    expect(keys).not.toContain('audit');
  });

  it('las secciones de fases futuras se marcan como no disponibles', () => {
    const lib = navForRole('DESIGNER').find((i) => i.key === 'library');
    expect(lib?.available).toBe(false);
    const dash = navForRole('DESIGNER').find((i) => i.key === 'dashboard');
    expect(dash?.available).toBe(true);
  });
});
