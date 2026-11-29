import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { E2E_ADMIN_PASSWORD } from './global-setup';
import { ADMIN_A, signIn } from './helpers';

/*
 * Fase 2 — Parte 3: familias, compatibilidades y solicitudes de componentes.
 * Continúa con los datos DEMO de fase2-catalogo (Luis, diseñador, y PAT-0001).
 * Los códigos de familia son de demostración.
 */
const LUIS = { user: 'luis.e2e', email: 'luis.e2e@test.local', password: 'clave-luis-2026' };
const SHOTS = process.env.CAPTURE_DIR;

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

test.describe.serial('Fase 2 — familias, compatibilidades y solicitudes', () => {
  test('el administrador crea familias a partir de las sugeridas por el documento', async ({ page }) => {
    await signIn(page, ADMIN_A.user, ADMIN_A.email, E2E_ADMIN_PASSWORD);
    await page.goto('/app/biblioteca/familias');
    await expect(page.getByText(/Aún no hay familias/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Familias iniciales del documento de diseño' })).toBeVisible();
    for (const [name, code] of [['Recepciones', 'rec-demo'], ['Estaciones de trabajo', 'est-demo']]) {
      await page.getByRole('button', { name: `+ ${name}` }).click();
      await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue(name!);
      await page.getByLabel('Código', { exact: true }).fill(code!);
      await page.getByRole('button', { name: 'Guardar' }).click();
      await expect(page.getByRole('cell', { name: name!, exact: true })).toBeVisible();
    }
    await expect(page.getByRole('button', { name: '+ Recepciones' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '+ Lockers' })).toBeVisible();
    await shot(page, '10-familias-admin');
  });

  test('el diseñador marca una familia compatible y la biblioteca filtra por ella', async ({ page }) => {
    await signIn(page, LUIS.user, LUIS.email, LUIS.password);
    await page.goto('/app/biblioteca/familias');
    await expect(page.getByRole('button', { name: 'Nueva familia' })).toHaveCount(0);
    await page.goto('/app/biblioteca');
    await page.getByRole('link', { name: 'PAT-0001' }).click();
    await expect(page.getByText('Todavía no se ha marcado ninguna familia compatible.')).toBeVisible();
    await page.getByLabel('Elige una familia').selectOption({ label: 'Recepciones (REC-DEMO)' });
    await page.getByRole('button', { name: 'Marcar como compatible' }).click();
    await expect(page.getByText('Compatibilidad guardada.')).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Recepciones' })).toBeVisible();
    await shot(page, '11-compatibilidad-disenador');

    await page.goto('/app/biblioteca');
    await page.getByLabel('Familia', { exact: true }).selectOption({ label: 'Estaciones de trabajo' });
    await expect(page.getByText('No hay registros.')).toBeVisible();
    await page.getByLabel('Familia', { exact: true }).selectOption({ label: 'Recepciones' });
    await expect(page.getByRole('link', { name: 'PAT-0001' })).toBeVisible();
  });

  test('el diseñador solicita un componente que falta', async ({ page }) => {
    await signIn(page, LUIS.user, LUIS.email, LUIS.password);
    await page.goto('/app/biblioteca');
    await page.getByRole('link', { name: /No encuentras un componente/ }).click();
    await page.getByRole('button', { name: 'Solicitar componente' }).click();
    await page.getByLabel('Nombre', { exact: true }).fill('Repisa de ejemplo (DEMO)');
    await page.getByLabel(/^Material sugerido/).selectOption({ label: 'MEL · Melamina (DEMO)' });
    await page.getByLabel(/^Descripción/).fill('Para un proyecto de prueba');
    await page.getByLabel('Largo').fill('800');
    await page.getByRole('button', { name: 'Enviar solicitud' }).click();
    await expect(page.getByText(/Solicitud enviada/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Repisa de ejemplo (DEMO)' })).toBeVisible();
    await expect(page.locator('section').getByText('Pendiente', { exact: true })).toBeVisible();
    await shot(page, '12-solicitud-disenador');
  });

  test('el administrador revisa la solicitud y crea el componente oficial', async ({ page }) => {
    await signIn(page, ADMIN_A.user, ADMIN_A.email, E2E_ADMIN_PASSWORD);
    await page.goto('/app/biblioteca/solicitudes');
    await expect(page.getByRole('heading', { name: 'Repisa de ejemplo (DEMO)' })).toBeVisible();
    await shot(page, '13-solicitudes-admin');
    await page.getByRole('link', { name: 'Revisar y crear el componente' }).click();
    await expect(page.getByRole('heading', { name: 'Crear el componente oficial a partir de la solicitud' })).toBeVisible();
    await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Repisa de ejemplo (DEMO)');
    await expect(page.getByLabel('Largo')).toHaveValue('800');
    await page.getByLabel('Categorías 1').selectOption({ label: 'Superficies (DEMO)' });
    await shot(page, '14-aprobar-solicitud-admin');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByRole('heading', { name: /Repisa de ejemplo/ })).toBeVisible();
    await expect(page.getByText('SUP-0001')).toBeVisible();
  });

  test('el diseñador ve su solicitud aprobada con el componente creado', async ({ page }) => {
    await signIn(page, LUIS.user, LUIS.email, LUIS.password);
    await page.goto('/app/biblioteca/solicitudes');
    await expect(page.locator('section').getByText('Aprobada', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'SUP-0001' })).toBeVisible();
    await shot(page, '15-solicitud-aprobada-disenador');
  });
});
