#!/usr/bin/env node
/**
 * Arranque en un solo servicio (plan gratuito de Render):
 * prepara la base de datos, levanta la API en 127.0.0.1:4000 y la web en $PORT.
 * La web reenvía /api a la API interna, así ambas comparten dominio y cookies.
 * Nunca imprime secretos.
 */
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
const API_PORT = '4000';

function need(name) {
  if (!env[name]) {
    console.error(`Falta la variable de entorno ${name}. Revísala en Render → Environment.`);
    process.exit(1);
  }
  return env[name];
}

/** Neon incluye channel_binding=require, que el cliente pg no necesita; se quita. */
function cleanUrl(raw) {
  const u = new URL(raw.trim());
  u.searchParams.delete('channel_binding');
  // Hosts públicos: certificado verificado. La red interna de Render (host sin punto) va sin TLS.
  const mode = u.searchParams.get('sslmode');
  if (u.hostname.includes('.') && (!mode || mode === 'require')) u.searchParams.set('sslmode', 'verify-full');
  return u;
}

const owner = cleanUrl(need('DATABASE_URL'));
const appPassword = need('DATABASE_APP_PASSWORD');
const app = new URL(owner.toString());
app.username = 'modulares_app';
app.password = appPassword;

// 1. Base de datos: rol de aplicación, migraciones, permisos y administrador inicial.
const tsx = path.join(root, 'packages/db/node_modules/tsx/dist/cli.mjs');
const db = spawnSync(process.execPath, [tsx, 'src/scripts/deploy.ts'], {
  cwd: path.join(root, 'packages/db'),
  env: { ...env, DATABASE_OWNER_URL: owner.toString(), DATABASE_APP_PASSWORD: appPassword },
  stdio: 'inherit',
});
if (db.status !== 0) process.exit(db.status ?? 1);

const webOrigin = (env.WEB_ORIGIN ?? env.RENDER_EXTERNAL_URL ?? '').replace(/\/$/, '');
if (!webOrigin) need('WEB_ORIGIN');

// 2. API (solo accesible desde el propio servicio).
const children = [];
function run(name, args, cwd, extraEnv) {
  const child = spawn(process.execPath, args, { cwd, env: { ...env, ...extraEnv }, stdio: 'inherit' });
  child.on('exit', (code) => {
    console.error(`${name} terminó (código ${code}). Se detiene el servicio.`);
    for (const c of children) if (c !== child) c.kill('SIGTERM');
    process.exit(code ?? 1);
  });
  children.push(child);
}

run('API', ['dist/main.js'], path.join(root, 'apps/api'), {
  NODE_ENV: 'production',
  API_PORT,
  DATABASE_APP_URL: app.toString(),
  WEB_ORIGIN: webOrigin,
  COOKIE_SECURE: 'true',
  // Por defecto, entorno de revisión: códigos en pantalla y archivos en la base de datos.
  MAIL_TRANSPORT: env.MAIL_TRANSPORT || 'screen',
  STORAGE_DRIVER: env.STORAGE_DRIVER || 'db',
  // Secretos que la web no necesita: se quitan de su entorno más abajo.
});

// 3. Web.
const webEnv = { NODE_ENV: 'production', API_URL: `http://127.0.0.1:${API_PORT}`, NEXT_TELEMETRY_DISABLED: '1' };
for (const k of ['DATABASE_URL', 'DATABASE_APP_PASSWORD', 'JWT_SECRET', 'CODE_SECRET', 'BREVO_API_KEY', 'S3_SECRET_KEY', 'S3_ACCESS_KEY', 'INITIAL_ADMIN_PASSWORD', 'FILE_URL_SECRET']) {
  webEnv[k] = '';
}
run('Web', [path.join(root, 'apps/web/node_modules/next/dist/bin/next'), 'start', '-p', env.PORT ?? '3000', '-H', '0.0.0.0'], path.join(root, 'apps/web'), webEnv);

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    for (const c of children) c.kill(sig);
  });
}
