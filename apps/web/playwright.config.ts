import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

/**
 * Pruebas de extremo a extremo: levantan la API y la web compiladas contra una
 * base de datos exclusiva (E2E_DATABASE_*) y recorren las pantallas como un usuario.
 * Requiere `pnpm build` antes.
 */
const owner = process.env.E2E_DATABASE_OWNER_URL ?? 'postgres://modulares_owner:owner_dev_pw@localhost:5432/modulares_e2e';
const app = process.env.E2E_DATABASE_APP_URL ?? 'postgres://modulares_app:app_dev_pw@localhost:5432/modulares_e2e';
export const MAIL_DIR = path.resolve(__dirname, '.e2e-mail');
const API_PORT = 4100;
const WEB_PORT = 3100;

process.env.E2E_DATABASE_OWNER_URL = owner;
process.env.E2E_MAIL_DIR = MAIL_DIR;

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
    launchOptions: process.env.PLAYWRIGHT_CHROME_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROME_PATH } : {},
  },
  webServer: [
    {
      command: 'node ../api/dist/main.js',
      url: `http://localhost:${API_PORT}/api/health`,
      reuseExistingServer: false,
      env: {
        NODE_ENV: 'production',
        API_PORT: String(API_PORT),
        DATABASE_APP_URL: app,
        JWT_SECRET: 'e2e-jwt-secret-e2e-jwt-secret-e2e-jwt-1',
        CODE_SECRET: 'e2e-code-secret-e2e-code-secret-e2e-c1',
        WEB_ORIGIN: `http://localhost:${WEB_PORT}`,
        MAIL_TRANSPORT: 'file',
        MAIL_FILE_DIR: MAIL_DIR,
        STORAGE_LOCAL_ROOT: path.resolve(__dirname, '.e2e-storage'),
        THROTTLE_DISABLED: 'true',
      },
    },
    {
      command: `npx next start -p ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}/ingresar`,
      reuseExistingServer: false,
      env: { API_URL: `http://localhost:${API_PORT}`, NEXT_TELEMETRY_DISABLED: '1' },
    },
  ],
});
