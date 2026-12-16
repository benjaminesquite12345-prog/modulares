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
  const designer2 = await createCompanyWithUser('DESIGNER', admin.slug);
  const supervisor = await createCompanyWithUser('SUPERVISOR', admin.slug);
  const A = await loginAgent(app, mail, admin.username, admin.password);
  const D = await loginAgent(app, mail, designer.username, designer.password);
  const D2 = await loginAgent(app, mail, designer2.username, designer2.password);
  const V = await loginAgent(app, mail, supervisor.username, supervisor.password);
  const cat = (await A.post('/api/catalog/categories').set(CSRF).send({ code: unique('K').slice(0, 12), name: 'Categoría' })).body;
  const mk = async (name: string) => (await A.post('/api/catalog/components').set(CSRF).send({ name, categoryIds: [cat.id] })).body as { id: string };
  const c1 = await mk('Tapa');
  const c2 = await mk('Pata');
  const m = (
    await A.post('/api/modules')
      .set(CSRF)
      .send({ name: 'Estación doble', version: { dimensions: { lengthMm: 1200 }, seatCount: 2, components: [{ componentId: c1.id, quantity: 2 }, { componentId: c2.id, quantity: 4 }] } })
  ).body as { id: string; moduleCode: string };
  return { A, D, D2, V, c1, c2, m };
}

type T = Awaited<ReturnType<typeof setup>>;
const draftBody = (t: T, quantity: number) => ({
  name: 'Estación doble con faldón',
  familyId: null,
  description: null,
  version: { dimensions: { lengthMm: 1200 }, seatCount: 2, changeNote: 'Más patas', components: [{ componentId: t.c1.id, quantity: 2 }, { componentId: t.c2.id, quantity }] },
});

describe('borradores de módulos', () => {
  it('el diseñador duplica, ajusta en privado y envía; nadie más ve el borrador privado', async () => {
    const t = await setup();
    const d = await t.D.post(`/api/modules/${t.m.id}/duplicate`).set(CSRF);
    expect(d.status).toBe(201);
    expect(d.body).toMatchObject({ moduleCode: null, publicationStatus: 'PRIVATE', source: { moduleId: t.m.id, moduleCode: t.m.moduleCode, versionNumber: 1 } });
    expect(d.body.components).toHaveLength(2);
    const id = d.body.id as string;
    // Privado: solo su autor.
    expect((await t.A.get(`/api/modules/${id}`)).status).toBe(404);
    expect((await t.D2.get(`/api/modules/${id}`)).status).toBe(404);
    expect((await t.D2.put(`/api/modules/${id}/draft`).set(CSRF).send(draftBody(t, 6))).status).toBe(404);
    expect((await t.D.get('/api/modules')).body.map((m: { id: string }) => m.id)).toEqual([t.m.id]);
    expect((await t.D.get('/api/modules?status=MINE')).body.map((m: { id: string }) => m.id)).toEqual([id]);
    // Ajuste.
    const s = await t.D.put(`/api/modules/${id}/draft`).set(CSRF).send(draftBody(t, 6));
    expect(s.status).toBe(200);
    expect(s.body.components.map((c: { quantity: number }) => c.quantity)).toEqual([2, 6]);
    expect(s.body).toMatchObject({ name: 'Estación doble con faldón', versionNumber: 1 });
    // El oficial no cambia.
    expect((await t.D.get(`/api/modules/${t.m.id}`)).body.components.map((c: { quantity: number }) => c.quantity)).toEqual([2, 4]);
    // Supervisor no puede duplicar.
    expect((await t.V.post(`/api/modules/${t.m.id}/duplicate`).set(CSRF)).status).toBe(403);
    // Enviar: ya no se edita y el administrador lo ve.
    expect((await t.D.post(`/api/modules/${id}/submit`).set(CSRF)).body.publicationStatus).toBe('PENDING');
    expect((await t.D.put(`/api/modules/${id}/draft`).set(CSRF).send(draftBody(t, 8))).body.code).toBe('INVALID_STATE');
    expect((await t.A.get('/api/modules?status=PENDING')).body.map((m: { id: string; createdBy: { id: string } }) => m.id)).toEqual([id]);
    expect((await t.D2.get('/api/modules?status=PENDING')).body).toHaveLength(0);
    expect((await t.A.get(`/api/modules/${id}`)).status).toBe(200);
  });

  it('rechazar devuelve el borrador con nota; aprobar como versión nueva del módulo de origen', async () => {
    const t = await setup();
    const id = (await t.D.post(`/api/modules/${t.m.id}/duplicate`).set(CSRF)).body.id as string;
    await t.D.put(`/api/modules/${id}/draft`).set(CSRF).send(draftBody(t, 6));
    await t.D.post(`/api/modules/${id}/submit`).set(CSRF);
    expect((await t.D.post(`/api/modules/${id}/approve`).set(CSRF).send({ as: 'NEW_VERSION' })).status).toBe(403);
    expect((await t.A.post(`/api/modules/${id}/reject`).set(CSRF).send({ note: 'Revisa la cantidad de patas' })).status).toBe(204);
    const back = (await t.D.get(`/api/modules/${id}`)).body;
    expect(back).toMatchObject({ publicationStatus: 'PRIVATE', reviewNote: 'Revisa la cantidad de patas' });
    expect((await t.A.get(`/api/modules/${id}`)).status).toBe(404);
    await t.D.post(`/api/modules/${id}/submit`).set(CSRF);
    const ap = await t.A.post(`/api/modules/${id}/approve`).set(CSRF).send({ as: 'NEW_VERSION' });
    expect(ap.status).toBe(200);
    expect(ap.body).toMatchObject({ id: t.m.id, moduleCode: t.m.moduleCode, versionNumber: 2 });
    expect(ap.body.components.map((c: { quantity: number }) => c.quantity)).toEqual([2, 6]);
    expect(ap.body.versions.map((v: { versionNumber: number }) => v.versionNumber)).toEqual([2, 1]);
    expect((await t.A.get(`/api/modules/${t.m.id}?version=1`)).body.components.map((c: { quantity: number }) => c.quantity)).toEqual([2, 4]);
    expect((await t.A.get(`/api/modules/${id}`)).body.publicationStatus).toBe('MERGED');
    expect((await t.D.get('/api/modules?status=MINE')).body).toHaveLength(0);
    expect((await t.A.post(`/api/modules/${id}/approve`).set(CSRF).send({ as: 'NEW_VERSION' })).status).toBe(404);
    const audit = (await t.A.get('/api/admin/audit?limit=50')).body.map((e: { action: string }) => e.action);
    expect(audit).toEqual(expect.arrayContaining(['module.duplicated', 'module.draft_saved', 'module.submitted', 'module.draft_rejected', 'module.draft_approved']));
  });

  it('aprobar como módulo nuevo le da su código; descartar lo saca de la lista', async () => {
    const t = await setup();
    const id = (await t.D.post(`/api/modules/${t.m.id}/duplicate`).set(CSRF)).body.id as string;
    await t.D.post(`/api/modules/${id}/submit`).set(CSRF);
    const ap = await t.A.post(`/api/modules/${id}/approve`).set(CSRF).send({ as: 'NEW_MODULE' });
    expect(ap.body).toMatchObject({ id, moduleCode: 'MOD-0002', publicationStatus: 'PUBLISHED', versionNumber: 1 });
    expect(ap.body.version.approvedBy).toBeTruthy();
    expect((await t.V.get('/api/modules')).body).toHaveLength(2);
    // Versión aprobada: el desglose ya no se toca, ni siquiera por PUT.
    expect((await t.D.put(`/api/modules/${id}/draft`).set(CSRF).send(draftBody(t, 6))).status).toBe(404);

    const id2 = (await t.D.post(`/api/modules/${t.m.id}/duplicate`).set(CSRF)).body.id as string;
    expect((await t.D2.post(`/api/modules/${id2}/discard`).set(CSRF)).status).toBe(404);
    expect((await t.D.post(`/api/modules/${id2}/discard`).set(CSRF)).status).toBe(204);
    expect((await t.D.get('/api/modules?status=MINE')).body).toHaveLength(0);
    expect((await t.D.get(`/api/modules/${id2}`)).status).toBe(404);
  });
});
