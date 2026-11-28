import { execFileSync } from 'node:child_process';
import path from 'node:path';
import pg from 'pg';

/** Recrea la base de pruebas, aplica migraciones y la semilla de sistema. */
export default async function setup(): Promise<void> {
  const owner = process.env.TEST_DATABASE_OWNER_URL;
  if (!owner || !process.env.TEST_DATABASE_APP_URL) {
    throw new Error('Define TEST_DATABASE_OWNER_URL y TEST_DATABASE_APP_URL para las pruebas de la API');
  }
  const c = new pg.Client(owner);
  await c.connect();
  await c.query('drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;');
  await c.end();
  // Mismos scripts que en desarrollo y producción (pnpm db:migrate / db:seed).
  const dbDir = path.resolve(__dirname, '../../../packages/db');
  const env = { ...process.env, DATABASE_OWNER_URL: owner };
  for (const script of ['migrate', 'seed']) {
    execFileSync('pnpm', ['run', '--silent', script], { cwd: dbDir, env, stdio: 'inherit' });
  }
}
