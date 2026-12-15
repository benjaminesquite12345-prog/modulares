import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { MailService } from '../src/mail/mail.service';
import { CSRF, createCompanyWithUser, loginAgent, startApp, unique } from './helpers';

let app: NestExpressApplication;
let mail: MailService;

beforeAll(async () => {
  ({ app, mail } = await startApp());
});
afterAll(async () => {
  await app?.close();
});

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');

async function setup() {
  const admin = await createCompanyWithUser('ADMIN');
  const designer = await createCompanyWithUser('DESIGNER', admin.slug);
  const sales = await createCompanyWithUser('SALES_ADVISOR', admin.slug);
  const A = await loginAgent(app, mail, admin.username, admin.password);
  const D = await loginAgent(app, mail, designer.username, designer.password);
  const S = await loginAgent(app, mail, sales.username, sales.password);
  const cat = (await A.post('/api/catalog/categories').set(CSRF).send({ code: unique('K').slice(0, 12), name: 'Categoría' })).body;
  const mat = (await A.post('/api/catalog/materials').set(CSRF).send({ code: unique('m'), name: 'Material' })).body;
  const mk = async (name: string) => (await A.post('/api/catalog/components').set(CSRF).send({ name, categoryIds: [cat.id], materialId: mat.id })).body as { id: string; modularCode: string };
  const c1 = await mk('Tapa');
  const c2 = await mk('Pata');
  const fam = (await A.post('/api/catalog/families').set(CSRF).send({ code: unique('f').slice(0, 12), name: 'Estaciones' })).body;
  return { A, D, S, c1, c2, mat, fam };
}

const body = (t: Awaited<ReturnType<typeof setup>>, extra: object = {}) => ({
  name: 'Estación doble',
  familyId: t.fam.id,
  version: { dimensions: { lengthMm: 1200, widthMm: 1400 }, seatCount: 2, components: [{ componentId: t.c1.id, quantity: 2 }, { componentId: t.c2.id, quantity: 4, isAccessory: false }] },
  ...extra,
});

describe('módulos', () => {
  it('el administrador crea un módulo con código correlativo, desglose y versión 1', async () => {
    const t = await setup();
    const r = await t.A.post('/api/modules').set(CSRF).send(body(t));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ moduleCode: 'MOD-0001', versionNumber: 1, seatCount: 2, componentCount: 2, price: null, family: { id: t.fam.id } });
    expect(r.body.components.map((c: { quantity: number }) => c.quantity)).toEqual([2, 4]);
    expect(r.body.materials).toHaveLength(1);
    expect((await t.A.post('/api/modules').set(CSRF).send(body(t))).body.moduleCode).toBe('MOD-0002');
    expect((await t.A.post('/api/modules').set(CSRF).send(body(t, { moduleCode: 'mod-0001' }))).body.code).toBe('CODE_TAKEN');
    expect((await t.D.post('/api/modules').set(CSRF).send(body(t))).status).toBe(403);
  });

  it('valida cantidades y componentes', async () => {
    const t = await setup();
    const bad = (components: object[]) => t.A.post('/api/modules').set(CSRF).send({ name: 'Malo', version: { components } });
    expect((await bad([])).status).toBe(400);
    expect((await bad([{ componentId: t.c1.id, quantity: 0 }])).status).toBe(400);
    expect((await bad([{ componentId: t.c1.id, quantity: 1 }, { componentId: t.c1.id, quantity: 2 }])).status).toBe(400);
    await t.A.post(`/api/catalog/components/${t.c2.id}/archive`).set(CSRF);
    expect((await bad([{ componentId: t.c2.id, quantity: 1 }])).body.code).toBe('COMPONENT_ARCHIVED');
  });

  it('cambiar el contenido crea una versión nueva y la anterior se conserva', async () => {
    const t = await setup();
    const m = (await t.A.post('/api/modules').set(CSRF).send(body(t))).body;
    const up = await t.A.post('/api/files').set(CSRF).attach('file', PNG, { filename: 'render.png', contentType: 'image/png' });
    expect((await t.A.post(`/api/modules/${m.id}/files`).set(CSRF).send({ fileId: up.body.id, fileType: 'IMAGE' })).status).toBe(201);
    const v2 = await t.A.post(`/api/modules/${m.id}/versions`)
      .set(CSRF)
      .send({ seatCount: 2, dimensions: { lengthMm: 1500 }, changeNote: 'Más largo', components: [{ componentId: t.c1.id, quantity: 3 }] });
    expect(v2.status).toBe(201);
    expect(v2.body).toMatchObject({ versionNumber: 2, dimensions: { lengthMm: 1500 }, isCurrentVersion: true });
    expect(v2.body.versions.map((v: { versionNumber: number }) => v.versionNumber)).toEqual([2, 1]);
    expect(v2.body.files).toHaveLength(1); // la imagen pasa a la versión nueva
    expect(v2.body.thumbnailUrl).toMatch(/^http/);
    const v1 = await t.D.get(`/api/modules/${m.id}?version=1`);
    expect(v1.body).toMatchObject({ versionNumber: 1, isCurrentVersion: false, dimensions: { lengthMm: 1200, widthMm: 1400 } });
    expect(v1.body.components).toHaveLength(2);
    const audit = (await t.A.get('/api/admin/audit?limit=50')).body.filter((e: { entityId: string }) => e.entityId === m.id).map((e: { action: string }) => e.action);
    expect(audit).toEqual(expect.arrayContaining(['module.created', 'module.file_added', 'module.version_approved']));
  });

  it('editar nombre o familia no crea versión; archivado no se edita', async () => {
    const t = await setup();
    const m = (await t.A.post('/api/modules').set(CSRF).send(body(t))).body;
    const u = await t.A.patch(`/api/modules/${m.id}`).set(CSRF).send({ name: 'Estación doble A', familyId: null, moduleCode: '' });
    expect(u.body).toMatchObject({ name: 'Estación doble A', family: null, versionNumber: 1, moduleCode: m.moduleCode });
    await t.A.post(`/api/modules/${m.id}/archive`).set(CSRF);
    expect((await t.D.get('/api/modules')).body).toHaveLength(0);
    expect((await t.A.post(`/api/modules/${m.id}/versions`).set(CSRF).send({ components: [{ componentId: t.c1.id, quantity: 1 }] })).body.code).toBe('MODULE_ARCHIVED');
  });

  it('la asesora de ventas no ve módulos ni su desglose, ni sus archivos por la ruta genérica; otra empresa tampoco', async () => {
    const t = await setup();
    const m = (await t.A.post('/api/modules').set(CSRF).send(body(t))).body;
    const up = await t.A.post('/api/files').set(CSRF).attach('file', PNG, { filename: 'render.png', contentType: 'image/png' });
    await t.A.post(`/api/modules/${m.id}/files`).set(CSRF).send({ fileId: up.body.id, fileType: 'IMAGE' });
    expect((await t.S.get('/api/modules')).status).toBe(403);
    expect((await t.S.get(`/api/modules/${m.id}`)).status).toBe(403);
    expect((await t.S.get(`/api/files/${up.body.id}/url`)).status).toBe(404);
    expect((await t.D.get(`/api/modules/${m.id}`)).body.components).toHaveLength(2);
    const other = await createCompanyWithUser('ADMIN');
    const O = await loginAgent(app, mail, other.username, other.password);
    expect((await O.get(`/api/modules/${m.id}`)).status).toBe(404);
    expect((await O.get('/api/modules')).body).toHaveLength(0);
  });
});
