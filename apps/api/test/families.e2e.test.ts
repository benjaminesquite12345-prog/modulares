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

async function setup() {
  const admin = await createCompanyWithUser('ADMIN');
  const designer = await createCompanyWithUser('DESIGNER', admin.slug);
  const supervisor = await createCompanyWithUser('SUPERVISOR', admin.slug);
  const sales = await createCompanyWithUser('SALES_ADVISOR', admin.slug);
  const A = await loginAgent(app, mail, admin.username, admin.password);
  const D = await loginAgent(app, mail, designer.username, designer.password);
  const V = await loginAgent(app, mail, supervisor.username, supervisor.password);
  const S = await loginAgent(app, mail, sales.username, sales.password);
  const prefix = unique('F').slice(0, 12).toUpperCase();
  const cat = (await A.post('/api/catalog/categories').set(CSRF).send({ code: prefix, name: 'Categoría' })).body;
  const mat = (await A.post('/api/catalog/materials').set(CSRF).send({ code: unique('m'), name: 'Material' })).body;
  const comp = (await A.post('/api/catalog/components').set(CSRF).send({ name: 'Pieza', categoryIds: [cat.id] })).body;
  return { A, D, V, S, cat, mat, comp, prefix, slug: admin.slug };
}

describe('familias de mobiliario', () => {
  it('solo el administrador las crea y edita; los demás con acceso al catálogo las consultan', async () => {
    const t = await setup();
    const f = await t.A.post('/api/catalog/families').set(CSRF).send({ code: 'rec', name: 'Recepciones' });
    expect(f.status).toBe(201);
    expect(f.body).toMatchObject({ code: 'REC', name: 'Recepciones', componentCount: 0, status: 'ACTIVE' });
    expect((await t.A.post('/api/catalog/families').set(CSRF).send({ code: 'REC', name: 'Otra' })).body.code).toBe('CODE_TAKEN');
    expect((await t.D.post('/api/catalog/families').set(CSRF).send({ code: 'X1', name: 'Diseñador' })).status).toBe(403);
    expect((await t.V.patch(`/api/catalog/families/${f.body.id}`).set(CSRF).send({ code: 'REC', name: 'Cambio' })).status).toBe(403);
    expect((await t.S.get('/api/catalog/families')).status).toBe(403);
    expect((await t.D.get('/api/catalog/families')).body.map((x: { id: string }) => x.id)).toEqual([f.body.id]);

    const ed = await t.A.patch(`/api/catalog/families/${f.body.id}`).set(CSRF).send({ code: 'REC', name: 'Recepciones ejecutivas' });
    expect(ed.body.name).toBe('Recepciones ejecutivas');
    expect((await t.A.post(`/api/catalog/families/${f.body.id}/archive`).set(CSRF)).body.status).toBe('ARCHIVED');
    expect((await t.D.get('/api/catalog/families')).body).toHaveLength(0);
    expect((await t.A.patch(`/api/catalog/families/${f.body.id}`).set(CSRF).send({ code: 'REC', name: 'Otra' })).body.code).toBe('FAMILY_ARCHIVED');
    expect((await t.A.post(`/api/catalog/families/${f.body.id}/restore`).set(CSRF)).body.status).toBe('ACTIVE');

    const audit = await t.A.get('/api/admin/audit?limit=50');
    const actions = audit.body.filter((e: { entityId: string }) => e.entityId === f.body.id).map((e: { action: string }) => e.action);
    expect(actions).toEqual(expect.arrayContaining(['catalog.family_created', 'catalog.family_updated', 'catalog.family_archived', 'catalog.family_restored']));
  });

  it('otra empresa no ve las familias', async () => {
    const t = await setup();
    const f = (await t.A.post('/api/catalog/families').set(CSRF).send({ code: 'LOC', name: 'Lockers' })).body;
    const other = await createCompanyWithUser('ADMIN');
    const O = await loginAgent(app, mail, other.username, other.password);
    expect((await O.get('/api/catalog/families')).body).toHaveLength(0);
    expect((await O.patch(`/api/catalog/families/${f.id}`).set(CSRF).send({ code: 'LOC', name: 'Otra' })).status).toBe(404);
  });
});

describe('compatibilidades', () => {
  it('diseñador y administrador las marcan y quitan; supervisor y asesora no', async () => {
    const t = await setup();
    const fam = (await t.A.post('/api/catalog/families').set(CSRF).send({ code: 'EST', name: 'Estaciones de trabajo' })).body;
    const url = `/api/catalog/components/${t.comp.id}/compatibilities`;
    expect((await t.V.post(url).set(CSRF).send({ familyId: fam.id })).status).toBe(403);
    expect((await t.S.get(url)).status).toBe(403);

    const add = await t.D.post(url).set(CSRF).send({ familyId: fam.id });
    expect(add.status).toBe(200);
    expect(add.body).toHaveLength(1);
    expect(add.body[0].family.code).toBe('EST');
    expect((await t.A.post(url).set(CSRF).send({ familyId: fam.id })).body.code).toBe('COMPATIBILITY_EXISTS');

    // Se puede buscar por familia compatible y la familia cuenta sus componentes.
    expect((await t.V.get(`/api/catalog/components?familyId=${fam.id}`)).body.map((c: { id: string }) => c.id)).toEqual([t.comp.id]);
    expect((await t.V.get('/api/catalog/families')).body[0].componentCount).toBe(1);

    const removed = await t.A.post(`${url}/${add.body[0].id}/remove`).set(CSRF);
    expect(removed.body).toHaveLength(0);
    expect((await t.V.get(`/api/catalog/components?familyId=${fam.id}`)).body).toHaveLength(0);
    // Volver a marcarla la recupera.
    expect((await t.D.post(url).set(CSRF).send({ familyId: fam.id })).body).toHaveLength(1);

    const audit = await t.A.get('/api/admin/audit?limit=50');
    const actions = audit.body.filter((e: { entityId: string }) => e.entityId === t.comp.id).map((e: { action: string }) => e.action);
    expect(actions.filter((x: string) => x === 'catalog.compatibility_added')).toHaveLength(2);
    expect(actions).toContain('catalog.compatibility_removed');
  });

  it('no admite familias archivadas ni de otra empresa, ni componentes archivados', async () => {
    const t = await setup();
    const fam = (await t.A.post('/api/catalog/families').set(CSRF).send({ code: 'CRE', name: 'Credenzas' })).body;
    await t.A.post(`/api/catalog/families/${fam.id}/archive`).set(CSRF);
    const url = `/api/catalog/components/${t.comp.id}/compatibilities`;
    expect((await t.D.post(url).set(CSRF).send({ familyId: fam.id })).body.code).toBe('FAMILY_ARCHIVED');

    const other = await createCompanyWithUser('ADMIN');
    const O = await loginAgent(app, mail, other.username, other.password);
    const famO = (await O.post('/api/catalog/families').set(CSRF).send({ code: 'ARC', name: 'Archiveros' })).body;
    expect((await t.D.post(url).set(CSRF).send({ familyId: famO.id })).body.code).toBe('FAMILY_NOT_FOUND');
    expect((await O.post(url).set(CSRF).send({ familyId: famO.id })).status).toBe(404);

    await t.A.post(`/api/catalog/families/${fam.id}/restore`).set(CSRF);
    await t.A.post(`/api/catalog/components/${t.comp.id}/archive`).set(CSRF);
    expect((await t.D.post(url).set(CSRF).send({ familyId: fam.id })).body.code).toBe('COMPONENT_ARCHIVED');
  });
});

describe('solicitudes de componentes faltantes', () => {
  it('el diseñador solicita; el administrador aprueba y así se crea el componente oficial', async () => {
    const t = await setup();
    expect((await t.V.post('/api/catalog/component-requests').set(CSRF).send({ name: 'Supervisor' })).status).toBe(403);
    const r = await t.D.post('/api/catalog/component-requests')
      .set(CSRF)
      .send({ name: 'Pieza que falta', description: 'La necesito para un proyecto', proposedMaterialId: t.mat.id, dimensions: { lengthMm: '450', widthMm: '' } });
    expect(r.status).toBe(201);

    const mine = (await t.D.get('/api/catalog/component-requests')).body;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ name: 'Pieza que falta', status: 'PENDING', dimensions: { lengthMm: 450 }, proposedMaterial: { id: t.mat.id } });
    // El diseñador no puede aprobar.
    expect((await t.D.post(`/api/catalog/component-requests/${r.body.id}/approve`).set(CSRF).send({ name: 'X', categoryIds: [t.cat.id] })).status).toBe(403);

    const ok = await t.A.post(`/api/catalog/component-requests/${r.body.id}/approve`)
      .set(CSRF)
      .send({ name: 'Pieza oficial', categoryIds: [t.cat.id], materialId: t.mat.id, dimensions: { lengthMm: 450 } });
    expect(ok.status).toBe(200);
    expect(ok.body.modularCode).toBe(`${t.prefix}-0002`);
    const after = (await t.D.get('/api/catalog/component-requests')).body[0];
    expect(after).toMatchObject({ status: 'APPROVED', createdComponent: { id: ok.body.id, modularCode: ok.body.modularCode } });
    expect((await t.A.post(`/api/catalog/component-requests/${r.body.id}/approve`).set(CSRF).send({ name: 'Otra', categoryIds: [t.cat.id] })).body.code).toBe(
      'REQUEST_ALREADY_REVIEWED',
    );
  });

  it('si el componente no se puede crear, la solicitud sigue pendiente', async () => {
    const t = await setup();
    const r = (await t.D.post('/api/catalog/component-requests').set(CSRF).send({ name: 'Pieza' })).body;
    const bad = await t.A.post(`/api/catalog/component-requests/${r.id}/approve`)
      .set(CSRF)
      .send({ name: 'Repetido', modularCode: t.comp.modularCode, categoryIds: [t.cat.id] });
    expect(bad.body.code).toBe('CODE_TAKEN');
    expect((await t.A.get('/api/catalog/component-requests?status=PENDING')).body.map((x: { id: string }) => x.id)).toContain(r.id);
  });

  it('el administrador rechaza con motivo; cada diseñador ve solo sus solicitudes', async () => {
    const t = await setup();
    const r = (await t.D.post('/api/catalog/component-requests').set(CSRF).send({ name: 'No va' })).body;
    const d2 = await createCompanyWithUser('DESIGNER', t.slug);
    const D2 = await loginAgent(app, mail, d2.username, d2.password);
    expect((await D2.get('/api/catalog/component-requests')).body).toHaveLength(0);
    expect((await t.A.post(`/api/catalog/component-requests/${r.id}/reject`).set(CSRF).send({ note: 'Ya existe uno igual' })).status).toBe(204);
    const mine = (await t.D.get('/api/catalog/component-requests')).body[0];
    expect(mine).toMatchObject({ status: 'REJECTED', reviewNote: 'Ya existe uno igual' });
    expect((await t.V.get('/api/catalog/component-requests')).status).toBe(403);
    const otherCo = await createCompanyWithUser('ADMIN');
    const O = await loginAgent(app, mail, otherCo.username, otherCo.password);
    expect((await O.get('/api/catalog/component-requests')).body).toHaveLength(0);
  });
});
