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

  it('solo ADMIN gestiona el catálogo; la asesora de ventas no lo ve', () => {
    for (const role of ROLE_CODES) expect(roleHasPermission(role, 'catalog.manage')).toBe(role === 'ADMIN');
    expect(roleHasPermission('DESIGNER', 'catalog.propose')).toBe(true);
    expect(roleHasPermission('SUPERVISOR', 'catalog.propose')).toBe(false);
    expect(roleHasPermission('SUPERVISOR', 'catalog.read')).toBe(true);
    expect(roleHasPermission('SALES_ADVISOR', 'catalog.read')).toBe(false);
    expect(navForRole('SALES_ADVISOR').map((i) => i.key)).not.toContain('library');
  });

  it('solo diseñador y administrador administran compatibilidades', () => {
    for (const role of ROLE_CODES) {
      expect(roleHasPermission(role, 'catalog.compatibility.manage')).toBe(role === 'ADMIN' || role === 'DESIGNER');
    }
  });

  it('módulos: solo el administrador los gestiona; la asesora de ventas no ve el desglose', () => {
    for (const role of ROLE_CODES) {
      expect(roleHasPermission(role, 'modules.manage')).toBe(role === 'ADMIN');
      expect(roleHasPermission(role, 'modules.read')).toBe(role !== 'SALES_ADVISOR');
      expect(roleHasPermission(role, 'modules.design')).toBe(role === 'ADMIN' || role === 'DESIGNER');
    }
  });

  it('las secciones de fases futuras se marcan como no disponibles', () => {
    const lib = navForRole('DESIGNER').find((i) => i.key === 'library');
    expect(lib?.available).toBe(true);
    const modules = navForRole('DESIGNER').find((i) => i.key === 'modules');
    expect(modules?.available).toBe(true);
    const rules = navForRole('DESIGNER').find((i) => i.key === 'rules');
    expect(rules?.available).toBe(false);
    const dash = navForRole('DESIGNER').find((i) => i.key === 'dashboard');
    expect(dash?.available).toBe(true);
  });
});
