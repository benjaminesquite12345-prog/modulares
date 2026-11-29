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

async function team() {
  const admin = await createCompanyWithUser('ADMIN');
  const designer = await createCompanyWithUser('DESIGNER', admin.slug);
  const supervisor = await createCompanyWithUser('SUPERVISOR', admin.slug);
  const sales = await createCompanyWithUser('SALES_ADVISOR', admin.slug);
  return {
    admin: await loginAgent(app, mail, admin.username, admin.password),
    designer: await loginAgent(app, mail, designer.username, designer.password),
    supervisor: await loginAgent(app, mail, supervisor.username, supervisor.password),
    sales: await loginAgent(app, mail, sales.username, sales.password),
    adminInfo: admin,
  };
}

describe('materiales', () => {
  it('el administrador crea, edita, archiva y recupera; todo queda auditado', async () => {
    const t = await team();
    const code = unique('mat');
    const created = await t.admin.post('/api/catalog/materials').set(CSRF).send({ code, name: 'Material de prueba', description: '' });
    expect(created.status).toBe(201);
    expect(created.body.code).toBe(code.toUpperCase());
    expect(created.body.description).toBeNull();
    const id = created.body.id as string;

    const dup = await t.admin.post('/api/catalog/materials').set(CSRF).send({ code: code.toLowerCase(), name: 'Otro' });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('CODE_TAKEN');

    const upd = await t.admin.patch(`/api/catalog/materials/${id}`).set(CSRF).send({ code, name: 'Material renombrado' });
    expect(upd.body.name).toBe('Material renombrado');

    expect((await t.admin.post(`/api/catalog/materials/${id}/archive`).set(CSRF).send({})).body.status).toBe('ARCHIVED');
    const active = await t.admin.get('/api/catalog/materials');
    expect(active.body.map((m: { id: string }) => m.id)).not.toContain(id);
    const all = await t.admin.get('/api/catalog/materials?status=ALL');
    expect(all.body.map((m: { id: string }) => m.id)).toContain(id);
    expect((await t.admin.post(`/api/catalog/materials/${id}/restore`).set(CSRF).send({})).body.status).toBe('ACTIVE');

    const audit = await t.admin.get('/api/admin/audit?limit=50');
    const actions = audit.body.filter((e: { entityId: string }) => e.entityId === id).map((e: { action: string }) => e.action);
    expect(actions).toEqual(expect.arrayContaining(['catalog.material_created', 'catalog.material_updated', 'catalog.material_archived', 'catalog.material_restored']));
  });

  it('busca por código o nombre sin tratar % como comodín', async () => {
    const t = await team();
    await t.admin.post('/api/catalog/materials').set(CSRF).send({ code: unique('busca'), name: 'Melamina blanca' });
    expect((await t.admin.get('/api/catalog/materials?q=melamina')).body).toHaveLength(1);
    expect((await t.admin.get('/api/catalog/materials?q=%25')).body).toHaveLength(0);
  });

  it('diseñador y supervisor consultan pero no modifican; la asesora de ventas no ve el catálogo', async () => {
    const t = await team();
    expect((await t.designer.get('/api/catalog/materials')).status).toBe(200);
    expect((await t.supervisor.get('/api/catalog/materials')).status).toBe(200);
    expect((await t.sales.get('/api/catalog/materials')).status).toBe(403);
    expect((await t.sales.get('/api/catalog/categories')).status).toBe(403);
    for (const agent of [t.designer, t.supervisor, t.sales]) {
      expect((await agent.post('/api/catalog/materials').set(CSRF).send({ code: unique('x'), name: 'No permitido' })).status).toBe(403);
      expect((await agent.post('/api/catalog/categories').set(CSRF).send({ code: unique('x'), name: 'No permitido' })).status).toBe(403);
    }
  });

  it('otra empresa no ve ni modifica los materiales', async () => {
    const a = await team();
    const b = await team();
    const m = await a.admin.post('/api/catalog/materials').set(CSRF).send({ code: unique('priv'), name: 'Privado' });
    expect((await b.admin.get('/api/catalog/materials?status=ALL')).body.map((x: { id: string }) => x.id)).not.toContain(m.body.id);
    expect((await b.admin.patch(`/api/catalog/materials/${m.body.id}`).set(CSRF).send({ code: 'HACK', name: 'Hack' })).status).toBe(404);
    expect((await b.admin.post(`/api/catalog/materials/${m.body.id}/archive`).set(CSRF).send({})).status).toBe(404);
    // El mismo código puede existir en otra empresa.
    expect((await b.admin.post('/api/catalog/materials').set(CSRF).send({ code: m.body.code, name: 'Propio' })).status).toBe(201);
  });
});

describe('categorías', () => {
  it('árbol de varios niveles sin ciclos; archivar exige archivar antes las subcategorías', async () => {
    const t = await team();
    const mk = (parentId: string | null) =>
      t.admin.post('/api/catalog/categories').set(CSRF).send({ code: unique('c'), name: `Cat ${unique('')}`, parentId });
    const root = (await mk(null)).body;
    const child = (await mk(root.id)).body;
    const grand = (await mk(child.id)).body;
    expect(grand.parentId).toBe(child.id);

    const cycle = await t.admin.patch(`/api/catalog/categories/${root.id}`).set(CSRF).send({ code: root.code, name: root.name, parentId: grand.id });
    expect(cycle.body.code).toBe('CATEGORY_CYCLE');
    const self = await t.admin.patch(`/api/catalog/categories/${root.id}`).set(CSRF).send({ code: root.code, name: root.name, parentId: root.id });
    expect(self.body.code).toBe('CATEGORY_CYCLE');

    expect((await t.admin.post(`/api/catalog/categories/${child.id}/archive`).set(CSRF).send({})).body.code).toBe('CATEGORY_HAS_ACTIVE_CHILDREN');
    expect((await t.admin.post(`/api/catalog/categories/${grand.id}/archive`).set(CSRF).send({})).status).toBe(200);
    expect((await t.admin.post(`/api/catalog/categories/${child.id}/archive`).set(CSRF).send({})).status).toBe(200);
    expect((await mk(child.id)).body.code).toBe('CATEGORY_PARENT_ARCHIVED');
    expect((await t.admin.post(`/api/catalog/categories/${grand.id}/restore`).set(CSRF).send({})).body.code).toBe('CATEGORY_PARENT_ARCHIVED');

    const list = await t.designer.get('/api/catalog/categories');
    expect(list.body.map((c: { id: string }) => c.id)).toEqual(expect.arrayContaining([root.id]));
    expect(list.body.map((c: { id: string }) => c.id)).not.toContain(child.id);
  });

  it('no acepta una categoría superior de otra empresa', async () => {
    const a = await team();
    const b = await team();
    const foreign = (await b.admin.post('/api/catalog/categories').set(CSRF).send({ code: unique('f'), name: 'Ajena' })).body;
    const r = await a.admin.post('/api/catalog/categories').set(CSRF).send({ code: unique('m'), name: 'Mía', parentId: foreign.id });
    expect(r.body.code).toBe('CATEGORY_PARENT_NOT_FOUND');
  });
});

describe('propuestas de categoría', () => {
  it('el diseñador propone; el administrador aprueba y se crea la categoría', async () => {
    const t = await team();
    const parent = (await t.admin.post('/api/catalog/categories').set(CSRF).send({ code: unique('p'), name: 'Superior' })).body;
    const p = await t.designer.post('/api/catalog/category-proposals').set(CSRF).send({ name: 'Nueva propuesta', parentId: parent.id });
    expect(p.status).toBe(201);

    const mine = await t.designer.get('/api/catalog/category-proposals');
    expect(mine.body).toHaveLength(1);
    expect(mine.body[0].parentName).toBe('Superior');
    expect((await t.designer.post(`/api/catalog/category-proposals/${p.body.id}/approve`).set(CSRF).send({ code: 'X' })).status).toBe(403);

    const pending = await t.admin.get('/api/catalog/category-proposals?status=PENDING');
    expect(pending.body.map((x: { id: string }) => x.id)).toContain(p.body.id);
    const code = unique('np');
    const ok = await t.admin.post(`/api/catalog/category-proposals/${p.body.id}/approve`).set(CSRF).send({ code });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ name: 'Nueva propuesta', parentId: parent.id, code: code.toUpperCase() });

    const again = await t.admin.post(`/api/catalog/category-proposals/${p.body.id}/approve`).set(CSRF).send({ code: unique('np') });
    expect(again.body.code).toBe('PROPOSAL_ALREADY_REVIEWED');
    const after = await t.designer.get('/api/catalog/category-proposals');
    expect(after.body[0]).toMatchObject({ status: 'APPROVED', createdCategoryId: ok.body.id });
  });

  it('el rechazo exige motivo y lo muestra a quien propuso; el supervisor no propone', async () => {
    const t = await team();
    const p = await t.designer.post('/api/catalog/category-proposals').set(CSRF).send({ name: 'Rechazable' });
    expect((await t.admin.post(`/api/catalog/category-proposals/${p.body.id}/reject`).set(CSRF).send({})).status).toBe(400);
    expect((await t.admin.post(`/api/catalog/category-proposals/${p.body.id}/reject`).set(CSRF).send({ note: 'Ya existe una similar' })).status).toBe(204);
    const mine = await t.designer.get('/api/catalog/category-proposals');
    expect(mine.body[0]).toMatchObject({ status: 'REJECTED', reviewNote: 'Ya existe una similar' });

    expect((await t.supervisor.post('/api/catalog/category-proposals').set(CSRF).send({ name: 'No' })).status).toBe(403);
    expect((await t.supervisor.get('/api/catalog/category-proposals')).status).toBe(403);
  });

  it('una aprobación con código repetido no crea nada y la propuesta sigue pendiente', async () => {
    const t = await team();
    const existing = (await t.admin.post('/api/catalog/categories').set(CSRF).send({ code: unique('dup'), name: 'Existente' })).body;
    const p = await t.designer.post('/api/catalog/category-proposals').set(CSRF).send({ name: 'Choca' });
    const r = await t.admin.post(`/api/catalog/category-proposals/${p.body.id}/approve`).set(CSRF).send({ code: existing.code });
    expect(r.body.code).toBe('CODE_TAKEN');
    const pending = await t.admin.get('/api/catalog/category-proposals?status=PENDING');
    expect(pending.body.map((x: { id: string }) => x.id)).toContain(p.body.id);
  });
});
