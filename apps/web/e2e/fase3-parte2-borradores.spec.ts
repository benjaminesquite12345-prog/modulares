import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { E2E_ADMIN_PASSWORD } from './global-setup';
import { ADMIN_A, signIn } from './helpers';

/*
 * Fase 3 — Parte 2: el diseñador duplica un módulo, lo ajusta en privado y lo envía a aprobación.
 * Parte de MOD-0001 v2 (Parte 1): PAT-0001 × 4 y SUP-0001 × 2. Cantidades de demostración.
 */
const LUIS = { user: 'luis.e2e', email: 'luis.e2e@test.local', password: 'clave-luis-2026' };
const SARA = { user: 'sara.e2e', email: 'sara.e2e@test.local', password: 'clave-sara-2026' };
const SHOTS = process.env.CAPTURE_DIR;

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

test.describe.serial('Fase 3 — borradores de módulos', () => {
  test('el diseñador duplica MOD-0001, cambia una cantidad y lo envía', async ({ page }) => {
    await signIn(page, LUIS.user, LUIS.email, LUIS.password);
    await page.goto('/app/modulos');
    await page.getByRole('link', { name: 'Estación doble (DEMO)' }).click();
    await shot(page, '06-ficha-boton-duplicar');
    await page.getByRole('button', { name: 'Duplicar y ajustar' }).click();
    await expect(page.getByRole('heading', { name: 'Ajustar borrador' })).toBeVisible();
    await page.getByLabel('Nombre', { exact: true }).fill('Estación doble con 3 repisas (DEMO)');
    await page.getByLabel('Cantidad 2').fill('3');
    await page.getByLabel('Qué cambió (opcional)').fill('Una repisa más (DEMO)');
    await shot(page, '07-ajustar-borrador');
    await page.getByRole('button', { name: 'Guardar' }).click();

    await expect(page.getByText(/Borrador privado: solo tú lo ves/)).toBeVisible();
    await expect(page.getByText(/Cambios respecto a MOD-0001 versión 2/)).toBeVisible();
    await expect(page.getByText('Cantidad: 2 → 3')).toBeVisible();
    await shot(page, '08-borrador-privado-cambios');
    await page.getByRole('button', { name: 'Enviar a aprobación' }).click();
    await expect(page.getByText('Enviado a aprobación.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ajustar borrador' })).toHaveCount(0);

    await page.goto('/app/modulos');
    await page.getByRole('button', { name: 'Mis borradores' }).click();
    await expect(page.getByRole('link', { name: 'Estación doble con 3 repisas (DEMO)' })).toBeVisible();
    await expect(page.getByText('Por aprobar', { exact: true }).last()).toBeVisible();
    await shot(page, '09-mis-borradores');
  });

  test('el supervisor no ve el borrador', async ({ page }) => {
    await signIn(page, SARA.user, SARA.email, SARA.password);
    await page.goto('/app/modulos');
    await expect(page.getByRole('link', { name: 'Estación doble (DEMO)' })).toBeVisible();
    await expect(page.getByText('Estación doble con 3 repisas (DEMO)')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Mis borradores' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Estación doble (DEMO)' }).click();
    await expect(page.getByRole('button', { name: 'Duplicar y ajustar' })).toHaveCount(0);
  });

  test('el administrador aprueba la propuesta como versión 3 de MOD-0001', async ({ page }) => {
    await signIn(page, ADMIN_A.user, ADMIN_A.email, E2E_ADMIN_PASSWORD);
    await page.goto('/app/modulos');
    await page.getByRole('button', { name: 'Por aprobar' }).click();
    await page.getByRole('link', { name: 'Estación doble con 3 repisas (DEMO)' }).click();
    await expect(page.getByText(/Propuesta de .+, pendiente de tu aprobación/)).toBeVisible();
    await expect(page.getByText('Cantidad: 2 → 3')).toBeVisible();
    await expect(page.getByRole('radio', { name: /Versión nueva de MOD-0001/ })).toBeChecked();
    await shot(page, '10-aprobar-propuesta-admin');
    await page.getByRole('button', { name: 'Aprobar', exact: true }).click();

    await expect(page.getByText(/MOD-0001 · Versión 3/)).toBeVisible();
    await expect(page.getByRole('row', { name: /SUP-0001/ })).toContainText('3');
    await expect(page.getByText('Una repisa más (DEMO)')).toBeVisible();
    await shot(page, '11-modulo-version-3');
    await page.getByRole('button', { name: 'Versión 2', exact: true }).click();
    await expect(page.getByRole('row', { name: /SUP-0001/ })).toContainText('2');
  });
});
