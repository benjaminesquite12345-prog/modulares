import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { MailService } from '../src/mail/mail.service';
import { CSRF, createCompanyWithUser, lastCode, lastMailTo, loginAgent, owner, startApp, tokenFrom, unique } from './helpers';

let app: NestExpressApplication;
let mail: MailService;
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  ({ app, mail } = await startApp());
});
afterAll(async () => {
  await app?.close();
});

function newRegistration(companySlug: string) {
  const username = unique('reg');
  return { companySlug, fullName: 'Persona de Prueba', username, email: `${username}@test.local`, password: 'clave-segura-2026' };
}

describe('registro → verificación → aprobación → login con código', () => {
  it('flujo completo de un usuario nuevo', async () => {
    const admin = await createCompanyWithUser('ADMIN');
    const reg = newRegistration(admin.slug);

    const r = await http().post('/api/auth/register').set(CSRF).send(reg);
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ status: 'PENDING_EMAIL_VERIFICATION' });

    // Sin confirmar el correo no puede entrar.
    let login = await http().post('/api/auth/login').set(CSRF).send({ identifier: reg.username, password: reg.password });
    expect(login.status).toBe(403);
    expect(login.body.code).toBe('EMAIL_NOT_VERIFIED');

    const token = tokenFrom(lastMailTo(mail, reg.email).text);
    expect((await http().post('/api/auth/verify-email').set(CSRF).send({ token })).status).toBe(204);
    // El enlace es de un solo uso.
    expect((await http().post('/api/auth/verify-email').set(CSRF).send({ token })).body.code).toBe('INVALID_OR_EXPIRED_TOKEN');

    // Correo confirmado, pero falta la aprobación del administrador.
    login = await http().post('/api/auth/login').set(CSRF).send({ identifier: reg.email, password: reg.password });
    expect(login.status).toBe(403);
    expect(login.body.code).toBe('PENDING_APPROVAL');

    // El administrador ve el registro pendiente y lo aprueba como diseñador.
    const adminAgent = await loginAgent(app, mail, admin.email, admin.password);
    const pending = await adminAgent.get('/api/admin/memberships?status=PENDING');
    expect(pending.status).toBe(200);
    const row = pending.body.find((m: { user: { username: string } }) => m.user.username === reg.username);
    expect(row).toBeDefined();
    expect((await adminAgent.post(`/api/admin/memberships/${row.id}/approve`).set(CSRF).send({ role: 'DESIGNER' })).status).toBe(204);
    expect(lastMailTo(mail, reg.email).subject).toMatch(/aprobado/);

    // Ya puede entrar, siempre con código por correo.
    const agent = await loginAgent(app, mail, reg.username, reg.password);
    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.membership.role).toBe('DESIGNER');
    expect(me.body.membership.companyId).toBe(admin.companyId);
    expect(me.body.permissions).not.toContain('users.approve');

    // Queda en auditoría.
    const c = await owner();
    const audit = await c.query(
      `select action from audit_logs where entity_id = $1 or actor_id = (select id from users where username=$2) order by occurred_at`,
      [row.id, reg.username],
    );
    await c.end();
    const actions = audit.rows.map((x) => x.action);
    expect(actions).toEqual(expect.arrayContaining(['user.registered', 'user.email_verified', 'membership.approved', 'auth.login']));
  });

  it('rechaza correo o usuario repetidos y empresas inexistentes', async () => {
    const admin = await createCompanyWithUser('ADMIN');
    const reg = newRegistration(admin.slug);
    expect((await http().post('/api/auth/register').set(CSRF).send(reg)).status).toBe(201);
    const dupEmail = await http().post('/api/auth/register').set(CSRF).send({ ...reg, username: unique('otro'), email: reg.email.toUpperCase() });
    expect(dupEmail.body.code).toBe('EMAIL_TAKEN');
    const dupUser = await http().post('/api/auth/register').set(CSRF).send({ ...reg, email: `${unique('x')}@test.local` });
    expect(dupUser.body.code).toBe('USERNAME_TAKEN');
    const noCompany = await http().post('/api/auth/register').set(CSRF).send({ ...newRegistration('no-existe'), companySlug: 'no-existe' });
    expect(noCompany.status).toBe(404);
    const weak = await http().post('/api/auth/register').set(CSRF).send({ ...newRegistration(admin.slug), password: 'corta' });
    expect(weak.status).toBe(400);
  });

  it('un registro rechazado no puede entrar', async () => {
    const admin = await createCompanyWithUser('ADMIN');
    const reg = newRegistration(admin.slug);
    await http().post('/api/auth/register').set(CSRF).send(reg);
    await http().post('/api/auth/verify-email').set(CSRF).send({ token: tokenFrom(lastMailTo(mail, reg.email).text) });
    const adminAgent = await loginAgent(app, mail, admin.username, admin.password);
    const list = await adminAgent.get('/api/admin/memberships?status=PENDING');
    const row = list.body.find((m: { user: { username: string } }) => m.user.username === reg.username);
    expect((await adminAgent.post(`/api/admin/memberships/${row.id}/reject`).set(CSRF).send({ reason: 'No pertenece a la empresa' })).status).toBe(204);
    // No se puede aprobar después de rechazar.
    expect((await adminAgent.post(`/api/admin/memberships/${row.id}/approve`).set(CSRF).send({ role: 'DESIGNER' })).status).toBe(409);
    const login = await http().post('/api/auth/login').set(CSRF).send({ identifier: reg.username, password: reg.password });
    expect(login.body.code).toBe('REGISTRATION_REJECTED');
  });
});

describe('protección del inicio de sesión', () => {
  it('mensaje genérico ante usuario o contraseña incorrectos', async () => {
    const u = await createCompanyWithUser('DESIGNER');
    const bad = await http().post('/api/auth/login').set(CSRF).send({ identifier: u.username, password: 'incorrecta-123' });
    const unknown = await http().post('/api/auth/login').set(CSRF).send({ identifier: 'no.existe', password: 'incorrecta-123' });
    expect(bad.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(bad.body.code).toBe(unknown.body.code);
  });

  it('bloquea 15 minutos tras 5 contraseñas incorrectas y lo registra', async () => {
    const u = await createCompanyWithUser('DESIGNER');
    for (let i = 0; i < 5; i++) {
      await http().post('/api/auth/login').set(CSRF).send({ identifier: u.username, password: 'incorrecta-123' });
    }
    const r = await http().post('/api/auth/login').set(CSRF).send({ identifier: u.username, password: u.password });
    expect(r.status).toBe(429);
    expect(r.body.code).toBe('ACCOUNT_TEMPORARILY_LOCKED');
    const c = await owner();
    const a = await c.query(`select action from audit_logs where actor_id=$1`, [u.userId]);
    await c.end();
    expect(a.rows.filter((x) => x.action === 'auth.login_failed')).toHaveLength(4);
    expect(a.rows.filter((x) => x.action === 'auth.account_locked')).toHaveLength(1);
  });

  it('el código es de un solo uso, vence y admite 5 intentos', async () => {
    const u = await createCompanyWithUser('DESIGNER');
    const r1 = await http().post('/api/auth/login').set(CSRF).send({ identifier: u.username, password: u.password });
    const code = lastCode(mail, u.email);
    const wrong = code === '000000' ? '111111' : '000000';

    // El código no se guarda en claro.
    const c = await owner();
    const stored = await c.query(`select code_hash from two_factor_challenges where id=$1`, [r1.body.challengeId]);
    expect(stored.rows[0].code_hash).not.toContain(code);

    for (let i = 0; i < 5; i++) {
      const r = await http().post('/api/auth/verify-code').set(CSRF).send({ challengeId: r1.body.challengeId, code: wrong });
      expect(r.status).toBe(i < 5 ? 401 : 400);
    }
    // Tras 5 fallos, ni el código correcto sirve.
    const dead = await http().post('/api/auth/verify-code').set(CSRF).send({ challengeId: r1.body.challengeId, code });
    expect(dead.body.code).toBe('INVALID_OR_EXPIRED_TOKEN');

    // Código vencido.
    const r2 = await http().post('/api/auth/login').set(CSRF).send({ identifier: u.username, password: u.password });
    await c.query(`update two_factor_challenges set expires_at = now() - interval '1 minute' where id=$1`, [r2.body.challengeId]);
    const expired = await http().post('/api/auth/verify-code').set(CSRF).send({ challengeId: r2.body.challengeId, code: lastCode(mail, u.email) });
    expect(expired.body.code).toBe('INVALID_OR_EXPIRED_TOKEN');
    await c.end();
  });

  it('exige la cabecera anti-CSRF en peticiones que modifican datos', async () => {
    const r = await http().post('/api/auth/login').send({ identifier: 'x', password: 'y' });
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('CSRF_REJECTED');
  });
});

describe('sesiones', () => {
  it('sin sesión no hay acceso; al cerrar sesión deja de funcionar', async () => {
    expect((await http().get('/api/auth/me')).status).toBe(401);
    const u = await createCompanyWithUser('SALES_ADVISOR');
    const agent = await loginAgent(app, mail, u.username, u.password);
    expect((await agent.get('/api/auth/me')).status).toBe(200);
    expect((await agent.post('/api/auth/logout').set(CSRF)).status).toBe(204);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('las cookies de sesión son httpOnly', async () => {
    const u = await createCompanyWithUser('DESIGNER');
    const r1 = await http().post('/api/auth/login').set(CSRF).send({ identifier: u.username, password: u.password });
    const r2 = await http().post('/api/auth/verify-code').set(CSRF).send({ challengeId: r1.body.challengeId, code: lastCode(mail, u.email) });
    const cookies = ([] as string[]).concat((r2.headers['set-cookie'] as unknown as string[]) ?? []);
    expect(cookies).toHaveLength(2);
    for (const ck of cookies) {
      expect(ck).toMatch(/HttpOnly/);
      expect(ck).toMatch(/SameSite=Lax/);
    }
  });

  it('el refresh rota el token y detecta su reutilización', async () => {
    const u = await createCompanyWithUser('DESIGNER');
    const r1 = await http().post('/api/auth/login').set(CSRF).send({ identifier: u.username, password: u.password });
    const r2 = await http().post('/api/auth/verify-code').set(CSRF).send({ challengeId: r1.body.challengeId, code: lastCode(mail, u.email) });
    const rt = ([] as string[]).concat(r2.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('mod_rt='))!.split(';')[0]!;

    const ok = await http().post('/api/auth/refresh').set(CSRF).set('Cookie', rt);
    expect(ok.status).toBe(200);
    const newRt = ([] as string[]).concat(ok.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('mod_rt='))!.split(';')[0]!;
    // Reutilizar el token viejo se rechaza y cierra todas las sesiones, incluida la nueva.
    expect((await http().post('/api/auth/refresh').set(CSRF).set('Cookie', rt)).status).toBe(401);
    expect((await http().post('/api/auth/refresh').set(CSRF).set('Cookie', newRt)).status).toBe(401);
  });

  it('un bloqueo tiene efecto inmediato sobre una sesión abierta', async () => {
    const u = await createCompanyWithUser('DESIGNER');
    const agent = await loginAgent(app, mail, u.username, u.password);
    expect((await agent.get('/api/auth/me')).status).toBe(200);
    const c = await owner();
    await c.query(`update company_memberships set status='BLOCKED' where id=$1`, [u.membershipId]);
    await c.end();
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });
});

describe('recuperación de contraseña', () => {
  it('responde igual exista o no el correo', async () => {
    const before = mail.outbox.length;
    const r = await http().post('/api/auth/forgot-password').set(CSRF).send({ email: 'nadie@test.local' });
    expect(r.status).toBe(202);
    expect(mail.outbox.length).toBe(before);
  });

  it('restablece la contraseña, cierra las sesiones y el enlace no se reutiliza', async () => {
    const u = await createCompanyWithUser('DESIGNER');
    const agent = await loginAgent(app, mail, u.username, u.password);
    await http().post('/api/auth/forgot-password').set(CSRF).send({ email: u.email });
    const token = tokenFrom(lastMailTo(mail, u.email).text);
    const newPassword = 'nueva-clave-2026';
    expect((await http().post('/api/auth/reset-password').set(CSRF).send({ token, password: newPassword })).status).toBe(204);
    expect((await http().post('/api/auth/reset-password').set(CSRF).send({ token, password: newPassword })).status).toBe(400);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
    expect((await http().post('/api/auth/login').set(CSRF).send({ identifier: u.username, password: u.password })).status).toBe(401);
    await loginAgent(app, mail, u.username, newPassword);
  });
});

describe('permisos y aislamiento en la aprobación', () => {
  it('solo el administrador puede ver y aprobar registros', async () => {
    for (const role of ['SUPERVISOR', 'DESIGNER', 'SALES_ADVISOR'] as const) {
      const u = await createCompanyWithUser(role);
      const agent = await loginAgent(app, mail, u.username, u.password);
      expect((await agent.get('/api/admin/memberships')).status).toBe(403);
    }
  });

  it('el administrador de otra empresa no puede ver ni aprobar registros ajenos', async () => {
    const adminA = await createCompanyWithUser('ADMIN');
    const adminB = await createCompanyWithUser('ADMIN');
    const reg = newRegistration(adminA.slug);
    await http().post('/api/auth/register').set(CSRF).send(reg);
    const c = await owner();
    const m = await c.query(`select m.id from company_memberships m join users u on u.id=m.user_id where u.username=$1`, [reg.username]);
    await c.end();
    const agentB = await loginAgent(app, mail, adminB.username, adminB.password);
    const listB = await agentB.get('/api/admin/memberships');
    expect(listB.body.some((x: { id: string }) => x.id === m.rows[0].id)).toBe(false);
    expect((await agentB.post(`/api/admin/memberships/${m.rows[0].id}/approve`).set(CSRF).send({ role: 'ADMIN' })).status).toBe(404);
  });
});
