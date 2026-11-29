import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { CSRF, createCompanyWithUser, startApp, unique } from './helpers';

/**
 * Entorno de revisión gratuito: sin proveedor de correo (códigos en pantalla)
 * y archivos guardados en la base de datos.
 */
let app: NestExpressApplication;
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  ({ app } = await startApp({ MAIL_TRANSPORT: 'screen', STORAGE_DRIVER: 'db' }));
});
afterAll(async () => {
  await app?.close();
});

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');

async function login(identifier: string, password: string) {
  const agent = request.agent(app.getHttpServer());
  const r1 = await agent.post('/api/auth/login').set(CSRF).send({ identifier, password });
  expect(r1.body.reviewCode).toMatch(/^\d{6}$/);
  const r2 = await agent.post('/api/auth/verify-code').set(CSRF).send({ challengeId: r1.body.challengeId, code: r1.body.reviewCode });
  expect(r2.status).toBe(200);
  return agent;
}

describe('modo revisión', () => {
  it('la salud informa el modo revisión', async () => {
    expect((await http().get('/api/health')).body).toEqual({ status: 'ok', reviewMode: true });
  });

  it('el código solo se muestra tras una contraseña correcta', async () => {
    const u = await createCompanyWithUser('ADMIN');
    const bad = await http().post('/api/auth/login').set(CSRF).send({ identifier: u.username, password: 'incorrecta-123' });
    expect(bad.body.reviewCode).toBeUndefined();
    await login(u.username, u.password);
  });

  it('el registro devuelve el enlace de confirmación; recuperar contraseña no revela nada', async () => {
    const owner = await createCompanyWithUser('ADMIN');
    const name = unique('rv');
    const r = await http()
      .post('/api/auth/register')
      .set(CSRF)
      .send({ companySlug: owner.slug, fullName: 'Revisión', username: name, email: `${name}@test.local`, password: 'clave-revision-1' });
    expect(r.body.reviewLink).toMatch(/^\/verificar-correo\?token=/);
    const token = r.body.reviewLink.split('token=')[1];
    expect((await http().post('/api/auth/verify-email').set(CSRF).send({ token })).status).toBeLessThan(300);

    const f = await http().post('/api/auth/forgot-password').set(CSRF).send({ email: owner.email });
    expect(f.body).toEqual({ ok: true, reviewMode: true });
  });

  it('el restablecimiento lo entrega el administrador', async () => {
    const admin = await createCompanyWithUser('ADMIN');
    const user = await createCompanyWithUser('DESIGNER', admin.slug);
    const a = await login(admin.username, admin.password);
    const r = await a.post(`/api/admin/memberships/${user.membershipId}/reset-access`).set(CSRF).send({});
    expect(r.status).toBe(200);
    expect(r.body.reviewLink).toMatch(/^\/restablecer\?token=/);
  });

  it('los archivos se guardan en la base de datos y se descargan con URL temporal', async () => {
    const admin = await createCompanyWithUser('ADMIN');
    const a = await login(admin.username, admin.password);
    const up = await a.post('/api/files').set(CSRF).attach('file', PNG, { filename: 'foto.png', contentType: 'image/png' });
    expect(up.status).toBe(201);
    const { url } = (await a.get(`/api/files/${up.body.id}/url`)).body;
    const content = await http().get(new URL(url).pathname);
    expect(content.status).toBe(200);
    expect(Buffer.from(content.body).equals(PNG)).toBe(true);
    expect((await http().get(`${new URL(url).pathname}x`)).status).toBe(403);
  });
});
