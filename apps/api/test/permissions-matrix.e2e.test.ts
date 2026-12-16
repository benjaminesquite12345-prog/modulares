import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { MailService } from '../src/mail/mail.service';
import { CSRF, createCompanyWithUser, loginAgent, startApp } from './helpers';

/**
 * Matriz de permisos del catálogo (Fase 2) y de módulos (Fase 3), ruta por ruta y rol por rol.
 * Lo esperado está escrito a mano según el Documento 04 §5 y §8 (no se deriva
 * del código), para que un cambio accidental en los permisos rompa esta prueba.
 * A = administrador, V = supervisor, D = diseñador, S = asesora de ventas.
 */
type Role = 'A' | 'V' | 'D' | 'S';
const X = '00000000-0000-4000-8000-000000000001';
const Y = '00000000-0000-4000-8000-000000000002';

const ROUTES: Array<[method: 'get' | 'post' | 'patch' | 'put', path: string, allowed: Role[]]> = [
  // Materiales y categorías: todos consultan salvo la asesora; solo el administrador modifica.
  ['get', '/api/catalog/materials', ['A', 'V', 'D']],
  ['post', '/api/catalog/materials', ['A']],
  ['patch', `/api/catalog/materials/${X}`, ['A']],
  ['post', `/api/catalog/materials/${X}/archive`, ['A']],
  ['post', `/api/catalog/materials/${X}/restore`, ['A']],
  ['get', '/api/catalog/categories', ['A', 'V', 'D']],
  ['post', '/api/catalog/categories', ['A']],
  ['patch', `/api/catalog/categories/${X}`, ['A']],
  ['post', `/api/catalog/categories/${X}/archive`, ['A']],
  ['post', `/api/catalog/categories/${X}/restore`, ['A']],
  // Propuestas de categoría: el diseñador propone; el administrador decide; el supervisor no participa.
  ['get', '/api/catalog/category-proposals', ['A', 'D']],
  ['post', '/api/catalog/category-proposals', ['A', 'D']],
  ['post', `/api/catalog/category-proposals/${X}/approve`, ['A']],
  ['post', `/api/catalog/category-proposals/${X}/reject`, ['A']],
  // Componentes: solo el administrador crea y edita; consultan, marcan favoritos y comparan los demás con acceso.
  ['get', '/api/catalog/components', ['A', 'V', 'D']],
  ['get', `/api/catalog/components/${X}`, ['A', 'V', 'D']],
  ['get', `/api/catalog/components/compare?ids=${X},${Y}`, ['A', 'V', 'D']],
  ['post', '/api/catalog/components', ['A']],
  ['patch', `/api/catalog/components/${X}`, ['A']],
  ['post', `/api/catalog/components/${X}/archive`, ['A']],
  ['post', `/api/catalog/components/${X}/restore`, ['A']],
  ['post', `/api/catalog/components/${X}/files`, ['A']],
  ['post', `/api/catalog/components/${X}/files/${Y}/remove`, ['A']],
  ['get', `/api/catalog/components/${X}/files/${Y}/url`, ['A', 'V', 'D']],
  ['post', `/api/catalog/components/${X}/favorite`, ['A', 'V', 'D']],
  ['post', `/api/catalog/components/${X}/unfavorite`, ['A', 'V', 'D']],
  // Familias: solo el administrador; compatibilidades: diseñador y administrador.
  ['get', '/api/catalog/families', ['A', 'V', 'D']],
  ['post', '/api/catalog/families', ['A']],
  ['patch', `/api/catalog/families/${X}`, ['A']],
  ['post', `/api/catalog/families/${X}/archive`, ['A']],
  ['post', `/api/catalog/families/${X}/restore`, ['A']],
  ['get', `/api/catalog/components/${X}/compatibilities`, ['A', 'V', 'D']],
  ['post', `/api/catalog/components/${X}/compatibilities`, ['A', 'D']],
  ['post', `/api/catalog/components/${X}/compatibilities/${Y}/remove`, ['A', 'D']],
  // Solicitudes de componentes: el diseñador solicita; solo el administrador aprueba o rechaza.
  ['get', '/api/catalog/component-requests', ['A', 'D']],
  ['post', '/api/catalog/component-requests', ['A', 'D']],
  ['post', `/api/catalog/component-requests/${X}/approve`, ['A']],
  ['post', `/api/catalog/component-requests/${X}/reject`, ['A']],
  // Fase 3 — Módulos: consultan administrador, supervisor y diseñador (la asesora no ve el desglose); solo el administrador los gestiona.
  ['get', '/api/modules', ['A', 'V', 'D']],
  ['get', `/api/modules/${X}`, ['A', 'V', 'D']],
  ['get', `/api/modules/${X}/files/${Y}/url`, ['A', 'V', 'D']],
  ['post', '/api/modules', ['A']],
  ['patch', `/api/modules/${X}`, ['A']],
  ['post', `/api/modules/${X}/versions`, ['A']],
  ['post', `/api/modules/${X}/archive`, ['A']],
  ['post', `/api/modules/${X}/restore`, ['A']],
  ['post', `/api/modules/${X}/files`, ['A']],
  // Borradores (Fase 3, Parte 2): el diseñador duplica y propone; solo el administrador aprueba o rechaza.
  ['post', `/api/modules/${X}/duplicate`, ['A', 'D']],
  ['put', `/api/modules/${X}/draft`, ['A', 'D']],
  ['post', `/api/modules/${X}/submit`, ['A', 'D']],
  ['post', `/api/modules/${X}/discard`, ['A', 'D']],
  ['post', `/api/modules/${X}/approve`, ['A']],
  ['post', `/api/modules/${X}/reject`, ['A']],
  // Configuraciones completas (Fase 3, Partes 3 y 4): mismos permisos que los módulos.
  ['get', '/api/configurations', ['A', 'V', 'D']],
  ['get', `/api/configurations/compare?ids=${X},${Y}`, ['A', 'V', 'D']],
  ['get', `/api/configurations/${X}`, ['A', 'V', 'D']],
  ['get', `/api/configurations/${X}/files/${Y}/url`, ['A', 'V', 'D']],
  ['post', '/api/configurations', ['A']],
  ['patch', `/api/configurations/${X}`, ['A']],
  ['post', `/api/configurations/${X}/versions`, ['A']],
  ['post', `/api/configurations/${X}/archive`, ['A']],
  ['post', `/api/configurations/${X}/restore`, ['A']],
  ['post', `/api/configurations/${X}/files`, ['A']],
  ['post', `/api/configurations/${X}/approve`, ['A']],
  ['post', `/api/configurations/${X}/reject`, ['A']],
  ['post', '/api/configurations/drafts', ['A', 'D']],
  ['post', `/api/configurations/${X}/duplicate`, ['A', 'D']],
  ['put', `/api/configurations/${X}/draft`, ['A', 'D']],
  ['post', `/api/configurations/${X}/submit`, ['A', 'D']],
  ['post', `/api/configurations/${X}/discard`, ['A', 'D']],
  ['post', `/api/configurations/${X}/publish-test`, ['A', 'D']],
];

let app: NestExpressApplication;
let mail: MailService;
const agents = {} as Record<Role, Awaited<ReturnType<typeof loginAgent>>>;

beforeAll(async () => {
  ({ app, mail } = await startApp());
  const admin = await createCompanyWithUser('ADMIN');
  const users = {
    A: admin,
    V: await createCompanyWithUser('SUPERVISOR', admin.slug),
    D: await createCompanyWithUser('DESIGNER', admin.slug),
    S: await createCompanyWithUser('SALES_ADVISOR', admin.slug),
  };
  for (const r of ['A', 'V', 'D', 'S'] as Role[]) agents[r] = await loginAgent(app, mail, users[r].username, users[r].password);
});
afterAll(async () => {
  await app?.close();
});

describe('matriz de permisos del catálogo (Fase 2)', () => {
  it.each(ROUTES)('%s %s', async (method, path, allowed) => {
    for (const r of ['A', 'V', 'D', 'S'] as Role[]) {
      const res = await agents[r][method](path).set(CSRF).send({});
      const forbidden = res.status === 403;
      expect({ role: r, forbidden, status: res.status }).toMatchObject({ role: r, forbidden: !allowed.includes(r) });
      expect(res.status, `${r} ${method} ${path}`).not.toBe(401);
    }
  });

  it('sin sesión ninguna ruta del catálogo responde', async () => {
    const { default: request } = await import('supertest');
    for (const [method, path] of ROUTES) {
      expect((await request(app.getHttpServer())[method](path).set(CSRF).send({})).status, path).toBe(401);
    }
  });
});
