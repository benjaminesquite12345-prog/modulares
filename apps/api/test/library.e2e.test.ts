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
  const supervisor = await createCompanyWithUser('SUPERVISOR', admin.slug);
  const sales = await createCompanyWithUser('SALES_ADVISOR', admin.slug);
  const A = await loginAgent(app, mail, admin.username, admin.password);
  const D = await loginAgent(app, mail, designer.username, designer.password);
  const V = await loginAgent(app, mail, supervisor.username, supervisor.password);
  const S = await loginAgent(app, mail, sales.username, sales.password);
  const cat = (await A.post('/api/catalog/categories').set(CSRF).send({ code: unique('L').slice(0, 12), name: 'Categoría' })).body;
  const mk = async (name: string, dimensions: object = {}) =>
    (await A.post('/api/catalog/components').set(CSRF).send({ name, categoryIds: [cat.id], dimensions })).body as { id: string };
  const c1 = await mk('Corto', { lengthMm: 600, heightMm: 720 });
  const c2 = await mk('Largo', { lengthMm: 1800, heightMm: 720 });
  const c3 = await mk('Sin medidas');
  return { A, D, V, S, c1, c2, c3 };
}

const ids = (r: { body: Array<{ id: string }> }) => r.body.map((x) => x.id).sort();

describe('biblioteca: búsqueda, favoritos y comparador', () => {
  it('filtra por rangos de medidas sin incluir componentes sin esa medida', async () => {
    const t = await setup();
    expect(ids(await t.D.get('/api/catalog/components?min_lengthMm=1000'))).toEqual([t.c2.id]);
    expect(ids(await t.D.get('/api/catalog/components?max_lengthMm=1000'))).toEqual([t.c1.id]);
    expect(ids(await t.D.get('/api/catalog/components?min_heightMm=700&max_heightMm=720'))).toEqual([t.c1.id, t.c2.id].sort());
    expect((await t.D.get('/api/catalog/components?min_lengthMm=-5')).status).toBe(400);
  });

  it('filtra los que tienen imagen de referencia y devuelve su miniatura', async () => {
    const t = await setup();
    const up = await t.A.post('/api/files').set(CSRF).attach('file', PNG, { filename: 'foto.png', contentType: 'image/png' });
    await t.A.post(`/api/catalog/components/${t.c1.id}/files`).set(CSRF).send({ fileId: up.body.id, fileType: 'PHOTO' });
    const r = await t.D.get('/api/catalog/components?hasPhoto=true');
    expect(ids(r)).toEqual([t.c1.id]);
    expect(r.body[0].thumbnailUrl).toMatch(/^http/);
    const all = await t.D.get('/api/catalog/components');
    expect(all.body.find((x: { id: string }) => x.id === t.c2.id).thumbnailUrl).toBeNull();
  });

  it('cada persona tiene su propia lista de favoritos', async () => {
    const t = await setup();
    expect((await t.D.post(`/api/catalog/components/${t.c1.id}/favorite`).set(CSRF)).body).toEqual({ isFavorite: true });
    expect((await t.D.post(`/api/catalog/components/${t.c1.id}/favorite`).set(CSRF)).status).toBe(200); // repetir no falla
    await t.V.post(`/api/catalog/components/${t.c2.id}/favorite`).set(CSRF);
    expect(ids(await t.D.get('/api/catalog/components?favorites=true'))).toEqual([t.c1.id]);
    expect(ids(await t.V.get('/api/catalog/components?favorites=true'))).toEqual([t.c2.id]);
    expect((await t.D.get(`/api/catalog/components/${t.c1.id}`)).body.isFavorite).toBe(true);
    expect((await t.V.get(`/api/catalog/components/${t.c1.id}`)).body.isFavorite).toBe(false);
    await t.D.post(`/api/catalog/components/${t.c1.id}/unfavorite`).set(CSRF);
    expect((await t.D.get('/api/catalog/components?favorites=true')).body).toHaveLength(0);
    expect((await t.S.post(`/api/catalog/components/${t.c1.id}/favorite`).set(CSRF)).status).toBe(403);
    const other = await createCompanyWithUser('ADMIN');
    const O = await loginAgent(app, mail, other.username, other.password);
    expect((await O.post(`/api/catalog/components/${t.c1.id}/favorite`).set(CSRF)).status).toBe(404);
  });

  it('compara de 2 a 4 componentes de la empresa, en el orden pedido', async () => {
    const t = await setup();
    const fam = (await t.A.post('/api/catalog/families').set(CSRF).send({ code: unique('f').slice(0, 12), name: 'Familia' })).body;
    await t.D.post(`/api/catalog/components/${t.c2.id}/compatibilities`).set(CSRF).send({ familyId: fam.id });
    const r = await t.D.get(`/api/catalog/components/compare?ids=${t.c2.id},${t.c1.id}`);
    expect(r.status).toBe(200);
    expect(r.body.map((x: { name: string }) => x.name)).toEqual(['Largo', 'Corto']);
    expect(r.body[0].families.map((f: { id: string }) => f.id)).toEqual([fam.id]);
    expect(r.body[0].referencePrice).toBeNull();
    const five = Array.from({ length: 5 }, () => t.c1.id).join(',');
    expect((await t.D.get(`/api/catalog/components/compare?ids=${five}`)).status).toBe(400);
    expect((await t.D.get(`/api/catalog/components/compare?ids=${t.c1.id}`)).status).toBe(400);
    expect((await t.D.get(`/api/catalog/components/compare?ids=${t.c1.id},${t.c1.id}`)).status).toBe(400);
    expect((await t.S.get(`/api/catalog/components/compare?ids=${t.c1.id},${t.c2.id}`)).status).toBe(403);
    const other = await createCompanyWithUser('ADMIN');
    const O = await loginAgent(app, mail, other.username, other.password);
    expect((await O.get(`/api/catalog/components/compare?ids=${t.c1.id},${t.c2.id}`)).status).toBe(404);
  });
});
