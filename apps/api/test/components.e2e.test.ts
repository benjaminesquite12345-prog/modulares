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
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const SKP = Buffer.concat([Buffer.from([0xff, 0xfe, 0xff, 0x0e]), Buffer.from('SketchUp Model', 'utf16le'), Buffer.alloc(64)]);

async function setup() {
  const admin = await createCompanyWithUser('ADMIN');
  const designer = await createCompanyWithUser('DESIGNER', admin.slug);
  const sales = await createCompanyWithUser('SALES_ADVISOR', admin.slug);
  const A = await loginAgent(app, mail, admin.username, admin.password);
  const D = await loginAgent(app, mail, designer.username, designer.password);
  const S = await loginAgent(app, mail, sales.username, sales.password);
  const prefix = unique('P').slice(0, 12).toUpperCase();
  const cat = (await A.post('/api/catalog/categories').set(CSRF).send({ code: prefix, name: 'Categoría A' })).body;
  const cat2 = (await A.post('/api/catalog/categories').set(CSRF).send({ code: unique('Q').slice(0, 12), name: 'Categoría B' })).body;
  const mat = (await A.post('/api/catalog/materials').set(CSRF).send({ code: unique('m'), name: 'Material' })).body;
  return { A, D, S, cat, cat2, mat, prefix };
}

describe('componentes', () => {
  it('genera el código MODULARES con el prefijo de la categoría principal y un correlativo', async () => {
    const t = await setup();
    const mk = (extra: object = {}) =>
      t.A.post('/api/catalog/components').set(CSRF).send({ name: 'Pieza', categoryIds: [t.cat.id, t.cat2.id], materialId: t.mat.id, ...extra });
    const c1 = await mk();
    expect(c1.status).toBe(201);
    expect(c1.body.modularCode).toBe(`${t.prefix}-0001`);
    expect(c1.body.categories.map((c: { isPrimary: boolean }) => c.isPrimary)).toEqual([true, false]);
    expect(c1.body.referencePrice).toBeNull();
    // Un código manual que coincide con el siguiente correlativo se salta.
    expect((await mk({ modularCode: `${t.prefix}-0002` })).status).toBe(201);
    expect((await mk()).body.modularCode).toBe(`${t.prefix}-0003`);
    // Códigos únicos sin importar mayúsculas.
    expect((await mk({ modularCode: `${t.prefix.toLowerCase()}-0001` })).body.code).toBe('CODE_TAKEN');
  });

  it('el código de fabricación es opcional, único y buscable junto al código MODULARES', async () => {
    const t = await setup();
    const fab = unique('fab');
    const c = await t.A.post('/api/catalog/components').set(CSRF).send({ name: 'Con código', manufacturingCode: fab, categoryIds: [t.cat.id] });
    expect(c.body.manufacturingCode).toBe(fab.toUpperCase());
    const dup = await t.A.post('/api/catalog/components').set(CSRF).send({ name: 'Otro', manufacturingCode: fab, categoryIds: [t.cat.id] });
    expect(dup.body.code).toBe('MANUFACTURING_CODE_TAKEN');
    await t.A.post('/api/catalog/components').set(CSRF).send({ name: 'Sin código', categoryIds: [t.cat.id] });
    await t.A.post('/api/catalog/components').set(CSRF).send({ name: 'Sin código 2', categoryIds: [t.cat.id] });

    const byFab = await t.D.get(`/api/catalog/components?q=${fab}`);
    expect(byFab.body.map((x: { id: string }) => x.id)).toEqual([c.body.id]);
    const byMod = await t.D.get(`/api/catalog/components?q=${c.body.modularCode}`);
    expect(byMod.body.map((x: { id: string }) => x.id)).toEqual([c.body.id]);
    const byCat = await t.D.get(`/api/catalog/components?categoryId=${t.cat.id}`);
    expect(byCat.body).toHaveLength(3);
  });

  it('guarda solo las medidas escritas y rechaza valores no válidos', async () => {
    const t = await setup();
    const c = await t.A.post('/api/catalog/components').set(CSRF).send({ name: 'Medidas', categoryIds: [t.cat.id], dimensions: { lengthMm: 600, widthMm: '' } });
    expect(c.body.dimensions).toEqual({ lengthMm: 600 });
    const bad = await t.A.post('/api/catalog/components').set(CSRF).send({ name: 'Mal', categoryIds: [t.cat.id], dimensions: { lengthMm: 0 } });
    expect(bad.status).toBe(400);
  });

  it('editar queda auditado con antes y después; un componente archivado no se edita', async () => {
    const t = await setup();
    const c = (await t.A.post('/api/catalog/components').set(CSRF).send({ name: 'Original', categoryIds: [t.cat.id] })).body;
    const u = await t.A.patch(`/api/catalog/components/${c.id}`).set(CSRF).send({ name: 'Editado', categoryIds: [t.cat2.id], materialId: t.mat.id, modularCode: '' });
    expect(u.body).toMatchObject({ name: 'Editado', modularCode: c.modularCode });
    expect(u.body.categories.map((k: { id: string }) => k.id)).toEqual([t.cat2.id]);
    const audit = (await t.A.get('/api/admin/audit?limit=50')).body.find((e: { action: string; entityId: string }) => e.action === 'catalog.component_updated' && e.entityId === c.id);
    expect(audit.before.name).toBe('Original');
    expect(audit.after.name).toBe('Editado');

    await t.A.post(`/api/catalog/components/${c.id}/archive`).set(CSRF).send({});
    expect((await t.A.patch(`/api/catalog/components/${c.id}`).set(CSRF).send({ name: 'Xx', categoryIds: [t.cat.id] })).body.code).toBe('COMPONENT_ARCHIVED');
    expect((await t.D.get('/api/catalog/components')).body.map((x: { id: string }) => x.id)).not.toContain(c.id);
  });

  it('no acepta material ni categorías archivados o de otra empresa', async () => {
    const t = await setup();
    const other = await setup();
    expect((await t.A.post('/api/catalog/components').set(CSRF).send({ name: 'Xx', categoryIds: [other.cat.id] })).body.code).toBe('CATEGORY_NOT_FOUND');
    expect((await t.A.post('/api/catalog/components').set(CSRF).send({ name: 'Xx', categoryIds: [t.cat.id], materialId: other.mat.id })).body.code).toBe('MATERIAL_NOT_FOUND');
    await t.A.post(`/api/catalog/materials/${t.mat.id}/archive`).set(CSRF).send({});
    expect((await t.A.post('/api/catalog/components').set(CSRF).send({ name: 'Xx', categoryIds: [t.cat.id], materialId: t.mat.id })).body.code).toBe('MATERIAL_ARCHIVED');
  });

  it('solo el administrador crea o edita; el diseñador consulta; la asesora no ve nada', async () => {
    const t = await setup();
    const c = (await t.A.post('/api/catalog/components').set(CSRF).send({ name: 'Ficha', categoryIds: [t.cat.id] })).body;
    expect((await t.D.post('/api/catalog/components').set(CSRF).send({ name: 'No', categoryIds: [t.cat.id] })).status).toBe(403);
    expect((await t.D.patch(`/api/catalog/components/${c.id}`).set(CSRF).send({ name: 'No', categoryIds: [t.cat.id] })).status).toBe(403);
    expect((await t.D.get(`/api/catalog/components/${c.id}`)).status).toBe(200);
    expect((await t.S.get('/api/catalog/components')).status).toBe(403);
    expect((await t.S.get(`/api/catalog/components/${c.id}`)).status).toBe(403);
    const other = await setup();
    expect((await other.A.get(`/api/catalog/components/${c.id}`)).status).toBe(404);
  });

  it('archivos de la ficha: foto y dibujo, con tipo comprobado y acceso solo para quien ve el catálogo', async () => {
    const t = await setup();
    const c = (await t.A.post('/api/catalog/components').set(CSRF).send({ name: 'Con archivos', categoryIds: [t.cat.id] })).body;
    const png = (await t.A.post('/api/files').set(CSRF).attach('file', PNG, { filename: 'foto.png', contentType: 'image/png' })).body;
    const pdf = (await t.A.post('/api/files').set(CSRF).attach('file', PDF, { filename: 'plano.pdf', contentType: 'application/pdf' })).body;

    expect((await t.A.post(`/api/catalog/components/${c.id}/files`).set(CSRF).send({ fileId: pdf.id, fileType: 'PHOTO' })).body.code).toBe('FILE_TYPE_NOT_ALLOWED_FOR_SLOT');
    expect((await t.A.post(`/api/catalog/components/${c.id}/files`).set(CSRF).send({ fileId: pdf.id, fileType: 'MODEL_3D' })).body.code).toBe('FILE_TYPE_NOT_ALLOWED_FOR_SLOT');
    // SketchUp: el navegador lo envía como genérico; se reconoce por su contenido.
    const skp = await t.A.post('/api/files').set(CSRF).attach('file', SKP, { filename: 'modelo.skp', contentType: 'application/octet-stream' });
    expect(skp.status).toBe(201);
    expect(skp.body.mimeType).toBe('application/vnd.sketchup.skp');
    expect((await t.A.post(`/api/catalog/components/${c.id}/files`).set(CSRF).send({ fileId: skp.body.id, fileType: 'MODEL_3D' })).status).toBe(201);
    expect((await t.A.post(`/api/catalog/components/${c.id}/files`).set(CSRF).send({ fileId: skp.body.id, fileType: 'PHOTO' })).body.code).toBe('FILE_TYPE_NOT_ALLOWED_FOR_SLOT');
    // Un PDF renombrado a .skp no pasa.
    const fake = await t.A.post('/api/files').set(CSRF).attach('file', PDF, { filename: 'falso.skp', contentType: 'application/octet-stream' });
    expect(fake.body.code).toBe('FILE_TYPE_NOT_ALLOWED');
    expect((await t.A.post(`/api/catalog/components/${c.id}/files`).set(CSRF).send({ fileId: png.id, fileType: 'PHOTO' })).status).toBe(201);
    expect((await t.A.post(`/api/catalog/components/${c.id}/files`).set(CSRF).send({ fileId: pdf.id, fileType: 'DRAWING', versionLabel: 'Rev. A' })).status).toBe(201);
    expect((await t.A.post(`/api/catalog/components/${c.id}/files`).set(CSRF).send({ fileId: png.id, fileType: 'PHOTO' })).body.code).toBe('FILE_ALREADY_ATTACHED');

    const detail = (await t.D.get(`/api/catalog/components/${c.id}`)).body;
    expect(detail.files.map((f: { fileType: string; isPrimary: boolean }) => [f.fileType, f.isPrimary])).toEqual([
      ['DRAWING', true],
      ['MODEL_3D', true],
      ['PHOTO', true],
    ]);
    const photo = detail.files.find((f: { fileType: string }) => f.fileType === 'PHOTO');
    const url = await t.D.get(`/api/catalog/components/${c.id}/files/${photo.id}/url`);
    expect(url.body.url).toContain('/api/files/content/');

    // La asesora tiene files.read, pero no obtiene archivos del catálogo por la ruta genérica.
    expect((await t.S.get(`/api/files/${png.id}/url`)).status).toBe(404);
    expect((await t.S.get(`/api/catalog/components/${c.id}/files/${photo.id}/url`)).status).toBe(403);

    // Segunda foto y cambio de principal.
    const png2 = (await t.A.post('/api/files').set(CSRF).attach('file', PNG, { filename: 'foto2.png', contentType: 'image/png' })).body;
    await t.A.post(`/api/catalog/components/${c.id}/files`).set(CSRF).send({ fileId: png2.id, fileType: 'PHOTO' });
    expect((await t.A.post(`/api/catalog/components/${c.id}/files`).set(CSRF).send({ fileId: png2.id, fileType: 'PHOTO', isPrimary: true })).status).toBe(201);
    const photos = (await t.D.get(`/api/catalog/components/${c.id}`)).body.files.filter((f: { fileType: string }) => f.fileType === 'PHOTO');
    expect(photos.map((f: { fileId: string; isPrimary: boolean }) => [f.fileId, f.isPrimary])).toEqual([[png2.id, true], [png.id, false]]);

    expect((await t.A.post(`/api/catalog/components/${c.id}/files/${photo.id}/remove`).set(CSRF).send({})).status).toBe(204);
    expect((await t.D.get(`/api/catalog/components/${c.id}`)).body.files).toHaveLength(3);
    expect((await t.D.get(`/api/catalog/components/${c.id}/files/${photo.id}/url`)).status).toBe(404);
  });
});
