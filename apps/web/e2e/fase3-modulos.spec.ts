import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { E2E_ADMIN_PASSWORD } from './global-setup';
import { ADMIN_A, signIn } from './helpers';

/*
 * Fase 3 — Parte 1: módulos oficiales con versiones.
 * Usa los componentes DEMO de la Fase 2 (PAT-0001, SUP-0001). Medidas y cantidades de demostración.
 */
const LUIS = { user: 'luis.e2e', email: 'luis.e2e@test.local', password: 'clave-luis-2026' };
const SHOTS = process.env.CAPTURE_DIR;

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

test.describe.serial('Fase 3 — módulos', () => {
  test('el administrador crea un módulo con componentes y cantidades', async ({ page }) => {
    await signIn(page, ADMIN_A.user, ADMIN_A.email, E2E_ADMIN_PASSWORD);
    await page.getByRole('link', { name: 'Módulos y configuraciones' }).click();
    await expect(page.getByText(/Aún no hay módulos/)).toBeVisible();
    await page.getByRole('link', { name: 'Nuevo módulo' }).click();
    await page.getByLabel('Nombre', { exact: true }).fill('Estación doble (DEMO)');
    await page.getByLabel(/^Familia/).selectOption({ label: 'Estaciones de trabajo (EST-DEMO)' });
    await page.getByLabel('Largo').fill('1200');
    await page.getByLabel('Ancho').fill('1400');
    await page.getByLabel('Puestos').fill('2');
    await page.getByLabel('Elige un componente 1').selectOption({ label: 'PAT-0001 · Pata de ejemplo (DEMO)' });
    await page.getByLabel('Cantidad 1').fill('4');
    await page.getByRole('button', { name: 'Añadir componente' }).click();
    await page.getByLabel('Elige un componente 2').selectOption({ label: 'SUP-0001 · Repisa de ejemplo (DEMO)' });
    await page.getByLabel('Cantidad 2').fill('1');
    await shot(page, '01-nuevo-modulo-admin');
    await page.getByRole('button', { name: 'Guardar' }).click();

    await expect(page.getByRole('heading', { name: /Estación doble \(DEMO\)/ })).toBeVisible();
    await expect(page.getByText('MOD-0001')).toBeVisible();
    await expect(page.getByRole('row', { name: /PAT-0001/ })).toContainText('4');
    await page.getByLabel('Subir: Imágenes').setInputFiles(path.join(__dirname, 'fixtures', 'foto-demo.png'));
    await expect(page.getByText('Archivo añadido.')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Estación doble (DEMO)' })).toBeVisible();
    await shot(page, '02-ficha-modulo-admin');
  });

  test('una nueva versión conserva la anterior', async ({ page }) => {
    await signIn(page, ADMIN_A.user, ADMIN_A.email, E2E_ADMIN_PASSWORD);
    await page.goto('/app/modulos');
    await page.getByRole('link', { name: 'Estación doble (DEMO)' }).click();
    await page.getByRole('link', { name: 'Nueva versión' }).click();
    await expect(page.getByText(/Guardar crea la versión 2/)).toBeVisible();
    await page.getByLabel('Cantidad 2').fill('2');
    await page.getByLabel('Qué cambió (opcional)').fill('Dos repisas (DEMO)');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText(/MOD-0001 · Versión 2/)).toBeVisible();
    await expect(page.getByRole('row', { name: /SUP-0001/ })).toContainText('2');
    await expect(page.getByText('Dos repisas (DEMO)')).toBeVisible();
    await shot(page, '03-modulo-version-2');

    await page.getByRole('button', { name: 'Versión 1', exact: true }).click();
    await expect(page.getByText(/Estás viendo la versión 1/)).toBeVisible();
    await expect(page.getByRole('row', { name: /SUP-0001/ })).toContainText('1');
    await expect(page.getByRole('link', { name: 'Nueva versión' })).toHaveCount(0);
    await shot(page, '04-modulo-version-1');
  });

  test('el diseñador consulta los módulos sin poder modificarlos', async ({ page }) => {
    await signIn(page, LUIS.user, LUIS.email, LUIS.password);
    await page.goto('/app/modulos');
    await expect(page.getByText('Solo el administrador crea y modifica los módulos oficiales.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Nuevo módulo' })).toHaveCount(0);
    await expect(page.getByText('Precio: Sin precio (Fase 4)')).toBeVisible();
    await shot(page, '05-modulos-disenador');
    await page.getByRole('link', { name: 'Estación doble (DEMO)' }).click();
    await expect(page.getByRole('link', { name: 'Nueva versión' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Subir' })).toHaveCount(0);
  });

  test('la asesora de ventas no ve módulos', async ({ page }) => {
    await signIn(page, 'vera.e2e', 'vera.e2e@test.local', 'clave-vera-2026');
    await expect(page.getByRole('link', { name: /Módulos/ })).toHaveCount(0);
    expect((await page.request.get('/api/modules')).status()).toBe(403);
  });
});
