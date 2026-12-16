import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { E2E_ADMIN_PASSWORD } from './global-setup';
import { ADMIN_A, signIn } from './helpers';

/*
 * Fase 3 — Partes 3 y 4: configuraciones completas, prueba publicada por el diseñador,
 * aviso al administrador, comparador y vista 3D. Datos de demostración (DEMO).
 * Parte de MOD-0001 v3 (PAT-0001 × 4, SUP-0001 × 3).
 */
const LUIS = { user: 'luis.e2e', email: 'luis.e2e@test.local', password: 'clave-luis-2026' };
const SARA = { user: 'sara.e2e', email: 'sara.e2e@test.local', password: 'clave-sara-2026' };
const VERA = { user: 'vera.e2e', email: 'vera.e2e@test.local', password: 'clave-vera-2026' };
const SHOTS = process.env.CAPTURE_DIR;
const MOD = /MOD-0001 · Estación doble \(DEMO\) \(Versión 3\)/;

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

async function newConfig(page: Page, name: string, arrangement: string, qty: string, dims: [string, string], seats: string) {
  await page.goto('/app/modulos/configuraciones');
  await page.getByRole('link', { name: 'Nueva configuración' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill(name);
  await page.getByLabel('Distribución').selectOption({ label: arrangement });
  await page.getByLabel(/^Familia/).selectOption({ label: 'Estaciones de trabajo (EST-DEMO)' });
  await page.getByLabel('Largo').fill(dims[0]);
  await page.getByLabel('Ancho').fill(dims[1]);
  await page.getByLabel('Puestos').fill(seats);
  const opt = await page.getByLabel('Elige un módulo 1').locator('option').filter({ hasText: MOD }).getAttribute('value');
  await page.getByLabel('Elige un módulo 1').selectOption(opt!);
  await page.getByLabel('Cuántos 1').fill(qty);
}

test.describe.serial('Fase 3 — configuraciones', () => {
  test('el administrador crea una configuración en isla con su desglose total y su modelo 3D', async ({ page }) => {
    await signIn(page, ADMIN_A.user, ADMIN_A.email, E2E_ADMIN_PASSWORD);
    await page.goto('/app/modulos/configuraciones');
    await expect(page.getByText(/Aún no hay configuraciones/)).toBeVisible();
    await newConfig(page, 'Isla de 4 puestos (DEMO)', 'Isla', '2', ['2400', '1400'], '4');
    await expect(page.getByLabel('Distribución').locator('option')).toHaveText(['—', 'Enfrentadas', 'Isla']);
    await shot(page, '12-nueva-configuracion-admin');
    await page.getByRole('button', { name: 'Guardar' }).click();

    await expect(page.getByRole('heading', { name: /Isla de 4 puestos \(DEMO\)/ })).toBeVisible();
    await expect(page.getByText('CONF-0001')).toBeVisible();
    const bom = page.locator('table').nth(1);
    await expect(bom.getByRole('row', { name: /SUP-0001/ })).toContainText('6');
    await expect(bom.getByRole('row', { name: /PAT-0001/ })).toContainText('8');
    await page.getByLabel('Subir: Modelo 3D').setInputFiles(path.join(__dirname, 'fixtures', 'modelo-demo.glb'));
    await expect(page.getByText('Archivo añadido.')).toBeVisible();
    await expect(page.locator('[data-state="ready"]')).toBeVisible({ timeout: 15000 });
    await shot(page, '13-ficha-configuracion-3d');

    await newConfig(page, 'Estaciones enfrentadas (DEMO)', 'Enfrentadas', '3', ['3600', '1400'], '6');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('CONF-0002')).toBeVisible();
  });

  test('el diseñador prueba una variante y la publica; el administrador recibe el aviso', async ({ page }) => {
    await signIn(page, LUIS.user, LUIS.email, LUIS.password);
    await page.goto('/app/modulos/configuraciones');
    await page.getByRole('link', { name: 'Isla de 4 puestos (DEMO)' }).click();
    await page.getByRole('button', { name: 'Probar una variante' }).click();
    await expect(page.getByRole('heading', { name: 'Ajustar prueba' })).toBeVisible();
    await page.getByLabel('Nombre', { exact: true }).fill('Isla de 6 puestos (DEMO)');
    await page.getByLabel('Puestos').fill('6');
    await page.getByLabel('Cuántos 1').fill('3');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText(/Configuración de prueba: solo tú la ves. Vence el .* \(30 días\)/)).toBeVisible();
    await expect(page.getByText('MOD-0001 · Estación doble (DEMO): 2 → 3')).toBeVisible();
    await shot(page, '14-prueba-diseñador');
    await page.getByRole('button', { name: 'Publicar prueba' }).click();
    await expect(page.getByText(/Pulsa otra vez para publicar/)).toBeVisible();
    await page.getByRole('button', { name: 'Publicar prueba' }).click();
    await expect(page.getByText('Publicada. El administrador recibió un aviso.')).toBeVisible();
    await expect(page.getByText('CONF-0003')).toBeVisible();
    await expect(page.getByText(/Publicada desde una prueba por Luis Pérez/)).toBeVisible();

    await page.context().clearCookies();
    await signIn(page, ADMIN_A.user, ADMIN_A.email, E2E_ADMIN_PASSWORD);
    await page.getByRole('link', { name: 'Avisos (1)' }).click();
    await expect(page.getByText(/Luis Pérez publicó la configuración de prueba CONF-0003/)).toBeVisible();
    await shot(page, '15-aviso-admin');
    await page.getByRole('link', { name: 'Ver' }).click();
    await expect(page.getByRole('heading', { name: /Isla de 6 puestos \(DEMO\)/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Avisos', exact: true })).toBeVisible();
  });

  test('el supervisor compara tres configuraciones', async ({ page }) => {
    await signIn(page, SARA.user, SARA.email, SARA.password);
    await page.goto('/app/modulos/configuraciones');
    for (const c of ['CONF-0001', 'CONF-0002', 'CONF-0003']) await page.getByLabel(`Añadir al comparador: ${c}`).check();
    await page.getByRole('link', { name: 'Comparar ahora (3)' }).click();
    await expect(page.getByRole('heading', { name: 'Comparación de configuraciones' })).toBeVisible();
    await expect(page.getByRole('row', { name: /Distribución/ })).toContainText('Enfrentadas');
    await expect(page.getByRole('row', { name: /SUP-0001/ })).toContainText('9');
    await expect(page.locator('tr[data-differs]').first()).toBeVisible();
    await shot(page, '16-comparador-configuraciones');
  });

  test('la asesora de ventas no ve configuraciones', async ({ page }) => {
    await signIn(page, VERA.user, VERA.email, VERA.password);
    await page.goto('/app/modulos/configuraciones');
    await expect(page.getByText('No tienes permiso para esta acción.')).toBeVisible();
  });
});
