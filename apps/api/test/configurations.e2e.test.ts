import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { MailService } from '../src/mail/mail.service';
import { CSRF, createCompanyWithUser, loginAgent, owner, startApp, unique } from './helpers';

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
  const sales = await createCompanyWithUser('SALES_ADVISOR', admin.slug);
  const A = await loginAgent(app, mail, admin.username, admin.password);
  const D = await loginAgent(app, mail, designer.username, designer.password);
  const D2 = await loginAgent(app, mail, designer2.username, designer2.password);
  const V = await loginAgent(app, mail, supervisor.username, supervisor.password);
  const S = await loginAgent(app, mail, sales.username, sales.password);
  const cat = (await A.post('/api/catalog/categories').set(CSRF).send({ code: unique('K').slice(0, 12), name: 'Categoría' })).body;
  const mk = async (name: string) => (await A.post('/api/catalog/components').set(CSRF).send({ name, categoryIds: [cat.id] })).body as { id: string };
  const top = await mk('Tapa');
  const leg = await mk('Pata');
  const panel = await mk('Panel divisor');
  const mod = (
    await A.post('/api/modules')
      .set(CSRF)
      .send({ name: 'Estación doble', version: { dimensions: { lengthMm: 1200 }, seatCount: 2, components: [{ componentId: top.id, quantity: 2 }, { componentId: leg.id, quantity: 4, isAccessory: false }] } })
  ).body as { id: string; versionId: string; moduleCode: string };
  return { A, D, D2, V, S, top, leg, panel, mod };
}
type T = Awaited<ReturnType<typeof setup>>;

const content = (t: T, qty = 2, extra: object = {}) => ({
  dimensions: { lengthMm: 2400, widthMm: 1400 },
  seatCount: 4,
  modules: [{ moduleVersionId: t.mod.versionId, quantity: qty }],
  components: [{ componentId: t.panel.id, quantity: 1 }],
  ...extra,
});
const official = (t: T, extra: object = {}) => ({ name: 'Isla de 4 puestos', arrangementType: 'ISLAND', version: content(t), ...extra });
const draft = (t: T, qty: number, kind?: 'PRIVATE' | 'TEST') => ({ ...(kind ? { kind } : {}), name: 'Isla de 6 puestos', arrangementType: 'ISLAND', familyId: null, version: content(t, qty) });

describe('configuraciones', () => {
  it('el administrador crea una configuración oficial; el desglose total suma módulos × cantidad + directos', async () => {
    const t = await setup();
    const r = await t.A.post('/api/configurations').set(CSRF).send(official(t));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ configurationCode: 'CONF-0001', arrangementType: 'ISLAND', moduleCount: 2, seatCount: 4, versionNumber: 1, price: null, expiresAt: null });
    expect(r.body.modules[0]).toMatchObject({ module: { id: t.mod.id }, versionNumber: 1, quantity: 2, newerVersion: null });
    const q = Object.fromEntries(r.body.bom.map((b: { component: { name: string }; quantity: number }) => [b.component.name, b.quantity]));
    expect(q).toEqual({ Tapa: 4, Pata: 8, 'Panel divisor': 1 });
    // Solo enfrentadas e isla.
    expect((await t.A.post('/api/configurations').set(CSRF).send(official(t, { arrangementType: 'L' }))).status).toBe(400);
    expect((await t.A.post('/api/configurations').set(CSRF).send(official(t, { version: content(t, 2, { modules: [] }) }))).status).toBe(400);
    expect((await t.D.post('/api/configurations').set(CSRF).send(official(t))).status).toBe(403);
    expect((await t.S.get('/api/configurations')).status).toBe(403);
    // Una versión nueva del módulo se señala, sin cambiar la configuración.
    await t.A.post(`/api/modules/${t.mod.id}/versions`).set(CSRF).send({ components: [{ componentId: t.top.id, quantity: 1 }] });
    const again = (await t.V.get(`/api/configurations/${r.body.id}`)).body;
    expect(again.modules[0]).toMatchObject({ versionNumber: 1, newerVersion: 2 });
    expect(again.bom.find((b: { component: { name: string } }) => b.component.name === 'Tapa').quantity).toBe(4);
    // Un módulo en borrador no se puede usar.
    const modDraft = (await t.D.post(`/api/modules/${t.mod.id}/duplicate`).set(CSRF)).body;
    expect((await t.A.post('/api/configurations').set(CSRF).send(official(t, { version: content(t, 1, { modules: [{ moduleVersionId: modDraft.versionId, quantity: 1 }] }) }))).body.code).toBe('MODULE_NOT_FOUND');
  });

  it('borrador privado: duplicar, ajustar, enviar y aprobar como versión nueva', async () => {
    const t = await setup();
    const c = (await t.A.post('/api/configurations').set(CSRF).send(official(t))).body;
    const d = await t.D.post(`/api/configurations/${c.id}/duplicate`).set(CSRF).send({ kind: 'PRIVATE' });
    expect(d.body).toMatchObject({ configurationCode: null, publicationStatus: 'PRIVATE', source: { configurationId: c.id, versionNumber: 1 } });
    const id = d.body.id as string;
    expect((await t.A.get(`/api/configurations/${id}`)).status).toBe(404);
    expect((await t.D2.get(`/api/configurations/${id}`)).status).toBe(404);
    expect((await t.D.put(`/api/configurations/${id}/draft`).set(CSRF).send(draft(t, 3))).body.moduleCount).toBe(3);
    expect((await t.D.get('/api/configurations?status=MINE')).body.map((x: { id: string }) => x.id)).toEqual([id]);
    await t.D.post(`/api/configurations/${id}/submit`).set(CSRF);
    expect((await t.D.put(`/api/configurations/${id}/draft`).set(CSRF).send(draft(t, 4))).body.code).toBe('INVALID_STATE');
    expect((await t.A.get('/api/configurations?status=PENDING')).body).toHaveLength(1);
    const ap = await t.A.post(`/api/configurations/${id}/approve`).set(CSRF).send({ as: 'NEW_VERSION' });
    expect(ap.body).toMatchObject({ id: c.id, configurationCode: 'CONF-0001', versionNumber: 2, moduleCount: 3, name: 'Isla de 4 puestos' });
    expect((await t.A.get(`/api/configurations/${c.id}?version=1`)).body.moduleCount).toBe(2);
    expect((await t.A.get(`/api/configurations/${id}`)).body.publicationStatus).toBe('MERGED');
  });

  it('prueba: vence a los 30 días, solo la ve su autor y al publicarla avisa al administrador', async () => {
    const t = await setup();
    const r = await t.D.post('/api/configurations/drafts').set(CSRF).send(draft(t, 3, 'TEST'));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ publicationStatus: 'TEST', configurationCode: null, expired: false });
    const days = (new Date(r.body.expiresAt).getTime() - Date.now()) / 86400000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThanOrEqual(30);
    const id = r.body.id as string;
    expect((await t.A.get(`/api/configurations/${id}`)).status).toBe(404);
    expect((await t.D.get('/api/configurations?status=TESTS')).body).toHaveLength(1);
    expect((await t.D.post(`/api/configurations/${id}/submit`).set(CSRF)).body.code).toBe('INVALID_STATE');
    expect((await t.D2.post(`/api/configurations/${id}/publish-test`).set(CSRF)).status).toBe(404);
    const p = await t.D.post(`/api/configurations/${id}/publish-test`).set(CSRF);
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ configurationCode: 'CONF-0001', publicationStatus: 'PUBLISHED', publishedFromTest: true, expiresAt: null });
    expect(p.body.version.approvedBy).toBeTruthy();
    const n = (await t.A.get('/api/notifications')).body;
    expect(n.unread).toBe(1);
    expect(n.items[0]).toMatchObject({ notificationType: 'configuration.test_published', entityId: id, body: 'Isla de 6 puestos' });
    expect((await t.V.get('/api/notifications')).body.unread).toBe(0);
    expect((await t.D.get('/api/notifications')).body.unread).toBe(0);
    await t.A.post(`/api/notifications/${n.items[0].id}/read`).set(CSRF);
    expect((await t.A.get('/api/notifications')).body.unread).toBe(0);
    expect((await t.V.get('/api/configurations')).body.map((x: { id: string }) => x.id)).toEqual([id]);
  });

  it('una prueba vencida no se edita ni se publica; sí se descarta', async () => {
    const t = await setup();
    const id = (await t.D.post('/api/configurations/drafts').set(CSRF).send(draft(t, 1, 'TEST'))).body.id as string;
    const db = await owner();
    await db.query(`update furniture_configurations set expires_at = now() - interval '1 minute' where id = $1`, [id]);
    await db.end();
    expect((await t.D.get(`/api/configurations/${id}`)).body.expired).toBe(true);
    expect((await t.D.put(`/api/configurations/${id}/draft`).set(CSRF).send(draft(t, 2))).body.code).toBe('TEST_EXPIRED');
    expect((await t.D.post(`/api/configurations/${id}/publish-test`).set(CSRF)).body.code).toBe('TEST_EXPIRED');
    expect((await t.D.post(`/api/configurations/${id}/discard`).set(CSRF)).status).toBe(204);
    expect((await t.D.get('/api/configurations?status=TESTS')).body).toHaveLength(0);
  });

  it('comparador: de 2 a 4 configuraciones visibles', async () => {
    const t = await setup();
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push((await t.A.post('/api/configurations').set(CSRF).send(official(t))).body.id);
    const r = await t.V.get(`/api/configurations/compare?ids=${ids.slice(0, 4).join(',')}`);
    expect(r.status).toBe(200);
    expect(r.body.map((c: { configurationCode: string }) => c.configurationCode)).toEqual(['CONF-0001', 'CONF-0002', 'CONF-0003', 'CONF-0004']);
    expect((await t.V.get(`/api/configurations/compare?ids=${ids.join(',')}`)).status).toBe(400);
    expect((await t.V.get(`/api/configurations/compare?ids=${ids[0]}`)).status).toBe(400);
    const priv = (await t.D.post(`/api/configurations/${ids[0]}/duplicate`).set(CSRF).send({ kind: 'PRIVATE' })).body.id;
    expect((await t.V.get(`/api/configurations/compare?ids=${ids[0]},${priv}`)).status).toBe(404);
    expect((await t.S.get(`/api/configurations/compare?ids=${ids[0]},${ids[1]}`)).status).toBe(403);
  });
});
