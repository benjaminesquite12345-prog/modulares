import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { MailService } from '../src/mail/mail.service';
import { CSRF, createCompanyWithUser, lastMailTo, loginAgent, owner, startApp, tokenFrom } from './helpers';

let app: NestExpressApplication;
let mail: MailService;
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  ({ app, mail } = await startApp());
});
afterAll(async () => {
  await app?.close();
});

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

describe('gestión de usuarios por el administrador', () => {
  it('bloquear cierra la sesión del usuario; reactivar le devuelve el acceso', async () => {
    const admin = await createCompanyWithUser('ADMIN');
    const user = await createCompanyWithUser('DESIGNER', admin.slug);
    const adminAgent = await loginAgent(app, mail, admin.username, admin.password);
    const userAgent = await loginAgent(app, mail, user.username, user.password);

    expect((await adminAgent.post(`/api/admin/memberships/${user.membershipId}/block`).set(CSRF).send({ reason: 'Prueba' })).status).toBe(204);
    expect((await userAgent.get('/api/auth/me')).status).toBe(401);
    const blocked = await http().post('/api/auth/login').set(CSRF).send({ identifier: user.username, password: user.password });
    expect(blocked.body.code).toBe('MEMBERSHIP_BLOCKED');

    expect((await adminAgent.post(`/api/admin/memberships/${user.membershipId}/reactivate`).set(CSRF).send({})).status).toBe(204);
    await loginAgent(app, mail, user.username, user.password);

    expect((await adminAgent.post(`/api/admin/memberships/${user.membershipId}/deactivate`).set(CSRF).send({})).status).toBe(204);
    const deact = await http().post('/api/auth/login').set(CSRF).send({ identifier: user.username, password: user.password });
    expect(deact.body.code).toBe('MEMBERSHIP_DEACTIVATED');
  });

  it('cambiar el rol cambia los permisos efectivos de inmediato', async () => {
    const admin = await createCompanyWithUser('ADMIN');
    const user = await createCompanyWithUser('SUPERVISOR', admin.slug);
    const adminAgent = await loginAgent(app, mail, admin.username, admin.password);
    const userAgent = await loginAgent(app, mail, user.username, user.password);
    expect((await userAgent.get('/api/admin/audit')).status).toBe(403);
    expect((await adminAgent.post(`/api/admin/memberships/${user.membershipId}/role`).set(CSRF).send({ role: 'ADMIN' })).status).toBe(204);
    expect((await userAgent.get('/api/admin/audit')).status).toBe(200);
    expect((await userAgent.get('/api/auth/me')).body.membership.role).toBe('ADMIN');
  });

  it('nunca deja a la empresa sin administrador ni permite bloquearse a sí mismo', async () => {
    const admin = await createCompanyWithUser('ADMIN');
    const adminAgent = await loginAgent(app, mail, admin.username, admin.password);
    const self = await adminAgent.post(`/api/admin/memberships/${admin.membershipId}/block`).set(CSRF).send({});
    expect(self.body.code).toBe('CANNOT_TARGET_SELF');
    const demote = await adminAgent.post(`/api/admin/memberships/${admin.membershipId}/role`).set(CSRF).send({ role: 'DESIGNER' });
    expect(demote.body.code).toBe('CANNOT_TARGET_SELF');

    // Otro administrador sí puede bloquearlo, y el bloqueado pierde la sesión al instante.
    const admin2 = await createCompanyWithUser('ADMIN', admin.slug);
    const agent2 = await loginAgent(app, mail, admin2.username, admin2.password);
    expect((await agent2.post(`/api/admin/memberships/${admin.membershipId}/block`).set(CSRF).send({})).status).toBe(204);
    expect((await adminAgent.get('/api/auth/me')).status).toBe(401);
  });

  it('el restablecimiento administrativo envía un enlace y cierra las sesiones', async () => {
    const admin = await createCompanyWithUser('ADMIN');
    const user = await createCompanyWithUser('DESIGNER', admin.slug);
    const adminAgent = await loginAgent(app, mail, admin.username, admin.password);
    const userAgent = await loginAgent(app, mail, user.username, user.password);
    expect((await adminAgent.post(`/api/admin/memberships/${user.membershipId}/reset-access`).set(CSRF)).status).toBe(204);
    expect((await userAgent.get('/api/auth/me')).status).toBe(401);
    const token = tokenFrom(lastMailTo(mail, user.email).text);
    expect((await http().post('/api/auth/reset-password').set(CSRF).send({ token, password: 'clave-nueva-2026' })).status).toBe(204);
    await loginAgent(app, mail, user.username, 'clave-nueva-2026');
  });

  it('las acciones de gestión exigen el permiso en el servidor', async () => {
    const admin = await createCompanyWithUser('ADMIN');
    for (const role of ['SUPERVISOR', 'DESIGNER', 'SALES_ADVISOR'] as const) {
      const u = await createCompanyWithUser(role, admin.slug);
      const agent = await loginAgent(app, mail, u.username, u.password);
      for (const action of ['block', 'deactivate', 'reactivate', 'reset-access']) {
        expect((await agent.post(`/api/admin/memberships/${admin.membershipId}/${action}`).set(CSRF).send({})).status).toBe(403);
      }
      expect((await agent.post(`/api/admin/memberships/${admin.membershipId}/role`).set(CSRF).send({ role: 'DESIGNER' })).status).toBe(403);
      expect((await agent.patch('/api/company/settings').set(CSRF).send({})).status).toBe(403);
      expect((await agent.get('/api/admin/audit')).status).toBe(403);
    }
  });
});

describe('auditoría', () => {
  it('el administrador ve solo la auditoría de su empresa', async () => {
    const a = await createCompanyWithUser('ADMIN');
    const b = await createCompanyWithUser('ADMIN');
    const agentA = await loginAgent(app, mail, a.username, a.password);
    await loginAgent(app, mail, b.username, b.password);
    const r = await agentA.get('/api/admin/audit?limit=200');
    expect(r.status).toBe(200);
    expect(r.body.length).toBeGreaterThan(0);
    expect(r.body.some((x: { actor: { username: string } | null }) => x.actor?.username === b.username)).toBe(false);
    expect(r.body.some((x: { action: string }) => x.action === 'auth.login')).toBe(true);
    const filtered = await agentA.get('/api/admin/audit?action=auth.code_sent');
    expect(filtered.body.every((x: { action: string }) => x.action === 'auth.code_sent')).toBe(true);
  });
});

describe('configuración de la empresa', () => {
  it('el administrador la actualiza y queda auditada; los demás solo la consultan', async () => {
    const admin = await createCompanyWithUser('ADMIN');
    const user = await createCompanyWithUser('SALES_ADVISOR', admin.slug);
    const adminAgent = await loginAgent(app, mail, admin.username, admin.password);
    const settings = { tradeName: 'Mobiliario Prueba', defaultLocale: 'en', timezone: 'America/Guatemala', dateFormat: 'YYYY-MM-DD', defaultCurrency: 'GTQ' };
    const r = await adminAgent.patch('/api/company/settings').set(CSRF).send(settings);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject(settings);
    expect((await adminAgent.patch('/api/company/settings').set(CSRF).send({ ...settings, timezone: 'Marte/Base' })).status).toBe(400);
    const userAgent = await loginAgent(app, mail, user.username, user.password);
    expect((await userAgent.get('/api/company/settings')).body.tradeName).toBe('Mobiliario Prueba');
    const audit = await adminAgent.get('/api/admin/audit?action=company.settings_updated');
    expect(audit.body[0].before.tradeName).toMatch(/^TEST/);
    expect(audit.body[0].after.tradeName).toBe('Mobiliario Prueba');
  });
});

describe('archivos', () => {
  it('sube, valida el contenido real y descarga con URL temporal', async () => {
    const u = await createCompanyWithUser('DESIGNER');
    const agent = await loginAgent(app, mail, u.username, u.password);
    const up = await agent.post('/api/files').set(CSRF).attach('file', PNG, { filename: 'plano.png', contentType: 'image/png' });
    expect(up.status).toBe(201);
    expect(up.body.mimeType).toBe('image/png');

    const c = await owner();
    const row = await c.query(`select storage_key from files where id=$1`, [up.body.id]);
    await c.end();
    expect(row.rows[0].storage_key).not.toContain('plano');

    const link = await agent.get(`/api/files/${up.body.id}/url`);
    expect(link.status).toBe(200);
    const path = new URL(link.body.url).pathname;
    const dl = await http().get(path).buffer(true);
    expect(dl.status).toBe(200);
    expect(Buffer.compare(dl.body as Buffer, PNG)).toBe(0);
    expect(dl.headers['content-disposition']).toMatch(/attachment/);

    // Firma alterada o vencida.
    expect((await http().get(path.slice(0, -2) + 'xx')).status).toBe(403);
  });

  it('rechaza archivos cuyo contenido no coincide con su tipo', async () => {
    const u = await createCompanyWithUser('DESIGNER');
    const agent = await loginAgent(app, mail, u.username, u.password);
    const fake = await agent.post('/api/files').set(CSRF).attach('file', Buffer.from('MZ ejecutable'), { filename: 'foto.png', contentType: 'image/png' });
    expect(fake.status).toBe(415);
    const wrongExt = await agent.post('/api/files').set(CSRF).attach('file', PDF, { filename: 'doc.png', contentType: 'application/pdf' });
    expect(wrongExt.status).toBe(415);
    const ok = await agent.post('/api/files').set(CSRF).attach('file', PDF, { filename: 'cotizacion.pdf', contentType: 'application/pdf' });
    expect(ok.status).toBe(201);
  });

  it('otra empresa no obtiene la URL ni los datos del archivo', async () => {
    const a = await createCompanyWithUser('DESIGNER');
    const b = await createCompanyWithUser('ADMIN');
    const agentA = await loginAgent(app, mail, a.username, a.password);
    const agentB = await loginAgent(app, mail, b.username, b.password);
    const up = await agentA.post('/api/files').set(CSRF).attach('file', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect((await agentB.get(`/api/files/${up.body.id}/url`)).status).toBe(404);
    expect((await agentB.get(`/api/files/${up.body.id}`)).status).toBe(404);
    expect((await agentB.post(`/api/files/${up.body.id}/archive`).set(CSRF)).status).toBe(404);
    expect((await http().get(`/api/files/${up.body.id}/url`)).status).toBe(401);
  });

  it('archivar no borra: el archivo deja de descargarse y el administrador lo recupera', async () => {
    const admin = await createCompanyWithUser('ADMIN');
    const user = await createCompanyWithUser('DESIGNER', admin.slug);
    const other = await createCompanyWithUser('DESIGNER', admin.slug);
    const userAgent = await loginAgent(app, mail, user.username, user.password);
    const otherAgent = await loginAgent(app, mail, other.username, other.password);
    const adminAgent = await loginAgent(app, mail, admin.username, admin.password);
    const up = await userAgent.post('/api/files').set(CSRF).attach('file', PNG, { filename: 'x.png', contentType: 'image/png' });
    expect((await otherAgent.post(`/api/files/${up.body.id}/archive`).set(CSRF)).status).toBe(403);
    expect((await userAgent.post(`/api/files/${up.body.id}/archive`).set(CSRF)).status).toBe(204);
    expect((await userAgent.get(`/api/files/${up.body.id}/url`)).status).toBe(404);
    expect((await userAgent.post(`/api/files/${up.body.id}/restore`).set(CSRF)).status).toBe(403);
    expect((await adminAgent.post(`/api/files/${up.body.id}/restore`).set(CSRF)).status).toBe(204);
    expect((await userAgent.get(`/api/files/${up.body.id}/url`)).status).toBe(200);
  });
});
