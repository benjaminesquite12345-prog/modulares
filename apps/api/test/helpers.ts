import 'reflect-metadata';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createApp } from '../src/bootstrap';
import { loadConfig } from '../src/config/config';
import { MailService } from '../src/mail/mail.service';
import { hashPassword } from '../src/identity/crypto';

export const CSRF = { 'x-modulares-csrf': '1' };

export async function startApp(overrides: Record<string, string> = {}): Promise<{ app: NestExpressApplication; mail: MailService }> {
  const cfg = loadConfig({
    NODE_ENV: 'test',
    DATABASE_APP_URL: process.env.TEST_DATABASE_APP_URL,
    JWT_SECRET: 'test-jwt-secret-that-is-long-enough-123456',
    CODE_SECRET: 'test-code-secret-that-is-long-enough-12345',
    MAIL_TRANSPORT: 'memory',
    WEB_ORIGIN: 'http://localhost:3000',
    STORAGE_DRIVER: 'local',
    STORAGE_LOCAL_ROOT: path.join(os.tmpdir(), `modulares-test-${process.pid}`),
    ...overrides,
  });
  const app = await createApp(cfg);
  await app.init();
  return { app, mail: app.get(MailService) };
}

let seq = 0;
export const unique = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

export async function owner(): Promise<pg.Client> {
  const c = new pg.Client(process.env.TEST_DATABASE_OWNER_URL);
  await c.connect();
  return c;
}

/** Crea una empresa de prueba con un administrador activo (vía rol propietario). */
export async function createCompanyWithUser(
  role: 'ADMIN' | 'SUPERVISOR' | 'DESIGNER' | 'SALES_ADVISOR' = 'ADMIN',
  companySlug?: string,
) {
  const c = await owner();
  try {
    const slug = companySlug ?? unique('co-');
    let companyId: string;
    const existing = await c.query('select id from companies where slug=$1', [slug]);
    if (existing.rowCount) companyId = existing.rows[0].id;
    else {
      const r = await c.query(`insert into companies (slug, trade_name, is_demo) values ($1, $2, true) returning id`, [slug, `TEST ${slug}`]);
      companyId = r.rows[0].id;
    }
    const username = unique('u');
    const email = `${username}@test.local`;
    const password = 'clave-de-prueba-1';
    const u = await c.query(
      `insert into users (full_name, username, email, password_hash, email_verified_at) values ($1,$2,$3,$4, now()) returning id`,
      [`Usuario ${username}`, username, email, await hashPassword(password)],
    );
    const m = await c.query(
      `insert into company_memberships (company_id, user_id, status, joined_at, approved_at) values ($1,$2,'ACTIVE', now(), now()) returning id`,
      [companyId, u.rows[0].id],
    );
    await c.query(
      `insert into membership_roles (membership_id, role_id) select $1, id from roles where code=$2 and company_id is null`,
      [m.rows[0].id, role],
    );
    return { slug, companyId, userId: u.rows[0].id as string, membershipId: m.rows[0].id as string, username, email, password };
  } finally {
    await c.end();
  }
}

/** Login completo (contraseña + código del correo) con un agente que conserva cookies. */
export async function loginAgent(app: NestExpressApplication, mail: MailService, identifier: string, password: string) {
  const agent = request.agent(app.getHttpServer());
  const r1 = await agent.post('/api/auth/login').set(CSRF).send({ identifier, password });
  if (r1.status !== 200) throw new Error(`login ${r1.status} ${JSON.stringify(r1.body)}`);
  const code = lastCode(mail, identifier);
  const r2 = await agent.post('/api/auth/verify-code').set(CSRF).send({ challengeId: r1.body.challengeId, code });
  if (r2.status !== 200) throw new Error(`verify ${r2.status} ${JSON.stringify(r2.body)}`);
  return agent;
}

export function lastMailTo(mail: MailService, to: string) {
  const m = [...mail.outbox].reverse().find((x) => x.to === to || x.to.startsWith(to));
  if (!m) throw new Error(`No hay correo para ${to}`);
  return m;
}

export function lastCode(mail: MailService, identifier: string): string {
  const m = [...mail.outbox].reverse().find((x) => x.to === identifier || x.to.startsWith(`${identifier}@`));
  const code = m?.text.match(/\b(\d{6})\b/)?.[1];
  if (!code) throw new Error(`No hay código para ${identifier}`);
  return code;
}

export function tokenFrom(text: string): string {
  const t = text.match(/token=([A-Za-z0-9_-]+)/)?.[1];
  if (!t) throw new Error('No hay token en el correo');
  return t;
}
