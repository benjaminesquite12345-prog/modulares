import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';

export const E2E_ADMIN_PASSWORD = 'e2e-admin-clave-1';

/** Base de datos limpia, migraciones, roles de sistema y empresas DEMO A y B. */
export default async function setup(): Promise<void> {
  const owner = process.env.E2E_DATABASE_OWNER_URL!;
  const c = new pg.Client(owner);
  await c.connect();
  await c.query('drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;');
  await c.end();
  rmSync(process.env.E2E_MAIL_DIR!, { recursive: true, force: true });
  const dbDir = path.resolve(__dirname, '../../../packages/db');
  const env = { ...process.env, DATABASE_OWNER_URL: owner, DEMO_ADMIN_PASSWORD: E2E_ADMIN_PASSWORD };
  for (const script of ['migrate', 'seed', 'seed:demo']) {
    execFileSync('pnpm', ['run', '--silent', script], { cwd: dbDir, env, stdio: 'inherit' });
  }
}
