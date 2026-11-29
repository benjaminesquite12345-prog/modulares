import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { E2E_ADMIN_PASSWORD } from './global-setup';
import { lastMail } from './mail';
import { ADMIN_A, signIn } from './helpers';

/*
 * Fase 2 — Parte 1: materiales, categorías y propuestas.
 * Los nombres son de demostración (empresa DEMO); no hay medidas ni precios.
 */
const LUIS = { name: 'Luis Pérez', user: 'luis.e2e', email: 'luis.e2e@test.local', password: 'clave-luis-2026' };
const SHOTS = process.env.CAPTURE_DIR;
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

test.describe.serial('Fase 2 — catálogo base', () => {
  test('preparación: un diseñador aprobado', async ({ page }) => {
    const csrf = { 'x-modulares-csrf': '1' };
    const r = await page.request.post('/api/auth/register', {
      headers: csrf,
      data: { companySlug: 'demo', fullName: LUIS.name, username: LUIS.user, email: LUIS.email, password: LUIS.password },
    });
    expect(r.status()).toBe(201);
    const token = (await lastMail(LUIS.email)).match(/token=([\w-]+)/)![1];
    expect((await page.request.post('/api/auth/verify-email', { headers: csrf, data: { token } })).ok()).toBe(true);

    await signIn(page, ADMIN_A.user, ADMIN_A.email, E2E_ADMIN_PASSWORD);
    const list = await page.request.get('/api/admin/memberships?status=PENDING');
    const m = (await list.json()).find((x: { user: { username: string } }) => x.user.username === LUIS.user);
    expect((await page.request.post(`/api/admin/memberships/${m.id}/approve`, { headers: csrf, data: { role: 'DESIGNER' } })).status()).toBe(204);
  });

  test('el administrador da de alta materiales y un árbol de categorías', async ({ page }) => {
    await signIn(page, ADMIN_A.user, ADMIN_A.email, E2E_ADMIN_PASSWORD);
    await page.getByRole('link', { name: 'Biblioteca' }).click();
    await page.getByRole('link', { name: 'Materiales' }).click();
    await expect(page.getByText(/Aún no hay materiales/)).toBeVisible();

    for (const [code, name] of [['mel', 'Melamina (DEMO)'], ['for', 'Formica (DEMO)'], ['pm', 'Perfil metálico (DEMO)']]) {
      await page.getByRole('button', { name: 'Nuevo material' }).click();
      await page.getByLabel('Código', { exact: true }).fill(code!);
      await page.getByLabel('Nombre', { exact: true }).fill(name!);
      await page.getByRole('button', { name: 'Guardar' }).click();
      await expect(page.getByRole('cell', { name: name! })).toBeVisible();
    }
    await expect(page.getByRole('cell', { name: 'MEL', exact: true })).toBeVisible();

    // Código repetido: mensaje claro, sin crear nada.
    await page.getByRole('button', { name: 'Nuevo material' }).click();
    await page.getByLabel('Código', { exact: true }).fill('MEL');
    await page.getByLabel('Nombre', { exact: true }).fill('Repetido');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Ese código ya existe. Usa otro.')).toBeVisible();
    await page.getByRole('button', { name: 'Cancelar' }).click();

    await page.getByLabel('Buscar por código o nombre').fill('formica');
    await expect(page.getByRole('cell', { name: 'Formica (DEMO)' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Melamina (DEMO)' })).toHaveCount(0);
    await page.getByLabel('Buscar por código o nombre').fill('');
    await shot(page, '01-materiales-admin');

    await page.getByRole('link', { name: 'Categorías' }).click();
    const add = async (code: string, name: string, parent?: string) => {
      await page.getByRole('button', { name: 'Nueva categoría' }).click();
      await page.getByLabel('Código', { exact: true }).fill(code);
      await page.getByLabel('Nombre', { exact: true }).fill(name);
      if (parent) await page.getByLabel('Categoría superior').selectOption({ label: parent });
      await page.getByRole('button', { name: 'Guardar' }).click();
      await expect(page.getByText('Cambios guardados')).toBeVisible();
    };
    await add('EST', 'Estructuras (DEMO)');
    await add('PAT', 'Patas (DEMO)', 'Estructuras (DEMO)');
    await add('SUP', 'Superficies (DEMO)');
    await expect(page.getByRole('list', { name: 'Categorías' })).toContainText('Patas (DEMO)');

    // No se puede archivar una categoría con subcategorías activas.
    await page.getByRole('listitem').filter({ hasText: 'Estructuras (DEMO)' }).getByRole('button', { name: 'Archivar' }).click();
    await expect(page.getByText('Primero archiva sus subcategorías.')).toBeVisible();
    await shot(page, '02-categorias-admin');
  });

  test('el diseñador consulta sin poder editar y propone una categoría', async ({ page }) => {
    await signIn(page, LUIS.user, LUIS.email, LUIS.password);
    await page.goto('/app/biblioteca/materiales');
    await expect(page.getByRole('cell', { name: 'Melamina (DEMO)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nuevo material' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Archivar' })).toHaveCount(0);
    await expect(page.getByText('Solo el administrador modifica el catálogo oficial.')).toBeVisible();

    // Sin permiso en el servidor, aunque intente la petición directa.
    const forbidden = await page.request.post('/api/catalog/materials', { headers: { 'x-modulares-csrf': '1' }, data: { code: 'X', name: 'No permitido' } });
    expect(forbidden.status()).toBe(403);

    await page.getByRole('link', { name: 'Categorías' }).click();
    await page.getByRole('button', { name: 'Proponer categoría' }).click();
    await page.getByLabel('Nombre', { exact: true }).fill('Tapas laterales (DEMO)');
    await page.getByLabel('Categoría superior').selectOption({ label: 'Estructuras (DEMO)' });
    await page.getByRole('button', { name: 'Enviar propuesta' }).click();
    await expect(page.getByText(/Propuesta enviada/)).toBeVisible();
    await shot(page, '03-categorias-disenador');

    await page.getByRole('link', { name: 'Propuestas' }).click();
    await expect(page.getByText('Tapas laterales (DEMO)')).toBeVisible();
    await expect(page.getByText('Pendiente', { exact: true }).last()).toBeVisible();
  });

  test('el administrador aprueba la propuesta y la categoría aparece en el árbol', async ({ page }) => {
    await signIn(page, ADMIN_A.user, ADMIN_A.email, E2E_ADMIN_PASSWORD);
    await page.goto('/app/biblioteca/propuestas');
    await expect(page.getByText('Tapas laterales (DEMO)')).toBeVisible();
    await expect(page.getByText(LUIS.name)).toBeVisible();
    await shot(page, '04-propuestas-admin');
    await page.getByLabel('Código de la nueva categoría').fill('TAP');
    await page.getByRole('button', { name: 'Aprobar' }).click();
    await expect(page.getByText(/Propuesta aprobada/)).toBeVisible();

    await page.getByRole('link', { name: 'Categorías' }).click();
    await expect(page.getByRole('list', { name: 'Categorías' })).toContainText('Tapas laterales (DEMO)');

    await page.goto('/app/admin/auditoria');
    await expect(page.getByRole('cell', { name: /Propuesta de categoría aprobada/ }).first()).toBeVisible();
  });

  test('el diseñador ve su propuesta aprobada', async ({ page }) => {
    await signIn(page, LUIS.user, LUIS.email, LUIS.password);
    await page.goto('/app/biblioteca/propuestas');
    await expect(page.getByText('Aprobada', { exact: true }).last()).toBeVisible();
    await shot(page, '05-propuestas-disenador');
  });
  test('el administrador crea un componente con código automático, medidas y archivos', async ({ page }) => {
    await signIn(page, ADMIN_A.user, ADMIN_A.email, E2E_ADMIN_PASSWORD);
    await page.goto('/app/biblioteca');
    await expect(page.getByText(/Aún no hay componentes/)).toBeVisible();
    await page.getByRole('link', { name: 'Nuevo componente' }).click();
    await page.getByLabel('Nombre', { exact: true }).fill('Pata de ejemplo (DEMO)');
    await page.getByLabel(/^Código de fabricación/).fill('fab-demo-01');
    await page.getByLabel(/^Material/).selectOption({ label: 'MEL · Melamina (DEMO)' });
    await page.getByLabel('Categorías 1').selectOption({ label: 'Estructuras (DEMO) › Patas (DEMO)' });
    await page.getByRole('button', { name: 'Añadir categoría' }).click();
    await page.getByLabel('Categorías 2').selectOption({ label: 'Superficies (DEMO)' });
    await page.getByLabel('Alto').fill('720');
    await page.getByRole('button', { name: 'Guardar' }).click();

    await page.waitForURL(/\/app\/biblioteca\/componentes\/[0-9a-f-]+$/);
    await expect(page.getByText('PAT-0001')).toBeVisible();
    await expect(page.getByText('FAB-DEMO-01')).toBeVisible();
    await expect(page.getByText('720 mm')).toBeVisible();
    await expect(page.getByText(/Sin precio todavía/)).toBeVisible();

    await page.getByLabel('Subir: Fotografías').setInputFiles(path.join(__dirname, 'fixtures', 'foto-demo.png'));
    await expect(page.getByText('Archivo añadido.')).toBeVisible();
    await expect(page.getByRole('img', { name: /foto-demo\.png/ })).toBeVisible();
    await page.getByLabel('Subir: Dibujos técnicos').setInputFiles({ name: 'plano.pdf', mimeType: 'application/pdf', buffer: PDF });
    await expect(page.getByText('plano.pdf')).toBeVisible();
    // Un PDF no entra como fotografía.
    await page.getByLabel('Subir: Fotografías').setInputFiles({ name: 'otro.pdf', mimeType: 'application/pdf', buffer: PDF });
    await expect(page.getByText('Ese tipo de archivo no se admite en esta sección.')).toBeVisible();
    await shot(page, '06-ficha-componente-admin');

    await page.getByRole('link', { name: /Volver a la biblioteca/ }).click();
    await expect(page.getByRole('link', { name: 'PAT-0001' })).toBeVisible();
    await page.getByLabel(/^Buscar por código MODULARES/).fill('fab-demo');
    await expect(page.getByRole('link', { name: 'PAT-0001' })).toBeVisible();
    await shot(page, '07-componentes-lista');
  });

  test('el diseñador consulta la ficha sin poder editarla', async ({ page }) => {
    await signIn(page, LUIS.user, LUIS.email, LUIS.password);
    await page.goto('/app/biblioteca');
    await page.getByRole('link', { name: 'PAT-0001' }).click();
    await expect(page.getByRole('heading', { name: /Pata de ejemplo/ })).toBeVisible();
    await expect(page.getByRole('img', { name: /foto-demo\.png/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Editar' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Subir' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Abrir' })).toBeVisible();
    await shot(page, '08-ficha-componente-disenador');
    await page.goto('/app/biblioteca/componentes/nuevo');
    await expect(page.getByText('No tienes permiso para esta acción.')).toBeVisible();
  });
});
