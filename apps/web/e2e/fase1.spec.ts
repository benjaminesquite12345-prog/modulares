import { expect, test, type Page } from '@playwright/test';
import { E2E_ADMIN_PASSWORD } from './global-setup';
import { codeFor, lastMail, mailCount } from './mail';

const ADMIN_A = { user: 'admin.demo', email: 'admin.demo@demo.modulares.local' };
const ADMIN_B = { user: 'admin.demob', email: 'admin.demob@demo.modulares.local' };
const ANA = { name: 'Ana López', user: 'ana.e2e', email: 'ana.e2e@test.local', password: 'clave-ana-2026' };

async function signIn(page: Page, id: string, email: string, password: string) {
  const before = mailCount(email);
  await page.goto('/ingresar');
  await page.getByLabel('Usuario o correo electrónico').fill(id);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('heading', { name: 'Verificación en dos pasos' })).toBeVisible();
  await page.getByLabel('Código').fill(await codeFor(email, before));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await page.waitForURL('**/app');
}

test.describe.serial('Fase 1 de punta a punta', () => {
  test('una persona se registra y confirma su correo', async ({ page }) => {
    await page.goto('/registro');
    await page.getByLabel('Empresa (identificador)').fill('demo');
    await page.getByLabel('Nombre completo').fill(ANA.name);
    await page.getByLabel('Nombre de usuario').fill(ANA.user);
    await page.getByLabel('Correo electrónico').fill(ANA.email);
    await page.getByLabel(/^Contraseña/).fill(ANA.password);
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(page.getByText('Revisa tu correo')).toBeVisible();

    const link = (await lastMail(ANA.email)).match(/token=([\w-]+)/)![1];
    await page.goto(`/verificar-correo?token=${link}`);
    await expect(page.getByText(/Correo confirmado/)).toBeVisible();
  });

  test('sin aprobación no puede entrar', async ({ page }) => {
    await page.goto('/ingresar');
    await page.getByLabel('Usuario o correo electrónico').fill(ANA.user);
    await page.getByLabel('Contraseña', { exact: true }).fill(ANA.password);
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page.getByText('Tu registro está pendiente de aprobación del administrador.')).toBeVisible();
  });

  test('una contraseña incorrecta muestra un mensaje genérico', async ({ page }) => {
    await page.goto('/ingresar');
    await page.getByLabel('Usuario o correo electrónico').fill(ADMIN_A.user);
    await page.getByLabel('Contraseña', { exact: true }).fill('incorrecta-123');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page.getByText('Usuario o contraseña incorrectos.')).toBeVisible();
  });

  test('el administrador de otra empresa no ve el registro', async ({ page }) => {
    await signIn(page, ADMIN_B.user, ADMIN_B.email, E2E_ADMIN_PASSWORD);
    await page.goto('/app/admin/usuarios');
    await expect(page.getByText('No hay registros.')).toBeVisible();
    await expect(page.getByText(ANA.name)).toHaveCount(0);
  });

  test('el administrador aprueba el registro con rol de diseñador', async ({ page }) => {
    await signIn(page, ADMIN_A.user, ADMIN_A.email, E2E_ADMIN_PASSWORD);
    await expect(page.getByText('Registros pendientes de aprobación')).toBeVisible();
    await page.getByRole('link', { name: 'Usuarios' }).click();
    const row = page.getByRole('row', { name: new RegExp(ANA.name) });
    await expect(row).toBeVisible();
    await row.getByRole('combobox').selectOption('DESIGNER');
    await row.getByRole('button', { name: 'Aprobar' }).click();
    await expect(page.getByText('Acción realizada.')).toBeVisible();
    await page.getByRole('tab', { name: 'Activos' }).click();
    await expect(page.getByRole('row', { name: new RegExp(ANA.name) })).toContainText('Diseñador');

    await page.getByRole('link', { name: 'Auditoría' }).click();
    await expect(page.getByRole('cell', { name: /Registro aprobado/ }).first()).toBeVisible();
  });

  test('la diseñadora entra con código y solo ve lo que le corresponde', async ({ page }) => {
    await signIn(page, ANA.email, ANA.email, ANA.password);
    await expect(page.getByRole('heading', { name: 'Hola, Ana' })).toBeVisible();
    await expect(page.getByText('Diseñador', { exact: true })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Principal' }).first();
    await expect(nav.getByRole('link', { name: 'Usuarios' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: /Biblioteca/ })).toContainText('Fase 2');

    await page.goto('/app/biblioteca');
    await expect(page.getByRole('heading', { name: 'Disponible en la Fase 2' })).toBeVisible();

    // La restricción no depende de ocultar el menú: la URL directa tampoco funciona.
    await page.goto('/app/admin/usuarios');
    await expect(page.getByText('No tienes permiso para esta acción.')).toBeVisible();
    const api = await page.request.get('/api/admin/memberships');
    expect(api.status()).toBe(403);
  });

  test('el idioma cambia a inglés y se recuerda', async ({ page }) => {
    await signIn(page, ANA.user, ANA.email, ANA.password);
    await page.getByRole('button', { name: /^en$/i }).click();
    await expect(page.getByRole('heading', { name: 'Hello, Ana' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Hello, Ana' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  });

  test('cerrar sesión impide volver a entrar sin credenciales', async ({ page }) => {
    await signIn(page, ANA.user, ANA.email, ANA.password);
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await page.waitForURL('**/ingresar');
    await page.goto('/app');
    await page.waitForURL('**/ingresar');
  });

  test('el administrador bloquea a la diseñadora y pierde el acceso', async ({ browser }) => {
    const anaCtx = await browser.newContext();
    const ana = await anaCtx.newPage();
    await signIn(ana, ANA.user, ANA.email, ANA.password);

    const adminCtx = await browser.newContext();
    const admin = await adminCtx.newPage();
    await signIn(admin, ADMIN_A.user, ADMIN_A.email, E2E_ADMIN_PASSWORD);
    await admin.goto('/app/admin/usuarios');
    await admin.getByRole('tab', { name: 'Activos' }).click();
    await admin.getByRole('row', { name: new RegExp(ANA.name) }).getByRole('button', { name: 'Bloquear' }).click();
    await expect(admin.getByText('Acción realizada.')).toBeVisible();

    await ana.reload();
    await ana.waitForURL('**/ingresar');
    await ana.getByLabel('Usuario o correo electrónico').fill(ANA.user);
    await ana.getByLabel('Contraseña', { exact: true }).fill(ANA.password);
    await ana.getByRole('button', { name: 'Ingresar' }).click();
    await expect(ana.getByText('Tu acceso está bloqueado. Contacta al administrador.')).toBeVisible();
    await anaCtx.close();
    await adminCtx.close();
  });

  test('el administrador actualiza los datos de la empresa', async ({ page }) => {
    await signIn(page, ADMIN_A.user, ADMIN_A.email, E2E_ADMIN_PASSWORD);
    await page.goto('/app/admin/empresa');
    await page.getByLabel('Nombre comercial').fill('DEMO Mobiliario A (editado)');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Cambios guardados')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Nombre comercial')).toHaveValue('DEMO Mobiliario A (editado)');
  });

  test('recuperar contraseña por correo', async ({ page }) => {
    await page.goto('/recuperar');
    await page.getByLabel('Correo electrónico').fill(ADMIN_B.email);
    await page.getByRole('button', { name: 'Enviar enlace' }).click();
    await expect(page.getByText(/recibirás un enlace/)).toBeVisible();
    const token = (await lastMail(ADMIN_B.email)).match(/restablecer\?token=([\w-]+)/)![1];
    await page.goto(`/restablecer?token=${token}`);
    await page.getByLabel('Nueva contraseña').fill('nueva-clave-b-2026');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Contraseña actualizada. Ya puedes iniciar sesión.')).toBeVisible();
    await signIn(page, ADMIN_B.user, ADMIN_B.email, 'nueva-clave-b-2026');
  });
});
