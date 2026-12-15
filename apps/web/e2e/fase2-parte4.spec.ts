import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { signIn } from './helpers';

/*
 * Fase 2 — Parte 4: búsqueda, favoritos y comparador.
 * Usa los datos DEMO de las pruebas anteriores: PAT-0001 (con foto, alto 720)
 * y SUP-0001 (largo 800, creado desde una solicitud).
 */
const LUIS = { user: 'luis.e2e', email: 'luis.e2e@test.local', password: 'clave-luis-2026' };
const SHOTS = process.env.CAPTURE_DIR;

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

test.describe.serial('Fase 2 — biblioteca', () => {
  test('el diseñador marca favoritos y filtra por foto y por medidas', async ({ page }) => {
    await signIn(page, LUIS.user, LUIS.email, LUIS.password);
    await page.goto('/app/biblioteca');
    await expect(page.getByRole('link', { name: 'SUP-0001' })).toBeVisible();
    await page.getByRole('button', { name: 'Añadir a mis favoritos: Pata de ejemplo (DEMO)' }).click();
    await expect(page.getByRole('button', { name: 'Quitar de mis favoritos: Pata de ejemplo (DEMO)' })).toBeVisible();

    await page.getByRole('button', { name: '★ Mis favoritos' }).click();
    await expect(page.getByRole('link', { name: 'PAT-0001' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'SUP-0001' })).toHaveCount(0);
    await page.getByRole('button', { name: '★ Mis favoritos' }).click();

    await page.getByRole('button', { name: 'Solo con foto' }).click();
    await expect(page.getByRole('link', { name: 'SUP-0001' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'PAT-0001' })).toBeVisible();
    await page.getByRole('button', { name: 'Solo con foto' }).click();

    await page.getByRole('button', { name: /^Filtrar por medidas/ }).click();
    await page.getByLabel('Largo Desde').fill('500');
    await expect(page.getByRole('link', { name: 'PAT-0001' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'SUP-0001' })).toBeVisible();
    await shot(page, '16-biblioteca-filtros');
    await page.getByRole('button', { name: 'Quitar filtros' }).click();
    await expect(page.getByRole('link', { name: 'PAT-0001' })).toBeVisible();
  });

  test('el diseñador compara dos componentes lado a lado', async ({ page }) => {
    await signIn(page, LUIS.user, LUIS.email, LUIS.password);
    await page.goto('/app/biblioteca');
    await page.getByLabel('Comparar: PAT-0001').check();
    await page.getByLabel('Comparar: SUP-0001').check();
    await expect(page.getByRole('status')).toContainText('(2/4)');
    await shot(page, '17-biblioteca-seleccion');
    await page.getByRole('link', { name: 'Comparar ahora' }).click();
    await expect(page.getByRole('heading', { name: 'Comparación de componentes' })).toBeVisible();
    const largo = page.getByRole('row', { name: /^Largo \(mm\)/ });
    await expect(largo).toHaveAttribute('data-differs', 'true');
    await expect(largo).toContainText('800');
    await expect(page.getByRole('row', { name: /^Material/ })).not.toHaveAttribute('data-differs', 'true');
    await expect(page.getByRole('row', { name: /^Familias compatibles/ })).toContainText('Recepciones');
    await shot(page, '18-comparador');
  });
});
